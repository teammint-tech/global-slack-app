import pkg from '@slack/bolt';

import { registerListeners } from '../../listeners/index.js';

const { App, ExpressReceiver } = pkg;

// Initialize ExpressReceiver
const receiver = new ExpressReceiver({
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  processBeforeResponse: true,
});

// Create Bolt app
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  receiver,
});

// Register all listeners
registerListeners(app);

// Get the Express app
const expressApp = receiver.app;

// Vercel serverless handler that wraps the Express app
export default function handler(req, res) {
  // Set the request path to /slack/events for the Express app
  req.url = '/slack/events';

  // Call the Express app
  return expressApp(req, res);
}
