import assert from 'node:assert';
import { beforeEach, describe, it, mock } from 'node:test';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { overtimeConfirmationSubmissionCallback } from '../../listeners/views/overtime-confirmation-submission.js';

// 초과근무 탭을 A:P 행 배열로 대체 (행 번호 = 인덱스 + 1)
let sheet;
let failRead;
sheetsClient.readSheetData = async (_id, r) => {
  if (failRead) throw new Error('read failed');
  if (/!A:O$/.test(r)) return sheet.map((row) => row.slice(0, 15));
  const [, r1, , r2] = r.match(/!([A-Z])(\d+):([A-Z])(\d+)$/).slice(1);
  return sheet.slice(Number(r1) - 1, Number(r2));
};
sheetsClient.updateRange = async (_id, r, [values]) => {
  const row = Number(r.match(/!N(\d+)/)[1]);
  values.forEach((v, i) => { sheet[row - 1][13 + i] = v; });
};
sheetsClient.appendTimeRecord = mock.fn(async (e) => {
  sheet.push([e.date, e.email, e.name, e.project, 'name', 'code', e.taskCode, e.startTime, e.endTime, '재택 근무', e.reason, 'ts', '1']);
  return { updates: { updatedRange: `'Overtime_260929'!A${sheet.length}:L${sheet.length}` } };
});

const entry = (taskCode, startTime, endTime) => ({
  date: '2026-12-09', email: 'u@team-mint.io', name: 'U', project: 'Encar', taskCode, startTime, endTime, reason: 'r',
});
const ENTRIES = [entry('E1', '17:10', '18:00'), entry('-', '18:00', '18:25')];
const view = (entries = ENTRIES) => ({
  private_metadata: JSON.stringify({ bufferedEntries: entries, userEmail: 'u@team-mint.io', userName: 'U', createdDate: '2026-12-09' }),
});
const makeClient = () => ({
  users: { lookupByEmail: mock.fn(async () => ({ user: { id: 'APPROVER' } })) },
  chat: { postMessage: mock.fn(), update: mock.fn() },
});
const submit = async (client, entries) => {
  const ack = mock.fn();
  await overtimeConfirmationSubmissionCallback({ ack, view: view(entries), body: { user: { id: 'REQ' } }, client, logger: { error: mock.fn() } });
  return ack.mock.calls[0].arguments[0].view.blocks[0].text.text;
};
const approvalDms = (client) => client.chat.postMessage.mock.calls.length;

describe('overtime confirmation submission', () => {
  beforeEach(() => {
    sheet = [['Date', 'Email']];
    failRead = false;
    sheetsClient.appendTimeRecord.mock.resetCalls();
  });

  it('saves every entry once and sends approval DMs', async () => {
    const client = makeClient();
    const text = await submit(client);
    assert.strictEqual(sheet.length, 3);
    assert.ok(approvalDms(client) > 0);
    assert.match(text, /제출되었습니다/);
  });

  it('a second submit of the same request saves nothing and sends no DM', async () => {
    await submit(makeClient());
    const again = makeClient();
    const text = await submit(again);
    assert.strictEqual(sheet.length, 3);
    assert.strictEqual(approvalDms(again), 0);
    assert.match(text, /제출되었습니다/);
    assert.match(text, /Encar/);
  });

  it('matches sheet display formats (오후 time, dotted date)', async () => {
    sheet.push(['2026. 12. 9', 'u@team-mint.io', 'U', 'Encar', 'n', 'c', 'E1', '오후 5:10:00', '오후 6:00:00', '', 'r', 'ts', '1', '', '대기']);
    await submit(makeClient());
    assert.strictEqual(sheet.length, 3);
    assert.strictEqual(sheet[2][6], '-');
  });

  it('rejected or archived rows can be submitted again', async () => {
    await submit(makeClient());
    sheet[1][14] = '반려';
    sheet[2][14] = '보관';
    await submit(makeClient());
    assert.strictEqual(sheet.length, 5);
  });

  it('a different time is not treated as a duplicate', async () => {
    await submit(makeClient());
    await submit(makeClient(), [entry('E1', '18:30', '19:00')]);
    assert.strictEqual(sheet.length, 4);
  });

  it('saves anyway when the duplicate check cannot read the sheet', async () => {
    failRead = true;
    await submit(makeClient()).catch(() => {});
    assert.strictEqual(sheetsClient.appendTimeRecord.mock.callCount(), 2);
  });

  it('rows saved but never requested (empty status) get the approval DM on resubmit', async () => {
    // 첫 제출이 행만 저장하고 대기 기록·DM 전에 끊긴 경우
    sheet.push(['2026-12-09', 'u@team-mint.io', 'U', 'Encar', 'n', 'c', 'E1', '17:10', '18:00', '', 'r', 'ts', '1']);
    sheet.push(['2026-12-09', 'u@team-mint.io', 'U', 'Encar', 'n', 'c', '-', '18:00', '18:25', '', 'r', 'ts', '1']);
    const client = makeClient();
    await submit(client);
    assert.strictEqual(sheet.length, 3);
    assert.ok(approvalDms(client) > 0);
    assert.strictEqual(sheet[1][14], '대기');
    assert.strictEqual(sheet[2][14], '대기');
  });

  it('a different project at the same time is not a duplicate', async () => {
    sheet.push(['2026-12-09', 'u@team-mint.io', 'U', 'GlobalTeam', 'n', 'c', 'N/A', '18:30', '19:00', '', 'r', 'ts', '1', '', '대기']);
    const other = { ...entry(undefined, '18:30', '19:00'), project: 'LG전자' };
    await submit(makeClient(), [other]);
    assert.strictEqual(sheet.length, 3);
  });
});
