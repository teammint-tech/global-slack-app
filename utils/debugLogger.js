import fs from "fs";

const logFile = "/tmp/slack_debug.log";

function debugLog(message, data = null) {
  const timestamp = new Date().toISOString();

  // Error 객체 직렬화
  let serialized = "";
  if (data instanceof Error) {
    serialized = JSON.stringify(
      {
        message: data.message,
        code: data.code,
        status: data.response?.status,
        statusText: data.response?.statusText,
        data: data.response?.data,
        stack: data.stack?.split("\n").slice(0, 5).join("\n"),
      },
      null,
      2,
    );
  } else if (data != null) {
    serialized = JSON.stringify(data, null, 2);
  }

  const logEntry = `[${timestamp}] ${message}\n${serialized}\n-------------------\n`;

  // 서버 로그에도 출력
  console.log(`[DEBUG] ${message}`, data != null ? data : "");

  try {
    fs.appendFileSync(logFile, logEntry);
  } catch (e) {
    // 파일 쓰기 실패해도 console.log는 이미 출력됨
  }
}

export default debugLog;
