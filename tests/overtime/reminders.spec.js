import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import { overtimeApprovalCallback } from '../../features/overtime/approval.js';
import { runOvertimeReminders } from '../../features/overtime/reminders.js';
import sheetsClient from '../../utils/googleSheetsClient.js';

// 시트: 2행부터 A:P 배열. 전체 읽기(A2:P)와 행 단위 읽기/쓰기 모두 지원
let sheet;
const col = (c) => c.charCodeAt(0) - 65;
sheetsClient.readSheetData = async (_id, r) => {
  const [, c1, r1, c2, r2] = r.match(/!([A-Z])(\d+):([A-Z])(\d*)$/);
  const end = r2 ? Number(r2) : sheet.length + 1;
  return sheet.slice(Number(r1) - 2, end - 1).map((row) => row.slice(col(c1), col(c2) + 1));
};
sheetsClient.updateRange = async (_id, r, [values]) => {
  const [, c1, r1] = r.match(/!([A-Z])(\d+):/);
  values.forEach((v, i) => {
    sheet[Number(r1) - 2][col(c1) + i] = v;
  });
};
sheetsClient.batchUpdateRanges = async (_id, data) => {
  for (const { range, values } of data) await sheetsClient.updateRange(_id, range, values);
};
const status = (row) => sheet[row - 2][14];

// NOW = 2026-09-30 09:00 VN
const NOW = new Date('2026-09-30T02:00:00Z');
const row = (email, created, st = '대기', project = 'Craver', requestId) => [
  '2026-09-28',
  email,
  'U',
  project,
  'name',
  'code',
  'C1',
  '18:00',
  '19:00',
  '재택 근무',
  'x',
  created,
  '1',
  '',
  st,
  '',
  '',
  ...(requestId ? [requestId] : []),
];

const makeClient = () => ({
  users: {
    lookupByEmail: mock.fn(async ({ email }) => ({ user: { id: `ID:${email}` } })),
    info: mock.fn(async () => ({ user: { name: 'h', profile: { email: 'jyj6070@team-mint.io' } } })),
  },
  chat: { postMessage: mock.fn(), update: mock.fn() },
});
const posts = (client) => client.chat.postMessage.mock.calls.map((c) => c.arguments[0]);

