import { sampleCommandCallback } from "./sample-command.js";
import { timeEntryCommandCallback } from "./time-entry.js";
import { worktimeEntryCommandCallback } from "./worktime-entry.js";
import { worktimeEditCommandCallback } from "./worktime-edit.js";
import { myHourCommandCallback } from "./my-hour.js";

export const register = (app) => {
  app.command("/sample-command", sampleCommandCallback);
  app.command("/request-overtime", timeEntryCommandCallback);
  app.command("/part-time", worktimeEntryCommandCallback);
  app.command("/part-time-edit", worktimeEditCommandCallback);
  app.command("/my-hour", myHourCommandCallback);
};
