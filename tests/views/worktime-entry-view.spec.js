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

const threeCodes = {
  ...params,
  projectTaskCodePairs: [
    ...params.projectTaskCodePairs,
    { project: 'Encar', taskCode: 'Encar_QA_WR' },
  ],
};

const sectionText = (view) => view.blocks.find((b) => b.type === 'section').text.text;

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

  it('shows step 1/3, a next button and the codes still to come', () => {
    const view = createWorktimeEntryView({ ...threeCodes, currentPairIndex: 0 });
    assert.match(sectionText(view), /1\/3/);
    assert.strictEqual(view.submit.text, '다음 (1/3)');
    const upcoming = contextTexts(view).find((t) => t.includes('다음에 입력할 작업 코드'));
    assert.ok(upcoming);
    assert.match(upcoming, /• Encar_RD가공_WR/);
    assert.match(upcoming, /• Encar_QA_WR/);
    assert.doesNotMatch(upcoming, /Encar_광역사조사_DAILY/);
  });

  it('shows step 3/3 and a submit button on the last code', () => {
    const view = createWorktimeEntryView({ ...threeCodes, currentPairIndex: 2 });
    assert.match(sectionText(view), /3\/3/);
    assert.strictEqual(view.submit.text, '제출');
    assert.ok(!contextTexts(view).some((t) => t.includes('다음에 입력할 작업 코드')));
  });

  it('shows no step counter for a single code', () => {
    const view = createWorktimeEntryView({
      ...params,
      projectTaskCodePairs: [params.projectTaskCodePairs[0]],
      currentPairIndex: 0,
    });
    assert.doesNotMatch(sectionText(view), /1\/1/);
    assert.strictEqual(view.submit.text, '제출');
    assert.ok(!contextTexts(view).some((t) => t.includes('다음에 입력할 작업 코드')));
  });

  it('shows no entry list on the first step', () => {
    const view = createWorktimeEntryView({ ...params, currentPairIndex: 0 });
    assert.ok(!contextTexts(view).some((t) => t.includes('이번 신청에 입력한 항목')));
  });
});
