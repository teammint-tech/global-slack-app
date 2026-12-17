import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import { overtimeConfirmationSubmissionCallback } from '../../features/overtime/confirmation-submission.js';
import sheetsClient from '../../utils/googleSheetsClient.js';

// 초과근무 탭을 A:R 행 배열로 대체 (행 번호 = 인덱스 + 1)
let sheet;
let fail;
let reads;
const col = (c) => c.charCodeAt(0) - 65;
// 시트 호출마다 한 번 양보: 두 제출을 Promise.all 로 돌리면 읽기·저장이 서로 끼어듦
const tick = () => new Promise((r) => setImmediate(r));
sheetsClient.readSheetData = async (_id, r) => {
  await tick();
  if (fail.read) throw new Error('read failed');
  if (fail.readOnce) {
    fail.readOnce = false;
    throw new Error('read failed once');
  }
  reads.push(r);
  if (/!A:A$/.test(r)) return sheet.map((row) => [row[0]]);
  const [, r1, r2] = r.match(/!A(\d+):R(\d+)$/);
  return sheet.slice(Number(r1) - 1, Number(r2)).map((row) => row.slice(0, 18));
};
sheetsClient.appendTimeRecords = mock.fn(async (entries) => {
  await tick();
  if (fail.append) throw new Error('append failed');
  const first = sheet.length + 1;
  for (const e of entries) {
    sheet.push([
      e.date,
      e.email,
      e.name,
      e.project,
      'name',
      'code',
      e.taskCode,
      e.startTime,
      e.endTime,
      '재택 근무',
      e.reason,
      'ts',
      '1',
    ]);
  }
  return { updates: { updatedRange: `'Overtime_260929'!A${first}:L${sheet.length}` } };
});
sheetsClient.batchUpdateRanges = mock.fn(async (_id, data) => {
  await tick();
  if (fail.batch) throw new Error('batch failed');
  for (const {
    range,
    values: [values],
  } of data) {
    const [, c1, r1] = range.match(/!([A-Z])(\d+)/);
    values.forEach((v, i) => {
      sheet[Number(r1) - 1][col(c1) + i] = v;
    });
  }
});

