import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isWithinOvertimeDeadline } from '../../features/shared/deadline.js';

describe('isWithinOvertimeDeadline', () => {
  // 2026-09-28 10:00 베트남 시간
  const now = new Date('2026-09-28T03:00:00Z');

  it('allows today', () => {
    assert.strictEqual(isWithinOvertimeDeadline('2026-09-28', now), true);
  });

  it('allows exactly 3 days ago', () => {
    assert.strictEqual(isWithinOvertimeDeadline('2026-09-25', now), true);
  });

  it('rejects 4 days ago', () => {
    assert.strictEqual(isWithinOvertimeDeadline('2026-09-24', now), false);
  });

  it('allows future dates', () => {
    assert.strictEqual(isWithinOvertimeDeadline('2026-10-05', now), true);
  });

  it('uses Vietnam date, not UTC date', () => {
    // UTC 09-27 23:30 = 베트남 09-28 06:30 → 09-24는 4일 전
    const lateUtc = new Date('2026-09-27T23:30:00Z');
    assert.strictEqual(isWithinOvertimeDeadline('2026-09-24', lateUtc), false);
    assert.strictEqual(isWithinOvertimeDeadline('2026-09-25', lateUtc), true);
  });

  it('Monday overtime is allowed until end of Thursday (VN)', () => {
    const thursdayLate = new Date('2026-10-01T16:59:00Z'); // 목 23:59 VN
    const fridayEarly = new Date('2026-10-01T17:00:00Z'); // 금 00:00 VN
    assert.strictEqual(isWithinOvertimeDeadline('2026-09-28', thursdayLate), true);
    assert.strictEqual(isWithinOvertimeDeadline('2026-09-28', fridayEarly), false);
  });
});
