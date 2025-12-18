import { sampleCommandCallback } from './sample-command.js';
import { timeEntryCommandCallback } from './time-entry.js';

export const register = (app) => {
  app.command('/sample-command', sampleCommandCallback);
  app.command('/request-overtime-work', timeEntryCommandCallback);
};
