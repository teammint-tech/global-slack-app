import debugLog from "../../utils/debugLogger.js";
import { openDuplicateCheckModal } from "./duplicate-selection.js";
import { worktimeSpreadsheetId } from "../../utils/sheets/constants.js";

const DUPLICATE_CHECK_ADMIN_EMAILS = [
  "hoan@team-mint.io",
  "sykwon@team-mint.io",
  "ghjoe@team-mint.io",
];

// /part-time duplicate [email|all]: 관리자 전용 중복 기록 조회 모달
const _openDuplicateCheck = async ({ body, respond, client, logger }) => {
  const parts = body.text?.trim().split(/\s+/);
  const targetEmail = parts?.[1] ?? null;

  const userInfo = await client.users.info({ user: body.user_id });
  const callerEmail = userInfo.user?.profile?.email;
  const userName =
    userInfo.user?.profile?.real_name || userInfo.user?.name || "";

  if (!DUPLICATE_CHECK_ADMIN_EMAILS.includes(callerEmail)) {
    await respond({
      text: "중복 기록을 조회할 권한이 없습니다.",
      response_type: "ephemeral",
    });
    return;
  }

  let userEmail = callerEmail;

  if (targetEmail?.toLowerCase() === "all") {
    userEmail = null;
  } else if (targetEmail) {
    userEmail = targetEmail;
  }

  const spreadsheetId = worktimeSpreadsheetId();
  if (!spreadsheetId) {
    logger.error("Missing GOOGLE_SPREADSHEET_ID_WORKTIME");
    return;
  }

  await openDuplicateCheckModal({
    triggerId: body.trigger_id,
    userEmail,
    spreadsheetId,
    client,
  });
  debugLog("worktime-duplicate check requested", {
    callerEmail,
    userEmail,
    userName,
  });
};

export { _openDuplicateCheck };
