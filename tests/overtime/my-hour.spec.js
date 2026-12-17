import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { timeEntryCommandCallback } from '../../features/overtime/command.js';
import { buildOvertimeMyHourBlocks, parseMonth, respondWithOvertimeMyHour } from '../../features/overtime/my-hour.js';
import sheetsClient from '../../utils/googleSheetsClient.js';

const row = (date, email, status) => [
  date,
  email,
  'U',
  'Craver',
  'n',
  'c',
  'C|1',
  '오후 6:00:00',
  '19:30',
  '재택',
  'x',
  'ts',
  '1',
  '',
  status,
];

describe('overtime my-hour', () => {
  const month = '2026-09';

  it('지정 월 본인 행만 날짜 오름차순 markdown 표로', () => {
    const blocks = buildOvertimeMyHourBlocks(
      [
        row('2026. 9. 3', 'U@team-mint.io', 'APPROVED'),
        row('2026-09-28', 'u@team-mint.io', '대기'),
        row('2026-08-30', 'u@team-mint.io', '승인'),
        row('2026-09-10', 'other@team-mint.io', '승인'),
      ],
      'u@team-mint.io',
      month
    );
    const lines = blocks[2].text.split('\n');
    assert.strictEqual(blocks[2].type, 'markdown');
    assert.strictEqual(lines.length, 4);
    assert.strictEqual(lines[2], '| 2026-09-03 | Craver | C\\|1 | 18:00 ~ 19:30 | 승인 |');
    assert.strictEqual(lines[3], '| 2026-09-28 | Craver | C\\|1 | 18:00 ~ 19:30 | 대기 |');
  });

  it('요약: 총/프로젝트별 시간은 승인 건만, 상태별 건수', () => {
    const r = (status, project, start, end) => [
      ...row('2026-09-10', 'u@team-mint.io', status).slice(0, 3),
      project,
      'n',
      'c',
      'T',
      start,
      end,
      '',
      '',
      '',
      '',
      '',
      status,
    ];
    const blocks = buildOvertimeMyHourBlocks(
      [
        r('승인', 'Craver', '18:00', '20:00'),
        r('대기', 'LG전자', '18:00', '19:30'),
        r('반려', 'Craver', '18:00', '22:00'),
        r('보관', 'Encar', '18:00', '22:00'),
      ],
      'u@team-mint.io',
      month
    );
    assert.strictEqual(
      blocks[1].text.text,
      [
        '*U* (u@team-mint.io)',
        '• 총 시간: 2시간',
        '• 프로젝트별: Craver 2시간',
        '• 상태: 승인 1 · 대기 1 · 반려 1 · 보관 1',
      ].join('\n')
    );
  });

  it('중복 행은 표와 요약에서 제외', () => {
    const blocks = buildOvertimeMyHourBlocks(
      [row('2026-09-03', 'u@team-mint.io', '승인'), row('2026-09-03', 'u@team-mint.io', '중복')],
      'u@team-mint.io',
      month
    );
    assert.strictEqual(blocks[2].text.split('\n').length, 3);
    assert.ok(!blocks[2].text.includes('중복'));
    assert.match(blocks[1].text.text, /• 상태: 승인 1$/);
    assert.strictEqual(
      buildOvertimeMyHourBlocks([row('2026-09-03', 'u@team-mint.io', '중복')], 'u@team-mint.io', month),
      null
    );
  });

  it('8행씩 표를 나누고 표마다 헤더 반복', () => {
    const rows = Array.from({ length: 17 }, (_, i) =>
      row(`2026-09-${String(i + 1).padStart(2, '0')}`, 'u@team-mint.io', '승인')
    );
    const tables = buildOvertimeMyHourBlocks(rows, 'u@team-mint.io', month).slice(2);
    assert.deepStrictEqual(
      tables.map((t) => t.type),
      ['markdown', 'markdown', 'markdown']
    );
    assert.deepStrictEqual(
      tables.map((t) => t.text.split('\n').length - 2),
      [8, 8, 1]
    );
    assert.ok(tables.every((t) => t.text.startsWith('| 날짜 |')));
    assert.ok(tables[2].text.includes('2026-09-17'));
  });

  it('지정한 월만', () => {
    const blocks = buildOvertimeMyHourBlocks(
      [row('2026-08-30', 'u@team-mint.io', '승인'), row('2026-09-28', 'u@team-mint.io', '승인')],
      'u@team-mint.io',
      '2026-08'
    );
    assert.strictEqual(blocks[0].text.text, '초과근무 기록 (2026-08)');
    assert.ok(blocks[2].text.includes('2026-08-30'));
    assert.ok(!blocks[2].text.includes('2026-09-28'));
  });

  it('parseMonth: YYYY-MM, YYYY.MM, M(최근 그 달), 형식 오류 null', () => {
    const at = new Date('2026-09-29T05:00:00Z');
    assert.strictEqual(parseMonth('2025-3', at), '2025-03');
    assert.strictEqual(parseMonth('2025.12', at), '2025-12');
    assert.strictEqual(parseMonth('8', at), '2026-08');
    assert.strictEqual(parseMonth('9', at), '2026-09');
    assert.strictEqual(parseMonth('12', new Date('2027-01-05T05:00:00Z')), '2026-12');
    assert.strictEqual(parseMonth('13', at), null);
    assert.strictEqual(parseMonth('oct', at), null);
  });

  it('기록 없으면 null', () => {
    assert.strictEqual(
      buildOvertimeMyHourBlocks([row('2026-08-01', 'u@team-mint.io', '승인')], 'u@team-mint.io', month),
      null
    );
  });
});

