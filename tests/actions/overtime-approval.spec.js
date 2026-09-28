import assert from 'node:assert';
import { beforeEach, describe, it, mock } from 'node:test';
import sheetsClient from '../../utils/googleSheetsClient.js';
import {
  overtimeApprovalCallback,
  overtimeRejectSubmissionCallback,
  sendOvertimeApprovalDm,
} from '../../listeners/actions/overtime-approval.js';

// 시트 N:P를 메모리로 대체: range "'Overtime의 사본'!N331:P331" → [approver, status, reason]
let sheet;
sheetsClient.readSheetData = async (_id, range) => (sheet.has(range) ? [sheet.get(range)] : []);
sheetsClient.updateRange = async (_id, range, [values]) => { sheet.set(range, values); };
const cell = (row) => sheet.get(`'Overtime의 사본'!N${row}:P${row}`);

const CARD = { title: '🕐 초과근무 승인 요청: U', subtitle: 'u@team-mint.io · 2026-09-28', body: '1건 · 총 1시간' };
const DETAILS = '✦ *Craver* · 18:00 ~ 19:00\nC1\n사유: 리포트';
const cardBlock = { type: 'card', block_id: 'overtime_approval_card', title: { text: CARD.title }, subtitle: { text: CARD.subtitle }, body: { text: CARD.body } };
const detailsBlock = { type: 'section', block_id: 'overtime_entries', text: { text: DETAILS } };
const logger = { error: mock.fn() };

const makeClient = (approverEmail = 'hoan@team-mint.io') => ({
  users: {
    info: mock.fn(async () => ({ user: { name: 'other', profile: { email: approverEmail, real_name: 'Other' } } })),
    lookupByEmail: mock.fn(async () => ({ user: { id: 'APPROVER' } })),
  },
  chat: { postMessage: mock.fn(), update: mock.fn() },
  views: { open: mock.fn() },
});

const clickBody = (actionId, rows = [331, 332]) => ({
  user: { id: 'APPROVER' },
  trigger_id: 'trigger',
  channel: { id: 'D1' },
  message: { ts: '111.222', blocks: [cardBlock, detailsBlock] },
  actions: [{ action_id: actionId, value: JSON.stringify({ rows, requesterId: 'REQ' }) }],
});

const rejectView = (reason, rows = [331, 332]) => ({
  private_metadata: JSON.stringify({ rows, requesterId: 'REQ', message: { channel: 'D1', ts: '111.222', card: CARD, details: DETAILS } }),
  state: { values: { rejection_reason_block: { rejection_reason: { value: reason } } } },
});

const lastUpdateText = (client) => client.chat.update.mock.calls.at(-1).arguments[0].text;

