import assert from 'node:assert';
import { describe, it } from 'node:test';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { groupTaskCodes } from '../../utils/sheets/projects.js';

describe('project list from PJ CODE sheet', () => {
  it('keeps the latest row per project and skips blank rows', async () => {
    sheetsClient._projects = null;
    sheetsClient.readSheetData = async () => [
      ['MTM2503360', 'MTM_크레이버코퍼레이션_SKIN1004_2503', '~25년 12월', 'Craver'],
      ['', '', '', ''],
      ['MTM2601320', 'MTM_크레이버코퍼레이션_SKIN1004_2601 ', '25년 1월~', 'Craver'],
      ['MTX2501440', 'MTX_팀민트_글로벌팀_2501', '', 'GlobalTeam'],
    ];
    const projects = await sheetsClient.getProjects();
    assert.deepStrictEqual(Object.keys(projects), ['Craver', 'GlobalTeam']);
    assert.deepStrictEqual(projects.Craver, {
      code: 'MTM2601320',
      name: 'Craver',
      displayName: 'MTM_크레이버코퍼레이션_SKIN1004_2601',
    });
  });

  it('assigns task codes by longest project-name prefix and dedupes', () => {
    const grouped = groupTaskCodes(
      ['Craver_RD가공_DR', 'Craver_JP_세팅_META', 'Craver_RD가공_DR', 'Unknown_x', '', undefined],
      ['Craver', 'Craver_JP', 'GlobalTeam'],
    );
    assert.deepStrictEqual(grouped, {
      Craver: ['Craver_RD가공_DR'],
      Craver_JP: ['Craver_JP_세팅_META'],
      GlobalTeam: [],
    });
  });
});
