import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { vnIso, vnMonth, vnToday } from '../../utils/vnTime.js';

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
});