const entry = (taskCode, startTime, endTime) => ({
  date: '2026-12-09',
  email: 'u@team-mint.io',
  name: 'U',
  project: 'Encar',
  taskCode,
  startTime,
  endTime,
  reason: 'r',
});
const ENTRIES = [entry('E1', '17:10', '18:00'), entry('-', '18:00', '18:25')];
const view = (entries = ENTRIES, requestId) => ({
  private_metadata: JSON.stringify({
    bufferedEntries: entries,
    userEmail: 'u@team-mint.io',
    userName: 'U',
    createdDate: '2026-12-09',
    requestId,
  }),
});
const makeClient = () => ({
  users: { lookupByEmail: mock.fn(async () => ({ user: { id: 'APPROVER' } })) },
  chat: { postMessage: mock.fn(), update: mock.fn() },
});
// 승인 DM은 응답 후 백그라운드로 발송: 핸들러가 돌려준 background 를 기다린 뒤 확인
const submit = async (client, entries, id) => {
  const ack = mock.fn();
  const res = await overtimeConfirmationSubmissionCallback({
    ack,
    view: view(entries, id),
    body: { user: { id: 'REQ' } },
    client,
    logger: { error: mock.fn() },
  });
  await res?.background;
  return ack.mock.calls[0].arguments[0].view.blocks[0].text.text;
};
const approvalDms = (client) => client.chat.postMessage.mock.calls.length;
const status = (row) => sheet[row - 1][14];
const requestId = (row) => sheet[row - 1][17];
const filler = (n) =>
  Array.from({ length: n }, (_, i) => [
    '2026-01-01',
    `x${i}@team-mint.io`,
    'X',
    'P',
    'n',
    'c',
    'T',
    '09:00',
    '10:00',
    '',
    'r',
    'ts',
    '1',
    '',
    '승인',
  ]);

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
    const gate = new Promise((r) => {
      open = r;
    });
    const client = makeClient();
    client.chat.postMessage = mock.fn(() => gate);
    const ack = mock.fn();
    const res = await overtimeConfirmationSubmissionCallback({
      ack,
      view: view(),
      body: { user: { id: 'REQ' } },
      client,
      logger: { error: mock.fn() },
    });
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
    const old = [
      '2026-12-09',
      'u@team-mint.io',
      'U',
      'Encar',
      'n',
      'c',
      'E1',
      '17:10',
      '18:00',
      '',
      'r',
      'ts',
      '1',
      '',
      '대기',
    ];
    // 2행: 500행 범위 밖의 같은 항목 → 다시 저장됨 / 마지막 행: 범위 안 → 건너뜀
    sheet.push(old, ...filler(600), [...old.slice(0, 6), '-', '18:00', '18:25', ...old.slice(9)]);
    const before = sheet.length;
    await submit(makeClient());
    assert.ok(reads.includes("'Overtime_260929'!A:A"));
    assert.ok(reads.includes(`'Overtime_260929'!A${before - 499}:R${before}`));
    assert.strictEqual(sheet.length, before + 1);
    assert.strictEqual(sheet.at(-1)[6], 'E1');
  });

  it('matches sheet display formats (오후 time, dotted date)', async () => {
    sheet.push([
      '2026. 12. 9',
      'u@team-mint.io',
      'U',
      'Encar',
      'n',
      'c',
      'E1',
      '오후 5:10:00',
      '오후 6:00:00',
      '',
      'r',
      'ts',
      '1',
      '',
      '대기',
    ]);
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
    sheet.push([
      '2026-12-09',
      'u@team-mint.io',
      'U',
      'GlobalTeam',
      'n',
      'c',
      'N/A',
      '18:30',
      '19:00',
      '',
      'r',
      'ts',
      '1',
      '',
      '대기',
    ]);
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
    client.chat.postMessage = mock.fn(async () => {
      throw new Error('slack down');
    });
    const text = await submit(client);
    assert.match(text, /제출되었습니다/);
    assert.deepStrictEqual([status(2), status(3)], ['대기', '대기']);
  });
  describe('two submits at once (both pass the check before either saves)', () => {
    const both = async (a, b) => {
      const [ca, cb] = [makeClient(), makeClient()];
      const [ta, tb] = await Promise.all([submit(ca, a), submit(cb, b)]);
      return { ca, cb, ta, tb };
    };
    const note = (row) => sheet[row - 1][15];

    it('the later copy is marked 중복 with a note, only the earlier one is requested', async () => {
      const { ca, cb, ta, tb } = await both();
      assert.strictEqual(sheet.length, 5);
      assert.deepStrictEqual([2, 3, 4, 5].map(status), ['대기', '대기', '중복', '중복']);
      assert.match(note(4), /중복 제출/);
      assert.match(note(4), /2행/);
      assert.match(note(5), /3행/);
      assert.strictEqual(approvalDms(ca) + approvalDms(cb), 2); // 승인자 2명에게 1번씩
      assert.match(ta, /제출되었습니다/);
      assert.match(tb, /제출되었습니다/);
    });

    it('only the overlapping entry is marked; the new one is requested on its own', async () => {
      const extra = entry('E3', '20:00', '21:00');
      const { cb } = await both(ENTRIES, [ENTRIES[0], extra]);
      assert.deepStrictEqual([2, 3, 4, 5].map(status), ['대기', '대기', '중복', '대기']);
      assert.notStrictEqual(requestId(5), requestId(2));
      const value = JSON.parse(cb.chat.postMessage.mock.calls[0].arguments[0].blocks[1].actions[1].value);
      assert.deepStrictEqual(value.rows, [5]);
    });

    it('different entries at the same time are both requested', async () => {
      const other = { ...entry('L1', '17:10', '18:00'), project: 'LG전자' };
      const { ca, cb } = await both([ENTRIES[0]], [other]);
      assert.deepStrictEqual([2, 3].map(status), ['대기', '대기']);
      assert.ok(approvalDms(ca) > 0 && approvalDms(cb) > 0);
    });
  });

  it('when the first check could not read, an earlier 대기 copy still marks the new row 중복', async () => {
    sheet.push([
      '2026-12-09',
      'u@team-mint.io',
      'U',
      'Encar',
      'n',
      'c',
      'E1',
      '17:10',
      '18:00',
      '',
      'r',
      'ts',
      '1',
      '',
      '대기',
    ]);
    fail.readOnce = true;
    const client = makeClient();
    await submit(client);
    assert.deepStrictEqual([3, 4].map(status), ['중복', '대기']);
    const value = JSON.parse(client.chat.postMessage.mock.calls[0].arguments[0].blocks[1].actions[1].value);
    assert.deepStrictEqual(value.rows, [4]);
  });

  it('an earlier 반려 copy does not make the new row 중복', async () => {
    sheet.push([
      '2026-12-09',
      'u@team-mint.io',
      'U',
      'Encar',
      'n',
      'c',
      'E1',
      '17:10',
      '18:00',
      '',
      'r',
      'ts',
      '1',
      '',
      '반려',
    ]);
    fail.readOnce = true;
    await submit(makeClient());
    assert.deepStrictEqual([3, 4].map(status), ['대기', '대기']);
  });

  it('a 중복 row does not block submitting that entry again', async () => {
    sheet.push([
      '2026-12-09',
      'u@team-mint.io',
      'U',
      'Encar',
      'n',
      'c',
      'E1',
      '17:10',
      '18:00',
      '',
      'r',
      'ts',
      '1',
      '',
      '중복',
    ]);
    await submit(makeClient(), [ENTRIES[0]]);
    assert.strictEqual(sheet.length, 3);
    assert.strictEqual(status(3), '대기');
  });

  it('no other submit saved in between: no extra read after saving', async () => {
    await submit(makeClient());
    assert.strictEqual(reads.length, 2); // A:A + 마지막 500행
  });
  describe('request ID from the confirmation modal (second check)', () => {
    it('saved rows get the modal ID', async () => {
      await submit(makeClient(), ENTRIES, 'abc12345');
      assert.deepStrictEqual([requestId(2), requestId(3)], ['abc12345', 'abc12345']);
    });

    it('a retry is skipped by ID even when the content check cannot read the sheet row', async () => {
      await submit(makeClient(), ENTRIES, 'abc12345');
      // 시트가 날짜를 읽을 수 없는 형식으로 보여주는 경우: 내용 비교로는 못 찾음
      sheet[1][0] = '12/9/2026';
      sheet[2][0] = '12/9/2026';
      const again = makeClient();
      const text = await submit(again, ENTRIES, 'abc12345');
      assert.strictEqual(sheet.length, 3);
      assert.strictEqual(approvalDms(again), 0);
      assert.match(text, /제출되었습니다/);
    });

    it('an ID whose rows were rejected does not block saving again', async () => {
      await submit(makeClient(), ENTRIES, 'abc12345');
      sheet[1][0] = '12/9/2026';
      sheet[2][0] = '12/9/2026';
      sheet[1][14] = '반려';
      sheet[2][14] = '반려';
      await submit(makeClient(), ENTRIES, 'abc12345');
      assert.strictEqual(sheet.length, 5);
    });

    it('same content from a new modal (new ID) is still caught by the content check', async () => {
      await submit(makeClient(), ENTRIES, 'abc12345');
      const again = makeClient();
      await submit(again, ENTRIES, 'zzz99999');
      assert.strictEqual(sheet.length, 3);
      assert.strictEqual(approvalDms(again), 0);
    });

    it('a modal opened before this change (no ID) still gets an ID on its rows', async () => {
      await submit(makeClient(), ENTRIES);
      assert.match(requestId(2), /^[0-9a-f]{8}$/);
    });
  });
});
