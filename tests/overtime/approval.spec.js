import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import {
  overtimeApprovalCallback,
  overtimeRejectSubmissionCallback,
  _sendToApprovers as sendOvertimeApprovalDm,
} from '../../features/overtime/approval.js';
import { OT_REQUEST_RECEIVERS } from '../../features/overtime/config.js';
import { markOvertimePending } from '../../features/overtime/sheet.js';
import sheetsClient from '../../utils/googleSheetsClient.js';

// 시트를 행 번호 → A:R 배열로 대체. 시트 호출마다 한 번 양보해 동시 클릭 순서를 재현
let sheet;
const tick = () => new Promise((r) => setImmediate(r));
const range = (r) => r.match(/!([A-Z])(\d+):([A-Z])(\d+)$/).slice(1);
const col = (c) => c.charCodeAt(0) - 65;
sheetsClient.readSheetData = async (_id, r) => {
  await tick();
  const [c1, r1, c2, r2] = range(r);
  const out = [];
  for (let i = Number(r1); i <= Number(r2); i++) out.push((sheet.get(i) ?? []).slice(col(c1), col(c2) + 1));
  return out;
};
const write = (r, values) => {
  const [c1, r1] = range(r);
  const row = sheet.get(Number(r1)) ?? [];
  values.forEach((v, i) => {
    row[col(c1) + i] = v;
  });
  sheet.set(Number(r1), row);
};
sheetsClient.updateRange = async (_id, r, [values]) => {
  await tick();
  write(r, values);
};
sheetsClient.batchUpdateRanges = async (_id, data) => {
  await tick();
  for (const {
    range: r,
    values: [values],
  } of data) {
    write(r, values);
  }
};
const approval = (row) => sheet.get(row).slice(13, 16);

// 시트 행 형식 (시간은 시트 표시 형식 "오후 7:00:00"도 섞어서 확인)
const sheetRow = (project, task, start, end, reason) => [
  '2026-09-28',
  'u@team-mint.io',
  'U',
  project,
  'name',
  'code',
  task,
  start,
  end,
  '재택 근무',
  reason,
  'ts',
  '1',
];
// 실제 시트는 "3:00"처럼 0 없이 반환 → "03:00"으로 정규화되는지 별도 확인
const REQUEST_EARLY = {
  name: 'U',
  email: 'u@team-mint.io',
  date: '2026-09-28',
  entries: [{ project: 'Encar', taskCode: 'E1', startTime: '03:00', endTime: '04:00', reason: 'x' }],
};
const REQUEST = {
  name: 'U',
  email: 'u@team-mint.io',
  date: '2026-09-28',
  entries: [
    { project: 'Craver', taskCode: 'C1', startTime: '18:00', endTime: '19:00', reason: '리포트' },
    { project: 'LG전자', taskCode: 'L1', startTime: '19:00', endTime: '20:30', reason: '줄\n바꿈 | 파이프' },
  ],
};

const logger = { error: mock.fn() };
const makeClient = (approverEmail = 'jyj6070@team-mint.io') => ({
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
  message: { ts: '111.222', blocks: [] },
  actions: [{ action_id: actionId, value: JSON.stringify({ rows, requesterId: 'REQ' }) }],
});
const rejectView = (reason, rows = [331, 332]) => ({
  private_metadata: JSON.stringify({ rows, requesterId: 'REQ', message: { channel: 'D1', ts: '111.222' } }),
  state: { values: { rejection_reason_block: { rejection_reason: { value: reason } } } },
});
const lastUpdate = (client) => client.chat.update.mock.calls.at(-1).arguments[0];
const submit = async (client, rows = [331, 332]) => {
  await markOvertimePending(rows, 'REQ-ID');
  await sendOvertimeApprovalDm({ client, rows, requesterId: 'REQ', request: REQUEST });
};