describe('overtime my-hour 관리자 조회', () => {
  const run = async (callerEmail, targetEmail) => {
    const sent = [];
    sheetsClient.readSheetData = async () => [row('2026-09-10', 'other@team-mint.io', '승인')];
    await respondWithOvertimeMyHour({
      userId: 'U1',
      targetEmail,
      month: '2026-09',
      respond: async (m) => sent.push(m),
      client: { users: { info: async () => ({ user: { profile: { email: callerEmail } } }) } },
      logger: { error: () => {} },
    });
    return sent[0];
  };

  it('관리자가 아니면 거부', async () => {
    process.env.ADMIN_EMAILS = 'admin@team-mint.io';
    const res = await run('u@team-mint.io', 'other@team-mint.io');
    assert.strictEqual(res.text, '다른 사용자의 초과근무 기록을 조회할 권한이 없습니다.');
  });

  it('관리자는 다른 사용자 기록 조회', async () => {
    process.env.ADMIN_EMAILS = 'x@team-mint.io, admin@team-mint.io';
    const res = await run('admin@team-mint.io', 'other@team-mint.io');
    assert.ok(res.blocks, 'table blocks expected');
    assert.ok(JSON.stringify(res.blocks).includes('2026-09-10'));
    assert.ok(JSON.stringify(res).includes('other@team-mint.io'));
    assert.ok(!JSON.stringify(res).includes('권한이 없습니다'));
  });
});

describe('/request-overtime my-hour 인자 검사', () => {
  const run = async (text) => {
    const sent = [];
    await timeEntryCommandCallback({
      ack: async () => {},
      body: { text, user_id: 'U1' },
      respond: async (m) => sent.push(m),
      client: {},
      logger: { error: () => {}, info: () => {} },
    });
    return sent[0]?.text ?? '';
  };

  for (const text of [
    'my-hour 10 11',
    'my-hour 10 foo',
    'my-hour 13',
    'my-hour <@U123|name>',
    'my-hour a@x.io b@x.io',
  ]) {
    it(`사용법 안내: ${text}`, async () => {
      assert.ok((await run(text)).startsWith('사용법:'));
    });
  }
});
