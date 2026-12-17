import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toHHMM, toIsoDate, toMinutes, vnTimestamp } from '../../utils/sheetFormat.js';

// 시트가 돌려주는 형식들: 셀 서식에 따라 "3:00", "18:00:00", "오전 7:40:00"
describe('toHHMM', () => {
  it('zero-pads plain sheet times and drops seconds', () => {
    assert.strictEqual(toHHMM('3:00'), '03:00');
    assert.strictEqual(toHHMM('07:30'), '07:30');
    assert.strictEqual(toHHMM('18:00:00'), '18:00');
  });

  it("converts Korean AM/PM, including 12 o'clock", () => {
    assert.strictEqual(toHHMM('오전 7:40:00'), '07:40');
    assert.strictEqual(toHHMM('오후 6:05:00'), '18:05');
    assert.strictEqual(toHHMM('오전 12:00:00'), '00:00');
    assert.strictEqual(toHHMM('오후 12:15:00'), '12:15');
  });

  it('returns the fallback for an empty value and unknown text as is', () => {
    assert.strictEqual(toHHMM(''), '');
    assert.strictEqual(toHHMM(undefined, '--:--'), '--:--');
    assert.strictEqual(toHHMM('', '00:00'), '00:00');
    assert.strictEqual(toHHMM('N/A'), 'N/A');
  });
});

describe('toMinutes', () => {
  it('reads every sheet time format', () => {
    assert.strictEqual(toMinutes('07:30'), 450);
    assert.strictEqual(toMinutes('3:00'), 180);
    assert.strictEqual(toMinutes('18:00:00'), 1080);
    assert.strictEqual(toMinutes('오후 12:15:00'), 735);
    assert.strictEqual(toMinutes('오전 12:00:00'), 0);
    assert.strictEqual(toMinutes('오후 6:00:00'), 1080);
  });

  it('is 0 for an empty value', () => {
    assert.strictEqual(toMinutes(''), 0);
    assert.strictEqual(toMinutes(undefined), 0);
  });
});

describe('toIsoDate', () => {
  it('normalizes sheet date displays', () => {
    assert.strictEqual(toIsoDate('2026. 12. 9'), '2026-12-09');
    assert.strictEqual(toIsoDate('2026.09.28'), '2026-09-28');
    assert.strictEqual(toIsoDate('2026-6-1'), '2026-06-01');
    assert.strictEqual(toIsoDate('2026-06-01'), '2026-06-01');
    assert.strictEqual(toIsoDate('2026. 6. 1 10:00:00'), '2026-06-01');
    assert.strictEqual(toIsoDate('2026.6.1'), '2026-06-01');
  });

  it('keeps unknown text and turns empty into ""', () => {
    assert.strictEqual(toIsoDate('Date'), 'Date');
    assert.strictEqual(toIsoDate(''), '');
    assert.strictEqual(toIsoDate(undefined), '');
  });
});

describe('vnTimestamp', () => {
  // 2026-12-31 18:30:05 UTC = 2027-01-01 01:30:05 VN
  const at = new Date(Date.UTC(2026, 11, 31, 18, 30, 5));
  it('formats the sheet timestamp as text with a double space', () => {
    assert.strictEqual(vnTimestamp(at), "'2027.01.01  01:30:05");
  });

  it('matches the old inline formula', () => {
    const old = new Date(at.getTime() + 7 * 60 * 60 * 1000).toISOString();
    assert.strictEqual(vnTimestamp(at), `'${old.slice(0, 10).replace(/-/g, '.')}  ${old.slice(11, 19)}`);
  });
});
