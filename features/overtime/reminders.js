import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import { OVERTIME_SPREADSHEET_ID, OVERTIME_TAB, getApprovers, STATUS, _status } from "./config.js";
import { _toRequest, _writeApproval } from "./sheet.js";
import { _sendToApprovers } from "./approval.js";
import { _headline, _card, _summary, _entriesTable } from "./messages.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// L열 Created At "2026.09.29  10:00:00" (베트남 시간, UTC+7) → Date
const _createdAt = (value = "") => {
  const m = value.match(/(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 7, mi, s));
};

// Q열 Reminded At: L열과 같은 형식 (텍스트로 저장되도록 ' 접두)
const _vnTimestamp = (date) => {
  const iso = new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString();
  return `'${iso.slice(0, 10).replace(/-/g, ".")}  ${iso.slice(11, 19)}`;
};

const _markReminded = (rows, now) =>
  Promise.all(
    rows.map((row) =>
      sheetsClient.updateRange(
        OVERTIME_SPREADSHEET_ID,
        `${OVERTIME_TAB}!Q${row}:Q${row}`,
        [[_vnTimestamp(now)]],
      ),
    ),
  );

// 대기 중인 행을 신청 단위로 묶음: R열 신청 ID가 같은 행끼리
// 신청 ID가 없는 예전 행만 _legacyGroups 로 묶고, 시트 순서대로 반환
const _pendingRequests = (data) => {
  const byId = new Map();
  const legacy = [];
  data.forEach((r, i) => {
    const createdAt = _createdAt(r[11]);
    if (_status(r[14]) !== STATUS.PENDING || !createdAt) return;
    const item = { row: i + 2, r, createdAt };
    if (!r[17]) return legacy.push(item);
    if (!byId.has(r[17])) byId.set(r[17], []);
    byId.get(r[17]).push(item);
  });
  return [...byId.values(), ..._legacyGroups(legacy)]
    .map((items) => ({
      rows: items.map((x) => x.row),
      picked: items.map((x) => x.r),
      createdAt: items[0].createdAt,
      reminded: !!items[0].r[16],
    }))
    .sort((a, b) => a.rows[0] - b.rows[0]);
};

// 신청 ID 이전 행: 연속된 행 + 같은 이메일 + 생성 시각 60초 이내를 한 신청으로 묶음
const _legacyGroups = (items) => {
  const groups = [];
  for (const item of items) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (
      last &&
      last.row === item.row - 1 &&
      last.r[1] === item.r[1] &&
      Math.abs(item.createdAt - group[0].createdAt) <= 60 * 1000
    ) {
      group.push(item);
    } else {
      groups.push([item]);
    }
  }
  return groups;
};

const _archivedDm = (channel, text, card, request) => ({
  channel,
  text: `[초과근무] ${text}`,
  blocks: [
    _headline(text),
    _card({ ...card, body: _summary(request) }),
    { type: "divider" },
    _entriesTable(request),
  ],
});

// 보관 안내: 신청자용 1건 + 승인자마다 1건 (신청자가 승인자여도 역할별로 각각 발송)
const _notifyArchived = async (client, requesterId, request) => {
  const messages = [
    _archivedDm(
      requesterId,
      `${request.name}님의 신청이 48시간 내 처리되지 않아 보관되었습니다`,
      { title: `초과근무 신청 · ${request.date}`, subtitle: "처리 기한 초과" },
      request,
    ),
  ];
  for (const email of await getApprovers()) {
    try {
      const { user } = await client.users.lookupByEmail({ email });
      messages.push(
        _archivedDm(
          user.id,
          `${request.name}님의 승인 요청이 48시간 내 처리되지 않아 보관되었습니다`,
          { title: `${request.name} (${request.email})`, subtitle: request.date },
          request,
        ),
      );
    } catch (e) {
      debugLog(`Approver lookup failed: ${email}`, e);
    }
  }
  for (const message of messages) {
    try {
      await client.chat.postMessage(message);
    } catch (e) {
      debugLog(`Archived DM failed: ${message.channel}`, e);
    }
  }
};

// 하루 4회 실행 (vercel.json crons, 08:00/11:30/13:00/18:00 VN)
// 24시간 경과 → 승인자에게 리마인더 1회 (Q열 Reminded At이 있으면 건너뜀), 48시간 경과 → 보관
// ponytail: Hobby 플랜은 크론마다 하루 1회 + 최대 59분 지연, 정확한 시점이 필요하면 Pro 플랜에서 매시간 실행
const runOvertimeReminders = async ({ client, now = new Date() }) => {
  const data = await sheetsClient.readSheetData(
    OVERTIME_SPREADSHEET_ID,
    `${OVERTIME_TAB}!A2:R`,
  );
  const result = { reminded: 0, archived: 0, failed: 0 };

  for (const { rows, picked, createdAt, reminded } of _pendingRequests(
    data || [],
  )) {
    const age = now - createdAt;
    if (age < DAY_MS || (age < 2 * DAY_MS && reminded)) continue;
    try {
      const request = _toRequest(picked);
      const { user } = await client.users.lookupByEmail({
        email: request.email,
      });
      if (age >= 2 * DAY_MS) {
        await _writeApproval(rows, ["", STATUS.ARCHIVED, ""]);
        await _notifyArchived(client, user.id, request);
        result.archived++;
      } else {
        await _sendToApprovers({
          client,
          rows,
          requesterId: user.id,
          request,
          headline: "24시간 동안 처리되지 않은 요청입니다",
        });
        await _markReminded(rows, now);
        result.reminded++;
      }
    } catch (e) {
      result.failed++;
      debugLog("Overtime reminder failed", { rows, error: e.message });
    }
  }
  debugLog("Overtime reminders done", result);
  return result;
};

export { runOvertimeReminders, _vnTimestamp };
