import pkg from '@slack/bolt';
const { App, ExpressReceiver } = pkg;
import { registerListeners } from '../../listeners/index.js';

// Initialize ExpressReceiver with custom endpoint
const receiver = new ExpressReceiver({
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  processBeforeResponse: true,
  endpoints: '/', // Handle requests at the root of the serverless function
});

// Create Bolt app
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  receiver,
});

// Register all listeners
registerListeners(app);

// Get the Express app from the receiver
const expressApp = receiver.app;

// Export for Vercel - this makes the Express app handle requests at /api/slack/events
export default expressApp;
