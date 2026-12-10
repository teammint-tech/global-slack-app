import { randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { _vnTimestamp } from '../actions/overtime-reminders.js';
import {
  OVERTIME_SPREADSHEET_ID,
  OVERTIME_TAB,
  STATUS,
  _status,
  _date,
  _hhmm,
  _sendToApprovers,
  markOvertimePending,
} from '../actions/overtime-approval.js';

// 초과근무 확인 모달 제출: 프로젝트/작업 코드별 행을 한 번에 저장 → 대기 + 신청 ID 기록 → 응답 → 승인 요청 DM 1건
// Slack 3초 제한: processBeforeResponse 라 응답은 핸들러가 끝나야 나감. 승인자 DM은 응답 후 waitUntil 로 발송
// (DM이 끊겨도 행은 대기라 24시간 리마인더 크론이 다시 보냄)
// 중복 방지: 3초를 넘겨 오류를 본 사용자가 다시 제출하던 문제
// 저장 전에 시트 마지막 500행에서 같은 사람·날짜·프로젝트·작업 코드·시간의 행을 찾아 건너뜀 (인스턴스가 달라도 동작)
// 상태(O)가 빈 행은 저장만 되고 대기 기록 전에 끊긴 것: 다시 저장하지 않고 그 행으로 승인 요청을 보냄
// ponytail: 첫 제출이 아직 쓰는 중(1~2초 내)인 재클릭은 막지 못함, 필요 시 Redis SETNX 등 원자적 락으로 교체

const _key = (date, email, project, taskCode, start, end) =>
  [_date(date), String(email).toLowerCase(), project, taskCode || 'N/A', _hhmm(start), _hhmm(end)].join('|');

// A:O 열 = 날짜, 이메일, 이름, 프로젝트, 프로젝트명, 프로젝트 코드, 작업 코드, 시작, 종료, 장소, 사유, 생성, 시간, 승인자, 상태
// 반려/보관된 행은 다시 신청할 수 있으므로 제외 (예전 영어 상태값도 _status 로 맞춤)
const REOPENED = [STATUS.REJECTED, STATUS.ARCHIVED];
// 재제출은 몇 분 안에 일어나므로 마지막 500행만 확인 (탭이 커져도 읽는 양이 일정)
const DUP_WINDOW = 500;
// 키 → { row: 시트 행 번호, status }
const _existingRows = async () => {
  const last = (await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, `${OVERTIME_TAB}!A:A`)).length;
  const found = new Map();
  if (!last) return found;
  const first = Math.max(1, last - DUP_WINDOW + 1);
  const rows = await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, `${OVERTIME_TAB}!A${first}:O${last}`);
  (rows || []).forEach((r, i) => {
    const status = _status(r[14] || '');
    if (!REOPENED.includes(status)) found.set(_key(r[0], r[1], r[3], r[6], r[7], r[8]), { row: first + i, status });
  });
  return found;
};
const overtimeConfirmationSubmissionCallback = async ({ ack, view, body, client, logger }) => {
  const { bufferedEntries = [], userEmail, userName, createdDate } = JSON.parse(view.private_metadata || '{}');
  const userId = body.user.id;

  if (!bufferedEntries.length) {
    await ack();
    return;
  }

  // 이미 저장된 항목 확인 (읽기 실패 시 차단하지 않고 저장 진행)
  let existing = new Map();
  try {
    existing = await _existingRows();
  } catch (err) {
    logger.error('Overtime duplicate check failed', err);
  }
  const already = []; // 대기/승인 중인 행: 아무것도 하지 않음
  const unrequested = []; // 상태가 빈 행: 그 행으로 승인 요청만
  const toSave = [];
  for (const e of bufferedEntries) {
    const hit = existing.get(_key(e.date || createdDate, e.email || userEmail, e.project, e.taskCode, e.startTime, e.endTime));
    if (!hit) toSave.push(e);
    else if (hit.status) already.push(e);
    else unrequested.push({ ...e, row: hit.row });
  }
  if (already.length || unrequested.length) {
    debugLog('Overtime duplicate submit skipped', { userEmail, createdDate, skipped: already.length, unrequested: unrequested.length });
  }

  // 새 항목은 한 번의 요청으로 저장 (전부 저장되거나 전부 실패)
  const saved = [...unrequested];
  let failed = [];
  if (toSave.length) {
    try {
      const result = await sheetsClient.appendTimeRecords(toSave.map((e) => ({ ...e, isOvertime: true })), OVERTIME_SPREADSHEET_ID, OVERTIME_TAB);
      // 추가된 첫 행 번호 (예: "'Overtime_260929'!A331:L333" → 331, 332, 333)
      const first = Number(result.updates.updatedRange.match(/!A(\d+)/)[1]);
      toSave.forEach((e, i) => saved.push({ ...e, row: first + i }));
    } catch (err) {
      failed = toSave;
      logger.error('Overtime upload FAILED', err);
    }
  }

  // 응답 전에 대기 + 신청 ID 기록. 실패하면 DM을 보내지 않고 다시 제출을 안내
  // (상태가 빈 행은 재제출 때 그 행으로 승인 요청: 대기가 없으면 리마인더 크론이 못 보므로 DM만 보내면 안 됨)
  // 상태가 빈 예전 행은 생성 시각(L)을 지금으로 다시 기록: 크론이 예전 저장 시각으로 바로 보관하지 않게
  const rows = saved.map((e) => e.row);
  let pendingFailed = false;
  if (rows.length) {
    const now = _vnTimestamp(new Date());
    const createdAt = unrequested.map((e) => ({ range: `${OVERTIME_TAB}!L${e.row}:L${e.row}`, values: [[now]] }));
    try {
      await markOvertimePending(rows, randomUUID().slice(0, 8), createdAt);
    } catch (err) {
      pendingFailed = true;
      logger.error('Overtime pending status write FAILED', err);
    }
  }

  const lines = (entries) =>
    entries.map((e, i) => `${i + 1}. *${e.project}* / ${e.taskCode}  ${e.startTime} ~ ${e.endTime}\n    사유: ${e.reason}`).join('\n');

  const resultText = pendingFailed
    ? `*⚠️ 저장은 되었지만 승인 요청을 보내지 못했습니다.*\n같은 내용으로 다시 제출해주세요. 중복 저장되지 않습니다.\n\n*날짜:* ${createdDate}\n${lines(saved)}`
    : failed.length === 0
    ? `:확인1: *초과근무 신청이 제출되었습니다. 승인 대기 중입니다.*\n\n*날짜:* ${createdDate}\n${lines([...already, ...saved])}`
    : `*⚠️ 일부 항목 저장에 실패했습니다.*\n*성공:* ${already.length + saved.length}건 / *실패:* ${failed.length}건\n\n*실패 항목:*\n${lines(failed)}\n\n관리자에게 문의해주세요.`;

  await ack({
    response_action: 'update',
    view: {
      type: 'modal',
      callback_id: 'overtime_result_modal',
      title: { type: 'plain_text', text: pendingFailed ? '요청 실패' : failed.length === 0 ? '제출 완료' : '일부 실패' },
      close: { type: 'plain_text', text: '닫기' },
      blocks: [{ type: 'section', text: { type: 'mrkdwn', text: resultText } }],
    },
  });

  if (saved.length === 0 || pendingFailed) return;

  // 승인자 DM은 응답 후 발송 (Vercel에서는 waitUntil 이 함수 종료를 늦춤, 로컬에서는 그냥 실행됨)
  // 반환값 background: 테스트가 발송 완료를 기다릴 때만 사용, Bolt는 무시
  const background = _sendToApprovers({
    client,
    rows,
    requesterId: userId,
    request: { name: userName, email: userEmail, date: createdDate, entries: saved },
  })
    .catch((err) => logger.error('Failed to request overtime approval:', err))
    .then(() => debugLog('Overtime submission complete', { saved: saved.length, failed: failed.length }));
  waitUntil(background);
  return { background };
};

export { overtimeConfirmationSubmissionCallback };
