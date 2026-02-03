const fs = require("fs");
const path = require("path");

const logFile = "/tmp/slack_debug.log";

function debugLog(message, data = null) {
  const timestamp = new Date().toISOString();
  const logEntry = `[${timestamp}] ${message}\n${data ? JSON.stringify(data, null, 2) : ""}\n-------------------\n`;

  try {
    fs.appendFileSync(logFile, logEntry);
  } catch (e) {
    console.error("Failed to write to debug log", e);
  }
}

export default debugLog;
