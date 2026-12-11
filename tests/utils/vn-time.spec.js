import { describe, it } from 'node:test';
import assert from 'node:assert';
import { vnIso, vnToday, vnMonth, vnTimestamp } from '../../utils/vnTime.js';

// 2026-12-31 18:30:05 UTC = 2027-01-01 01:30:05 VN (날짜/월/연도가 모두 넘어가는 시각)
const at = new Date(Date.UTC(2026, 11, 31, 18, 30, 5));

describe('vnTime', () => {
  it('shifts to UTC+7 wall-clock time', () => {
    assert.strictEqual(vnIso(at), '2027-01-01T01:30:05.000Z');
  });

  it('gives the VN calendar day and month', () => {
    assert.strictEqual(vnToday(at), '2027-01-01');
    assert.strictEqual(vnMonth(at), '2027-01');
  });

  it('formats the sheet timestamp as text with a double space', () => {
    assert.strictEqual(vnTimestamp(at), "'2027.01.01  01:30:05");
  });

  it('matches the old inline formula', () => {
    const old = new Date(at.getTime() + 7 * 60 * 60 * 1000).toISOString();
    assert.strictEqual(vnTimestamp(at), `'${old.slice(0, 10).replace(/-/g, '.')}  ${old.slice(11, 19)}`);
  });
});