describe('overtime reminders', () => {
  beforeEach(() => {
    sheet = [
      row('a@team-mint.io', '2026.09.29  12:00:00'), // 2: 21시간 → 그대로
      row('b@team-mint.io', '2026.09.28  20:00:00'), // 3: 37시간 → 리마인더 (4행과 한 신청)
      row('b@team-mint.io', '2026.09.28  20:00:02', '대기', 'Encar'), // 4
      row('c@team-mint.io', '2026.09.27  20:00:00'), // 5: 61시간 → 보관
      row('d@team-mint.io', '2026.09.20  20:00:00', '승인'), // 6: 처리 완료 → 무시
      row('e@team-mint.io', '2026.09.20  20:00:00', 'PENDING'), // 7: 영어 대기 → 보관
    ];
  });

  it('reminds approvers after 24h, archives after 48h, skips fresh and handled', async () => {
    const client = makeClient();
    const result = await runOvertimeReminders({ client, now: NOW });

    assert.deepStrictEqual(result, { reminded: 1, archived: 2, failed: 0 });
    assert.deepStrictEqual([2, 3, 4, 5, 6, 7].map(status), ['대기', '대기', '대기', '보관', '승인', '보관']);

    const [reminder, reminder2, ...archived] = posts(client);
    assert.strictEqual(reminder2.channel, 'ID:sykwon@team-mint.io');
    assert.strictEqual(reminder.channel, 'ID:jyj6070@team-mint.io');
    assert.strictEqual(reminder.blocks[0].text.text, '*[초과근무] 24시간 동안 처리되지 않은 요청입니다*');
    assert.deepStrictEqual(JSON.parse(reminder.blocks[1].actions[1].value), {
      rows: [3, 4],
      requesterId: 'ID:b@team-mint.io',
    });
    assert.deepStrictEqual(
      archived.map((m) => m.channel),
      [
        'ID:c@team-mint.io',
        'ID:jyj6070@team-mint.io',
        'ID:sykwon@team-mint.io',
        'ID:e@team-mint.io',
        'ID:jyj6070@team-mint.io',
        'ID:sykwon@team-mint.io',
      ]
    );
    assert.strictEqual(
      archived[0].blocks[0].text.text,
      '*[초과근무] U님의 신청이 48시간 내 처리되지 않아 보관되었습니다*'
    );
  });

  it('reminds only once across the day checks, then still archives at 48h', async () => {
    sheet = [row('b@team-mint.io', '2026.09.28  20:00:00')];
    const client = makeClient();
    // 09-30 08:00, 11:30, 13:00, 18:00 VN (36~46시간)
    for (const t of ['01:00', '04:30', '06:00', '11:00']) {
      await runOvertimeReminders({ client, now: new Date(`2026-09-30T${t}:00Z`) });
    }
    assert.strictEqual(posts(client).length, 2); // 승인자 2명에게 1회씩;
    assert.strictEqual(sheet[0][16], "'2026.09.30  08:00:00");

    const result = await runOvertimeReminders({ client, now: new Date('2026-10-01T01:00:00Z') });
    assert.deepStrictEqual(result, { reminded: 0, archived: 1, failed: 0 });
    assert.strictEqual(status(2), '보관');
  });

  it('submitter who is also an approver gets both the submitter and approver notice', async () => {
    sheet = [row('jyj6070@team-mint.io', '2026.09.27  20:00:00')];
    const client = makeClient();
    await runOvertimeReminders({ client, now: NOW });
    const [submitter, approver] = posts(client);
    assert.deepStrictEqual(
      [submitter.channel, approver.channel],
      ['ID:jyj6070@team-mint.io', 'ID:jyj6070@team-mint.io']
    );
    assert.strictEqual(
      submitter.blocks[0].text.text,
      '*[초과근무] U님의 신청이 48시간 내 처리되지 않아 보관되었습니다*'
    );
    assert.strictEqual(
      approver.blocks[0].text.text,
      '*[초과근무] U님의 승인 요청이 48시간 내 처리되지 않아 보관되었습니다*'
    );
    assert.strictEqual(approver.blocks[1].title.text, 'U (jyj6070@team-mint.io)');
  });

  it('does not merge rows from different people or far-apart submissions', async () => {
    sheet = [
      row('b@team-mint.io', '2026.09.28  20:00:00'),
      row('x@team-mint.io', '2026.09.28  20:00:01'),
      row('x@team-mint.io', '2026.09.28  21:00:00'),
    ];
    const client = makeClient();
    const result = await runOvertimeReminders({ client, now: NOW });
    assert.strictEqual(result.reminded, 3);
  });

  it('clicking an archived request shows it was archived and writes nothing', async () => {
    const client = makeClient();
    await runOvertimeReminders({ client, now: NOW });
    const body = {
      user: { id: 'APPROVER' },
      channel: { id: 'D1' },
      message: { ts: '1.2' },
      actions: [{ action_id: 'overtime_approve', value: JSON.stringify({ rows: [5], requesterId: 'REQ' }) }],
    };
    await overtimeApprovalCallback({ ack: mock.fn(), body, client, logger: { error: mock.fn() } });
    assert.strictEqual(status(5), '보관');
    assert.strictEqual(
      client.chat.update.mock.calls.at(-1).arguments[0].text,
      '48시간 내 처리되지 않아 보관된 요청입니다. (보관)'
    );
  });
  it('groups rows by request ID even when they are apart or far apart in time', async () => {
    sheet = [
      row('b@team-mint.io', '2026.09.28  20:00:00', '대기', 'Craver', 'R1'),
      row('x@team-mint.io', '2026.09.28  20:00:01', '대기', 'Craver', 'R2'),
      row('b@team-mint.io', '2026.09.28  20:05:00', '대기', 'Encar', 'R1'),
    ];
    const client = makeClient();
    const result = await runOvertimeReminders({ client, now: NOW });
    assert.strictEqual(result.reminded, 2);
    const rows = posts(client).map((m) => JSON.parse(m.blocks[1].actions[1].value).rows);
    assert.deepStrictEqual(rows[0], [2, 4]);
  });

  it('adjacent rows of the same person within 60s but different request IDs stay separate', async () => {
    sheet = [
      row('b@team-mint.io', '2026.09.28  20:00:00', '대기', 'Craver', 'R1'),
      row('b@team-mint.io', '2026.09.28  20:00:05', '대기', 'Encar', 'R2'),
    ];
    const result = await runOvertimeReminders({ client: makeClient(), now: NOW });
    assert.strictEqual(result.reminded, 2);
  });

  it('a row with a request ID is never merged into an old row without one', async () => {
    sheet = [
      row('b@team-mint.io', '2026.09.28  20:00:00'),
      row('b@team-mint.io', '2026.09.28  20:00:05', '대기', 'Encar', 'R1'),
    ];
    const result = await runOvertimeReminders({ client: makeClient(), now: NOW });
    assert.strictEqual(result.reminded, 2);
  });
});
