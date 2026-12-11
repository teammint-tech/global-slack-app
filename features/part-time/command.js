import { respondWithMyHour } from "./my-hour.js";
import { _openEditModal } from "./edit.js";
import { _openDuplicateCheck } from "./duplicate.js";
import { _openEntryModal } from "./entry.js";

// /part-time [edit | duplicate [email|all] | my-hour [email]]: 하위 명령별 처리 함수로 분기
const worktimeEntryCommandCallback = async ({
  ack,
  body,
  respond,
  client,
  logger,
}) => {
  try {
    await ack();

    const arg = body.text?.trim().toLowerCase();

    if (arg === "edit") {
      await _openEditModal({ body, client, logger });
      return;
    }

    if (arg === "duplicate" || arg?.startsWith("duplicate ")) {
      await _openDuplicateCheck({ body, respond, client, logger });
      return;
    }

    if (arg === "my-hour" || arg?.startsWith("my-hour ")) {
      const parts = body.text?.trim().split(/\s+/);
      const targetEmail = parts?.[1] ?? null;

      if (targetEmail) {
        const callerInfo = await client.users.info({ user: body.user_id });
        const callerEmail = callerInfo.user?.profile?.email;
        const adminEmails = (process.env.ADMIN_EMAILS ?? "")
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean);

        if (!adminEmails.includes(callerEmail)) {
          await respond({
            text: "다른 사용자의 근무 기록을 조회할 권한이 없습니다.",
            response_type: "ephemeral",
          });
          return;
        }
      }

      await respondWithMyHour({
        userId: body.user_id,
        targetEmail,
        respond,
        client,
        logger,
      });
      return;
    }

    await _openEntryModal({ body, client, logger });
  } catch (error) {
    logger.error("Error opening project selection modal:", error);
  }
};

export { worktimeEntryCommandCallback };
