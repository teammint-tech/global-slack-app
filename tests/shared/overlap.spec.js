import assert from 'node:assert';
import { describe, it } from 'node:test';
import { getOverlapError } from '../../features/shared/overlap.js';
import { toMinutes } from '../../utils/sheetFormat.js';

const base = { timeStart: '07:00', timeEnd: '11:30', createdDate: '2026-11-24' };
const prev = { startTime: '07:00', endTime: '11:30', taskCode: 'Encar_광역사조사_DAILY' };

describe('getOverlapError', () => {
  it('returns null when nothing overlaps', () => {
    const err = getOverlapError({ ...base, bufferedEntries: [{ ...prev, startTime: '11:30', endTime: '12:00' }] });
    assert.strictEqual(err, null);
  });

  it('says "already recorded" when a saved sheet record overlaps', () => {
    const err = getOverlapError({ ...base, savedEntries: [{ startTime: '오전 9:00:00', endTime: '오후 1:00:00', taskCode: 'X' }] });
    assert.match(err, /^이미 2026-11-24에 겹치는 기록이 있습니다/);
    assert.match(err, /09:00~13:00  X/);
  });

  it('points to the earlier entry in the same request (overtime case)', () => {
    const err = getOverlapError({ ...base, bufferedEntries: [prev] });
    assert.match(err, /^이번 신청의 앞 항목과 시간이 겹칩니다/);
    assert.match(err, /07:00~11:30  Encar_광역사조사_DAILY/);
    assert.doesNotMatch(err, /이미/);
  });

  it('prefers the saved-record message when both overlap', () => {
    const err = getOverlapError({ ...base, savedEntries: [prev], bufferedEntries: [prev] });
    assert.match(err, /^이미/);
  });
});

describe('toMinutes', () => {
  it('parses HH:MM and Korean sheet times', () => {
    assert.strictEqual(toMinutes('07:30'), 450);
    assert.strictEqual(toMinutes('오후 12:15:00'), 735);
    assert.strictEqual(toMinutes('오전 12:00:00'), 0);
  });
});