describe('overtime approval', () => {
  beforeEach(() => {
    sheet = new Map();
  });

  it('sends DM with buttons and writes PENDING to every row', async () => {
    const client = makeClient();
    await sendOvertimeApprovalDm({ client, rows: [331, 332], requesterId: 'REQ', card: CARD, details: DETAILS });

    assert.deepStrictEqual(cell(331), ['', 'PENDING', '']);
    assert.deepStrictEqual(cell(332), ['', 'PENDING', '']);
    const { channel, blocks } = client.chat.postMessage.mock.calls[0].arguments[0];
    assert.strictEqual(channel, 'APPROVER');
    assert.strictEqual(blocks[0].type, 'card');
    assert.strictEqual(blocks[0].title.text, CARD.title);
    assert.deepStrictEqual(blocks[0].actions.map((a) => a.action_id), ['overtime_reject', 'overtime_approve']);
    assert.deepStrictEqual(JSON.parse(blocks[0].actions[0].value), { rows: [331, 332], requesterId: 'REQ' });
    assert.strictEqual(blocks[1].block_id, 'overtime_entries');
    assert.strictEqual(blocks[1].text.text, DETAILS);
  });

  it('approve writes email + APPROVED, updates DM, notifies requester', async () => {
    const client = makeClient();
    await sendOvertimeApprovalDm({ client, rows: [331, 332], requesterId: 'REQ', card: CARD, details: DETAILS });
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve'), client, logger });

    assert.deepStrictEqual(cell(331), ['호안', 'APPROVED', '']);
    assert.deepStrictEqual(cell(332), ['호안', 'APPROVED', '']);
    assert.match(lastUpdateText(client), /^✅ 호안님이 승인했습니다/);
    const dm = client.chat.postMessage.mock.calls.at(-1).arguments[0];
    assert.strictEqual(dm.channel, 'REQ');
    const [resultCard] = dm.blocks;
    assert.strictEqual(resultCard.type, 'card');
    assert.strictEqual(resultCard.title.text, '✅ 초과근무 신청이 승인되었습니다');
    assert.strictEqual(resultCard.subtitle.text, '승인자: 호안 · 2026-09-28');
    assert.strictEqual(resultCard.body.text, CARD.body);
    assert.ok(!('actions' in resultCard));
    assert.strictEqual(dm.blocks[1].text.text, DETAILS);
    assert.ok(!JSON.stringify(dm).includes('@team-mint.io'));
    // 결과 카드: 버튼 제거, 내용 유지
    const [card, details] = client.chat.update.mock.calls.at(-1).arguments[0].blocks;
    assert.strictEqual(card.body.text, CARD.body);
    assert.ok(!('actions' in card));
    assert.strictEqual(details.text.text, DETAILS);
  });

  it('reject click opens reason modal without writing', async () => {
    const client = makeClient();
    await sendOvertimeApprovalDm({ client, rows: [331], requesterId: 'REQ', card: CARD, details: DETAILS });
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_reject', [331]), client, logger });

    assert.strictEqual(client.views.open.mock.callCount(), 1);
    assert.strictEqual(client.views.open.mock.calls[0].arguments[0].view.callback_id, 'overtime_reject_modal');
    assert.deepStrictEqual(cell(331), ['', 'PENDING', '']);
  });

  it('reject submit requires a non-empty reason', async () => {
    const client = makeClient();
    const ack = mock.fn();
    await overtimeRejectSubmissionCallback({ ack, view: rejectView('   '), body: { user: { id: 'APPROVER' } }, client, logger });

    assert.strictEqual(ack.mock.calls[0].arguments[0].response_action, 'errors');
    assert.strictEqual(client.chat.postMessage.mock.callCount(), 0);
  });

  it('reject submit writes email + REJECTED + reason and sends reason to requester', async () => {
    const client = makeClient();
    await sendOvertimeApprovalDm({ client, rows: [331, 332], requesterId: 'REQ', card: CARD, details: DETAILS });
    await overtimeRejectSubmissionCallback({ ack: mock.fn(), view: rejectView('시간 확인 필요'), body: { user: { id: 'APPROVER' } }, client, logger });

    assert.deepStrictEqual(cell(331), ['호안', 'REJECTED', '시간 확인 필요']);
    assert.deepStrictEqual(cell(332), ['호안', 'REJECTED', '시간 확인 필요']);
    const dm = client.chat.postMessage.mock.calls.at(-1).arguments[0];
    assert.strictEqual(dm.channel, 'REQ');
    const [resultCard] = dm.blocks;
    assert.strictEqual(resultCard.title.text, '❌ 초과근무 신청이 반려되었습니다');
    assert.strictEqual(resultCard.subtitle.text, '반려자: 호안 · 2026-09-28');
    assert.strictEqual(resultCard.body.text, CARD.body);
    assert.strictEqual(dm.blocks[1].text.text, `*반려 사유:* 시간 확인 필요\n\n${DETAILS}`);
  });

  it('second approver sees who handled it, no write, no requester DM', async () => {
    const first = makeClient('hoan@team-mint.io');
    await sendOvertimeApprovalDm({ client: first, rows: [331], requesterId: 'REQ', card: CARD, details: DETAILS });
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [331]), client: first, logger });

    for (const actionId of ['overtime_approve', 'overtime_reject']) {
      const second = makeClient('other@team-mint.io');
      await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody(actionId, [331]), client: second, logger });
      assert.strictEqual(lastUpdateText(second), 'ℹ️ 호안님이 이미 처리한 요청입니다. (APPROVED)');
      assert.strictEqual(second.chat.postMessage.mock.callCount(), 0);
      assert.strictEqual(second.views.open.mock.callCount(), 0);
    }
    assert.deepStrictEqual(cell(331), ['호안', 'APPROVED', '']);
  });

  it('approver not in the map is saved with their Slack name', async () => {
    const client = makeClient('other@team-mint.io');
    await sendOvertimeApprovalDm({ client, rows: [331], requesterId: 'REQ', card: CARD, details: DETAILS });
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [331]), client, logger });
    assert.deepStrictEqual(cell(331), ['Other', 'APPROVED', '']);
  });

  it('reject submitted after another approver decided does not overwrite', async () => {
    const first = makeClient('hoan@team-mint.io');
    await sendOvertimeApprovalDm({ client: first, rows: [331], requesterId: 'REQ', card: CARD, details: DETAILS });
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [331]), client: first, logger });

    const second = makeClient('other@team-mint.io');
    await overtimeRejectSubmissionCallback({ ack: mock.fn(), view: rejectView('늦음', [331]), body: { user: { id: 'APPROVER' } }, client: second, logger });
    assert.deepStrictEqual(cell(331), ['호안', 'APPROVED', '']);
    assert.match(lastUpdateText(second), /이미 처리한 요청/);
    assert.strictEqual(second.chat.postMessage.mock.callCount(), 0);
  });
});
