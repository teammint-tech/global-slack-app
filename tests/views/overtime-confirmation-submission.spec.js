import assert from 'node:assert';
import { beforeEach, describe, it, mock } from 'node:test';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { overtimeConfirmationSubmissionCallback } from '../../listeners/views/overtime-confirmation-submission.js';

// 초과근무 탭을 A:R 행 배열로 대체 (행 번호 = 인덱스 + 1)
let sheet;
let fail;
let reads;
const col = (c) => c.charCodeAt(0) - 65;
sheetsClient.readSheetData = async (_id, r) => {
  if (fail.read) throw new Error('read failed');
  reads.push(r);
  if (/!A:A$/.test(r)) return sheet.map((row) => [row[0]]);
  const [, r1, r2] = r.match(/!A(\d+):O(\d+)$/);
  return sheet.slice(Number(r1) - 1, Number(r2)).map((row) => row.slice(0, 15));
};
sheetsClient.appendTimeRecords = mock.fn(async (entries) => {
  if (fail.append) throw new Error('append failed');
  const first = sheet.length + 1;
  entries.forEach((e) => sheet.push([e.date, e.email, e.name, e.project, 'name', 'code', e.taskCode, e.startTime, e.endTime, '재택 근무', e.reason, 'ts', '1']));
  return { updates: { updatedRange: `'Overtime_260929'!A${first}:L${sheet.length}` } };
});
sheetsClient.batchUpdateRanges = mock.fn(async (_id, data) => {
  if (fail.batch) throw new Error('batch failed');
  for (const { range, values: [values] } of data) {
    const [, c1, r1] = range.match(/!([A-Z])(\d+)/);
    values.forEach((v, i) => { sheet[Number(r1) - 1][col(c1) + i] = v; });
  }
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
// 승인 DM은 응답 후 백그라운드로 발송: 핸들러가 돌려준 background 를 기다린 뒤 확인
const submit = async (client, entries) => {
  const ack = mock.fn();
  const res = await overtimeConfirmationSubmissionCallback({ ack, view: view(entries), body: { user: { id: 'REQ' } }, client, logger: { error: mock.fn() } });
  await res?.background;
  return ack.mock.calls[0].arguments[0].view.blocks[0].text.text;
};
const approvalDms = (client) => client.chat.postMessage.mock.calls.length;
const status = (row) => sheet[row - 1][14];
const requestId = (row) => sheet[row - 1][17];
const filler = (n) => Array.from({ length: n }, (_, i) => ['2026-01-01', `x${i}@team-mint.io`, 'X', 'P', 'n', 'c', 'T', '09:00', '10:00', '', 'r', 'ts', '1', '', '승인']);

describe('overtime confirmation submission', () => {
  beforeEach(() => {
    sheet = [['Date', 'Email']];
    fail = {};
    reads = [];
    sheetsClient.appendTimeRecords.mock.resetCalls();
    sheetsClient.batchUpdateRanges.mock.resetCalls();
  });

  it('saves all entries in one append, marks them 대기 with one request ID, and sends approval DMs', async () => {
    const client = makeClient();
    const text = await submit(client);
    assert.strictEqual(sheet.length, 3);
    assert.strictEqual(sheetsClient.appendTimeRecords.mock.callCount(), 1);
    assert.strictEqual(sheetsClient.batchUpdateRanges.mock.callCount(), 1);
    assert.deepStrictEqual([status(2), status(3)], ['대기', '대기']);
    assert.ok(requestId(2));
    assert.strictEqual(requestId(2), requestId(3));
    assert.ok(approvalDms(client) > 0);
    const value = JSON.parse(client.chat.postMessage.mock.calls[0].arguments[0].blocks[1].actions[1].value);
    assert.deepStrictEqual(value.rows, [2, 3]);
    assert.match(text, /제출되었습니다/);
  });

  it('two requests get different request IDs', async () => {
    await submit(makeClient());
    await submit(makeClient(), [entry('E1', '20:00', '21:00')]);
    assert.notStrictEqual(requestId(2), requestId(4));
  });

  it('replies before the approval DMs finish (rows already 대기)', async () => {
    let open;
    const gate = new Promise((r) => { open = r; });
    const client = makeClient();
    client.chat.postMessage = mock.fn(() => gate);
    const ack = mock.fn();
    const res = await overtimeConfirmationSubmissionCallback({ ack, view: view(), body: { user: { id: 'REQ' } }, client, logger: { error: mock.fn() } });
    assert.strictEqual(ack.mock.callCount(), 1);
    assert.deepStrictEqual([status(2), status(3)], ['대기', '대기']);
    open();
    await res.background;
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

  it('the duplicate check reads only the last 500 rows', async () => {
    const old = ['2026-12-09', 'u@team-mint.io', 'U', 'Encar', 'n', 'c', 'E1', '17:10', '18:00', '', 'r', 'ts', '1', '', '대기'];
    // 2행: 500행 범위 밖의 같은 항목 → 다시 저장됨 / 마지막 행: 범위 안 → 건너뜀
    sheet.push(old, ...filler(600), [...old.slice(0, 6), '-', '18:00', '18:25', ...old.slice(9)]);
    const before = sheet.length;
    await submit(makeClient());
    assert.ok(reads.includes("'Overtime_260929'!A:A"));
    assert.ok(reads.includes(`'Overtime_260929'!A${before - 499}:O${before}`));
    assert.strictEqual(sheet.length, before + 1);
    assert.strictEqual(sheet.at(-1)[6], 'E1');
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

  it('a different project at the same time is not a duplicate', async () => {
    sheet.push(['2026-12-09', 'u@team-mint.io', 'U', 'GlobalTeam', 'n', 'c', 'N/A', '18:30', '19:00', '', 'r', 'ts', '1', '', '대기']);
    const other = { ...entry(undefined, '18:30', '19:00'), project: 'LG전자' };
    await submit(makeClient(), [other]);
    assert.strictEqual(sheet.length, 3);
  });

  it('rows saved but never requested (empty status) get 대기 and the approval DM on resubmit', async () => {
    // 첫 제출이 행만 저장하고 대기 기록·DM 전에 끊긴 경우
    sheet.push(['2026-12-09', 'u@team-mint.io', 'U', 'Encar', 'n', 'c', 'E1', '17:10', '18:00', '', 'r', 'ts', '1']);
    sheet.push(['2026-12-09', 'u@team-mint.io', 'U', 'Encar', 'n', 'c', '-', '18:00', '18:25', '', 'r', 'ts', '1']);
    const client = makeClient();
    await submit(client);
    assert.strictEqual(sheet.length, 3);
    assert.strictEqual(sheetsClient.appendTimeRecords.mock.callCount(), 0);
    assert.ok(approvalDms(client) > 0);
    assert.deepStrictEqual([status(2), status(3)], ['대기', '대기']);
    assert.strictEqual(requestId(2), requestId(3));
    // 리마인더 크론이 예전 저장 시각이 아니라 지금부터 계산하도록 생성 시각(L)을 새로 기록
    assert.match(sheet[1][11], /^'\d{4}\.\d{2}\.\d{2} {2}\d{2}:\d{2}:\d{2}$/);
    assert.strictEqual(sheet[1][11], sheet[2][11]);
  });

  it('saves anyway when the duplicate check cannot read the sheet', async () => {
    fail.read = true;
    const text = await submit(makeClient());
    assert.strictEqual(sheet.length, 3);
    assert.match(text, /제출되었습니다/);
  });

  it('append failure: nothing saved, failure shown, no DM', async () => {
    fail.append = true;
    const client = makeClient();
    const text = await submit(client);
    assert.strictEqual(sheet.length, 1);
    assert.match(text, /실패:\* 2건/);
    assert.strictEqual(approvalDms(client), 0);
  });

  it('status write failure: rows stay saved, no DM, asks to resubmit; the resubmit requests approval', async () => {
    fail.batch = true;
    const client = makeClient();
    const text = await submit(client);
    assert.strictEqual(sheet.length, 3);
    assert.match(text, /다시 제출/);
    assert.strictEqual(approvalDms(client), 0);

    fail.batch = false;
    const again = makeClient();
    await submit(again);
    assert.strictEqual(sheet.length, 3);
    assert.deepStrictEqual([status(2), status(3)], ['대기', '대기']);
    assert.ok(approvalDms(again) > 0);
  });

  it('DM failure: rows stay 대기 and the handler does not throw', async () => {
    const client = makeClient();
    client.chat.postMessage = mock.fn(async () => { throw new Error('slack down'); });
    const text = await submit(client);
    assert.match(text, /제출되었습니다/);
    assert.deepStrictEqual([status(2), status(3)], ['대기', '대기']);
  });
});
