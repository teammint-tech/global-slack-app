import assert from 'node:assert/strict';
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
      ['Craver', 'Craver_JP', 'GlobalTeam']
    );
    assert.deepStrictEqual(grouped, {
      Craver: ['Craver_RD가공_DR'],
      Craver_JP: ['Craver_JP_세팅_META'],
      GlobalTeam: [],
    });
  });
});

describe('task codes from the task-code tab', () => {
  const projects = ['Craver', 'Encar', 'GlobalTeam'];

  it('reads only 업무 코드 rows with Slack Bot 노출 TRUE when the tab has those headers', async () => {
    let range;
    sheetsClient.readSheetData = async (_id, r) => {
      range = r;
      return [
        ['업무 코드', '프로젝트', '업무', 'Slack Bot 노출'],
        ['Craver_RD가공_DR', 'Craver', 'Craver_설명처럼 보이는 셀', 'TRUE'],
        ['Craver_기타_기타업무', 'Craver', '', 'FALSE'],
        ['Encar_RD가공_WR ', 'Encar', '', 'TRUE'],
        ['GlobalTeam_자습', 'GlobalTeam', '', 'FALSE'],
        ['', '', '', 'TRUE'],
        ['Encar_체크박스없음', 'Encar'],
      ];
    };
    const codes = await sheetsClient.getTaskCodes(projects, {
      spreadsheetId: 'x',
      tabName: '업무 List + SlackBotTaskList',
    });
    assert.strictEqual(range, "'업무 List + SlackBotTaskList'!A:Z");
    assert.deepStrictEqual(codes, {
      Craver: ['Craver_RD가공_DR'],
      Encar: ['Encar_RD가공_WR'],
      GlobalTeam: [],
    });
  });

  it('reads every cell when the tab has no 업무 코드 / Slack Bot 노출 headers', async () => {
    sheetsClient.readSheetData = async () => [
      ['Craver_RD가공_DR', 'Encar_PPT작성_MR'],
      ['Craver_PPT가공_CR', ''],
    ];
    const codes = await sheetsClient.getTaskCodes(projects, { spreadsheetId: 'x', tabName: 'Slack Bot Task List' });
    assert.deepStrictEqual(codes, {
      Craver: ['Craver_RD가공_DR', 'Craver_PPT가공_CR'],
      Encar: ['Encar_PPT작성_MR'],
      GlobalTeam: [],
    });
  });
});
