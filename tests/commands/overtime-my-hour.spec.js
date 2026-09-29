import assert from 'node:assert';
import { describe, it } from 'node:test';
import { buildOvertimeMyHourBlocks } from '../../listeners/commands/overtime-my-hour.js';

const row = (date, email, status) =>
  [date, email, 'U', 'Craver', 'n', 'c', 'C|1', '오후 6:00:00', '19:30', '재택', 'x', 'ts', '1', '', status];

describe('overtime my-hour', () => {
  const now = new Date('2026-09-29T05:00:00Z');

  it('이번 달 본인 행만 날짜 오름차순 markdown 표로', () => {
    const blocks = buildOvertimeMyHourBlocks([
      row('2026. 9. 3', 'U@team-mint.io', 'APPROVED'),
      row('2026-09-28', 'u@team-mint.io', '대기'),
      row('2026-08-30', 'u@team-mint.io', '승인'),
      row('2026-09-10', 'other@team-mint.io', '승인'),
    ], 'u@team-mint.io', now);
    const lines = blocks[2].text.split('\n');
    assert.strictEqual(blocks[2].type, 'markdown');
    assert.strictEqual(lines.length, 4);
    assert.strictEqual(lines[2], '| 2026-09-03 | Craver | C\\|1 | 18:00 ~ 19:30 | 승인 |');
    assert.strictEqual(lines[3], '| 2026-09-28 | Craver | C\\|1 | 18:00 ~ 19:30 | 대기 |');
  });

  it('기록 없으면 null', () => {
    assert.strictEqual(buildOvertimeMyHourBlocks([row('2026-08-01', 'u@team-mint.io', '승인')], 'u@team-mint.io', now), null);
  });
});
