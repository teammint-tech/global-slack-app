import pkg from '@slack/bolt';
const { App, ExpressReceiver } = pkg;
import { registerListeners } from '../../listeners/index.js';

// Create ExpressReceiver for serverless with custom endpoint
const receiver = new ExpressReceiver({
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  processBeforeResponse: true,
  endpoints: '/',
});

// Create Bolt app with the receiver
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  receiver,
});

// Register all listeners
registerListeners(app);

// Export the Express app directly
// Vercel will handle the HTTP routing
export default receiver.app;
