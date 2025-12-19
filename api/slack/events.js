import pkg from '@slack/bolt';
const { App } from pkg;
import { registerListeners } from '../../listeners/index.js';
import crypto from 'crypto';

// Create Bolt app without receiver (we'll handle requests manually)
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  processBeforeResponse: true,
});

// Register all listeners
registerListeners(app);

// Verify Slack request signature
function verifySlackRequest(signingSecret, headers, body) {
  const timestamp = headers['x-slack-request-timestamp'];
  const slackSignature = headers['x-slack-signature'];

  // Prevent replay attacks
  const time = Math.floor(new Date().getTime() / 1000);
  if (Math.abs(time - timestamp) > 60 * 5) {
    return false;
  }

  // Verify signature
  const sigBasestring = `v0:${timestamp}:${body}`;
  const mySignature = 'v0=' + crypto
    .createHmac('sha256', signingSecret)
    .update(sigBasestring, 'utf8')
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(mySignature, 'utf8'),
    Buffer.from(slackSignature, 'utf8')
  );
}

// Vercel serverless function handler
export default async function handler(req, res) {
  // Only accept POST requests
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Get raw body as string for signature verification
    const rawBody = JSON.stringify(req.body);

    // Verify Slack signature
    if (!verifySlackRequest(process.env.SLACK_SIGNING_SECRET, req.headers, rawBody)) {
      return res.status(401).json({ error: 'Invalid signature' });
    }

    // Handle URL verification challenge
    if (req.body.type === 'url_verification') {
      return res.status(200).json({ challenge: req.body.challenge });
    }

    // Process event with Bolt
    const slackEvent = {
      body: req.body,
      headers: req.headers,
      ack: async (response) => {
        if (!res.headersSent) {
          if (response) {
            res.status(200).json(response);
          } else {
            res.status(200).send('');
          }
        }
      },
    };

    await app.processEvent(slackEvent);

    // Send response if not already sent
    if (!res.headersSent) {
      res.status(200).send('');
    }
  } catch (error) {
    console.error('Error processing Slack event:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}