describe('overtime approval', () => {
  beforeEach(() => {
    sheet = new Map([
      [331, sheetRow('Craver', 'C1', '18:00:00', '19:00', '리포트')],
      [332, sheetRow('LG전자', 'L1', '오후 7:00:00', '오후 8:30:00', '줄\n바꿈 | 파이프')],
    ]);
  });

  it('card summary groups hours by project', async () => {
    const client = makeClient();
    const entries = [
      { project: 'Craver', taskCode: 'C1', startTime: '18:00', endTime: '19:00', reason: 'a' },
      { project: 'Encar', taskCode: 'E1', startTime: '19:00', endTime: '19:30', reason: 'b' },
      { project: 'Craver', taskCode: 'C2', startTime: '20:00', endTime: '21:30', reason: 'c' },
    ];
    await sendOvertimeApprovalDm({ client, rows: [331], requesterId: 'REQ', request: { ...REQUEST, entries } });
    const card = client.chat.postMessage.mock.calls[0].arguments[0].blocks[1];
    assert.strictEqual(card.body.text, '3건 · 총 3시간\n──────────\nCraver 2.5시간\nEncar 0.5시간');
  });

  it('sends card + table; markOvertimePending writes 대기 and the request ID to every row', async () => {
    const client = makeClient();
    await submit(client);

    assert.deepStrictEqual(approval(331), ['', '대기', '']);
    assert.deepStrictEqual(approval(332), ['', '대기', '']);
    assert.deepStrictEqual([sheet.get(331)[17], sheet.get(332)[17]], ['REQ-ID', 'REQ-ID']);
    const { channel, blocks } = client.chat.postMessage.mock.calls[0].arguments[0];
    assert.strictEqual(channel, 'APPROVER');
    const [headline, card, divider, table] = blocks;
    assert.strictEqual(headline.type, 'section');
    assert.strictEqual(headline.text.text, '*[초과근무] 승인 요청이 도착했습니다*');
    assert.strictEqual(card.type, 'card');
    assert.strictEqual(card.title.text, 'U (u@team-mint.io)');
    assert.strictEqual(card.subtitle.text, '2026-09-28');
    assert.strictEqual(card.body.text, '2건 · 총 2.5시간\n──────────\nCraver 1시간\nLG전자 1.5시간');
    assert.deepStrictEqual(
      card.actions.map((a) => a.action_id),
      ['overtime_reject', 'overtime_approve']
    );
    assert.deepStrictEqual(JSON.parse(card.actions[0].value), { rows: [331, 332], requesterId: 'REQ' });
    assert.strictEqual(divider.type, 'divider');
    assert.strictEqual(table.type, 'markdown');
    assert.strictEqual(
      table.text,
      '| 프로젝트 | 작업 코드 | 시간 | 사유 |\n|---|---|---|---|\n' +
        '| Craver | C1 | 18:00 ~ 19:00 | 리포트 |\n' +
        '| LG전자 | L1 | 19:00 ~ 20:30 | 줄 바꿈 \\| 파이프 |'
    );
  });

  it('approve writes name + APPROVED, rebuilds DM from sheet, sends requester card', async () => {
    const client = makeClient();
    await submit(client);
    const sent = client.chat.postMessage.mock.calls[0].arguments[0].blocks;
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve'), client, logger });

    assert.deepStrictEqual(approval(331), ['윤지윤', '승인', '']);
    assert.deepStrictEqual(approval(332), ['윤지윤', '승인', '']);

    // 시트에서 복원한 표가 발송 시 표와 동일 ("오후 7:00:00" → "19:00")
    const { blocks, text } = lastUpdate(client);
    assert.match(text, /^내가 승인했습니다/);
    assert.ok(!('actions' in blocks[1]));
    assert.strictEqual(blocks[3].text, sent[3].text);

    const dm = client.chat.postMessage.mock.calls.at(-1).arguments[0];
    assert.strictEqual(dm.channel, 'REQ');
    const [headline, card, , table] = dm.blocks;
    assert.strictEqual(headline.text.text, ':white_check_mark: *[초과근무] 신청이 승인되었습니다*');
    assert.strictEqual(dm.text, ':white_check_mark: [초과근무] 신청이 승인되었습니다 (승인자: 윤지윤)');
    assert.strictEqual(card.title.text, '초과근무 신청 · 2026-09-28');
    assert.strictEqual(card.subtitle.text, '승인자: 윤지윤');
    assert.strictEqual(card.body.text, '2건 · 총 2.5시간\n──────────\nCraver 1시간\nLG전자 1.5시간');
    assert.strictEqual(table.text, sent[3].text);
    assert.ok(!JSON.stringify(dm).includes('jyj6070@team-mint.io'));
  });

  it('normalizes unpadded sheet times ("3:00") to match the sent table', async () => {
    sheet.set(333, sheetRow('Encar', 'E1', '3:00', '4:00', 'x'));
    const client = makeClient();
    await sendOvertimeApprovalDm({ client, rows: [333], requesterId: 'REQ', request: REQUEST_EARLY });
    const sent = client.chat.postMessage.mock.calls[0].arguments[0].blocks[3].text;
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [333]), client, logger });
    assert.strictEqual(lastUpdate(client).blocks[3].text, sent);
    assert.match(sent, /03:00 ~ 04:00/);
  });

  it('reject click opens reason modal without writing', async () => {
    const client = makeClient();
    await submit(client);
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_reject'), client, logger });

    assert.strictEqual(client.views.open.mock.callCount(), 1);
    assert.strictEqual(client.views.open.mock.calls[0].arguments[0].view.callback_id, 'overtime_reject_modal');
    assert.deepStrictEqual(approval(331), ['', '대기', '']);
  });

  it('reject submit requires a non-empty reason', async () => {
    const client = makeClient();
    const ack = mock.fn();
    await overtimeRejectSubmissionCallback({
      ack,
      view: rejectView('   '),
      body: { user: { id: 'APPROVER' } },
      client,
      logger,
    });

    assert.strictEqual(ack.mock.calls[0].arguments[0].response_action, 'errors');
    assert.strictEqual(client.chat.postMessage.mock.callCount(), 0);
  });

  it('reject submit writes name + REJECTED + reason and puts reason under the status line', async () => {
    const client = makeClient();
    await submit(client);
    await overtimeRejectSubmissionCallback({
      ack: mock.fn(),
      view: rejectView('시간 확인 필요'),
      body: { user: { id: 'APPROVER' } },
      client,
      logger,
    });

    assert.deepStrictEqual(approval(331), ['윤지윤', '반려', '시간 확인 필요']);
    assert.deepStrictEqual(approval(332), ['윤지윤', '반려', '시간 확인 필요']);
    const dm = client.chat.postMessage.mock.calls.at(-1).arguments[0];
    assert.strictEqual(dm.blocks[0].text.text, ':x: *[초과근무] 신청이 반려되었습니다*\n*반려 사유*\n> 시간 확인 필요');
    assert.match(dm.text, /^:x: \[초과근무\] 신청이 반려되었습니다/);
    assert.strictEqual(dm.blocks[1].subtitle.text, '반려자: 윤지윤');
    assert.ok(dm.blocks[3].text.startsWith('| 프로젝트'));
    assert.strictEqual(lastUpdate(client).text, '내가 반려했습니다.\n*반려 사유*\n> 시간 확인 필요');
    const result = lastUpdate(client).blocks.at(-1);
    assert.strictEqual(result.type, 'section');
    assert.strictEqual(result.text.text, '내가 반려했습니다.\n*반려 사유*\n> 시간 확인 필요');
  });

  it('sends the decision with request details to every OT_REQUEST_RECEIVERS member', async () => {
    for (const isApprove of [true, false]) {
      const client = makeClient();
      client.users.lookupByEmail = mock.fn(async ({ email }) => ({ user: { id: `ID:${email}` } }));
      await submit(client);
      const before = client.chat.postMessage.mock.callCount();
      if (isApprove) {
        await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve'), client, logger });
      } else {
        await overtimeRejectSubmissionCallback({
          ack: mock.fn(),
          view: rejectView('시간 확인 필요'),
          body: { user: { id: 'APPROVER' } },
          client,
          logger,
        });
      }
      const notices = client.chat.postMessage.mock.calls
        .slice(before)
        .map((c) => c.arguments[0])
        .filter((m) => m.channel !== 'REQ');
      assert.deepStrictEqual(
        notices.map((m) => m.channel),
        OT_REQUEST_RECEIVERS.map((e) => `ID:${e}`)
      );
      assert.ok(OT_REQUEST_RECEIVERS.includes('ghjoe@team-mint.io'));
      const [headline, card, , table] = notices[0].blocks;
      assert.strictEqual(
        headline.text.text,
        isApprove
          ? '*[초과근무 · 처리 확인] 윤지윤님이 U님의 신청을 승인했습니다*'
          : '*[초과근무 · 처리 확인] 윤지윤님이 U님의 신청을 반려했습니다*\n*반려 사유*\n> 시간 확인 필요'
      );
      assert.strictEqual(card.title.text, 'U (u@team-mint.io)');
      assert.strictEqual(card.subtitle.text, `2026-09-28 · ${isApprove ? '승인자' : '반려자'}: 윤지윤`);
      assert.ok(!('actions' in card));
      assert.ok(table.text.startsWith('| 프로젝트'));
      sheet.set(331, sheetRow('Craver', 'C1', '18:00:00', '19:00', '리포트'));
      sheet.set(332, sheetRow('LG전자', 'L1', '오후 7:00:00', '오후 8:30:00', '줄\n바꿈 | 파이프'));
    }
  });

  it('quotes every line of a multi-line rejection reason', async () => {
    const client = makeClient();
    await submit(client);
    await overtimeRejectSubmissionCallback({
      ack: mock.fn(),
      view: rejectView('첫 줄\n둘째 줄'),
      body: { user: { id: 'APPROVER' } },
      client,
      logger,
    });
    const dm = client.chat.postMessage.mock.calls.at(-1).arguments[0];
    assert.ok(dm.blocks[0].text.text.endsWith('\n*반려 사유*\n> 첫 줄\n> 둘째 줄'));
  });

  it('second approver sees who handled it, no write, no requester DM', async () => {
    const first = makeClient('jyj6070@team-mint.io');
    await submit(first, [331]);
    await overtimeApprovalCallback({
      ack: mock.fn(),
      body: clickBody('overtime_approve', [331]),
      client: first,
      logger,
    });

    for (const actionId of ['overtime_approve', 'overtime_reject']) {
      const second = makeClient('other@team-mint.io');
      await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody(actionId, [331]), client: second, logger });
      assert.strictEqual(lastUpdate(second).text, '윤지윤님이 이미 처리한 요청입니다. (승인)');
      assert.strictEqual(second.chat.postMessage.mock.callCount(), 0);
      assert.strictEqual(second.views.open.mock.callCount(), 0);
    }
    assert.deepStrictEqual(approval(331), ['윤지윤', '승인', '']);
  });

  it('same approver clicking again sees their own name', async () => {
    const client = makeClient('jyj6070@team-mint.io');
    await submit(client, [331]);
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [331]), client, logger });
    for (const actionId of ['overtime_approve', 'overtime_reject']) {
      await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody(actionId, [331]), client, logger });
      assert.strictEqual(lastUpdate(client).text, '윤지윤님이 이미 처리한 요청입니다. (승인)');
    }
  });

  it('legacy English statuses still work: PENDING is approvable, APPROVED shows 승인', async () => {
    sheet.set(331, [...sheetRow('Craver', 'C1', '18:00', '19:00', 'x'), '', 'PENDING', '']);
    sheet.set(332, [...sheetRow('Craver', 'C1', '18:00', '19:00', 'x'), '권세영', 'APPROVED', '']);
    const client = makeClient('jyj6070@team-mint.io');
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [331]), client, logger });
    assert.deepStrictEqual(approval(331), ['윤지윤', '승인', '']);
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [332]), client, logger });
    assert.deepStrictEqual(approval(332), ['권세영', 'APPROVED', '']);
    assert.strictEqual(lastUpdate(client).text, '권세영님이 이미 처리한 요청입니다. (승인)');
  });

  it('approver not in the map is saved with their Slack name', async () => {
    const client = makeClient('other@team-mint.io');
    await submit(client, [331]);
    await overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve', [331]), client, logger });
    assert.deepStrictEqual(approval(331), ['Other', '승인', '']);
  });

  it('reject submitted after another approver decided does not overwrite', async () => {
    const first = makeClient('jyj6070@team-mint.io');
    await submit(first, [331]);
    await overtimeApprovalCallback({
      ack: mock.fn(),
      body: clickBody('overtime_approve', [331]),
      client: first,
      logger,
    });

    const second = makeClient('other@team-mint.io');
    await overtimeRejectSubmissionCallback({
      ack: mock.fn(),
      view: rejectView('늦음', [331]),
      body: { user: { id: 'APPROVER' } },
      client: second,
      logger,
    });
    assert.deepStrictEqual(approval(331), ['윤지윤', '승인', '']);
    assert.match(lastUpdate(second).text, /이미 처리한 요청/);
    assert.strictEqual(second.chat.postMessage.mock.callCount(), 0);
  });
  it('two approvers clicking at once: one decision stands and only it is announced', async () => {
    await submit(makeClient());
    const a = makeClient('jyj6070@team-mint.io');
    const b = makeClient('sykwon@team-mint.io');
    for (const c of [a, b]) c.users.lookupByEmail = mock.fn(async ({ email }) => ({ user: { id: `ID:${email}` } }));
    await Promise.all([
      overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve'), client: a, logger }),
      overtimeApprovalCallback({ ack: mock.fn(), body: clickBody('overtime_approve'), client: b, logger }),
    ]);
    const sent = [a, b].flatMap((c) => c.chat.postMessage.mock.calls.map((x) => x.arguments[0]));
    const winner = approval(331)[0];
    assert.deepStrictEqual(approval(332)[0], winner);
    assert.strictEqual(sent.filter((m) => m.channel === 'REQ').length, 1);
    assert.strictEqual(sent.filter((m) => m.channel !== 'REQ').length, OT_REQUEST_RECEIVERS.length);
    assert.ok(sent.every((m) => m.text.includes(winner)));
    const loser = winner === '윤지윤' ? b : a;
    assert.strictEqual(lastUpdate(loser).text, `${winner}님이 이미 처리한 요청입니다. (승인)`);
  });
});
