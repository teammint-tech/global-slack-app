import assert from 'node:assert';
import { describe, it } from 'node:test';
import { createWorktimeEntryView } from '../../listeners/views/view-utils.js';

const params = {
  projectTaskCodePairs: [
    { project: 'Encar', taskCode: 'Encar_광역사조사_DAILY' },
    { project: 'Encar', taskCode: 'Encar_RD가공_WR' },
  ],
  createdDate: '2026-11-24',
  workingPlace: 'remote',
  mode: 'overtime',
  projects: { Encar: { name: 'Encar' } },
};

const contextTexts = (view) =>
  view.blocks.filter((b) => b.type === 'context').map((b) => b.elements[0].text);

describe('createWorktimeEntryView', () => {
  it('lists entries already entered in this request', () => {
    const view = createWorktimeEntryView({
      ...params,
      currentPairIndex: 1,
      previousEndTime: '11:30',
      bufferedEntries: [{ startTime: '07:00', endTime: '11:30', taskCode: 'Encar_광역사조사_DAILY' }],
    });
    const text = contextTexts(view).find((t) => t.includes('이번 신청에 입력한 항목'));
    assert.ok(text);
    assert.match(text, /• 07:00~11:30  Encar_광역사조사_DAILY/);
  });

  it('shows no entry list on the first step', () => {
    const view = createWorktimeEntryView({ ...params, currentPairIndex: 0 });
    assert.ok(!contextTexts(view).some((t) => t.includes('이번 신청에 입력한 항목')));
  });
});
