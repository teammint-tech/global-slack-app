import pkg from '@slack/bolt';
const { App, AwsLambdaReceiver } = pkg;
import { registerListeners } from '../../listeners/index.js';

// Create AWS Lambda receiver (works with Vercel)
const awsLambdaReceiver = new AwsLambdaReceiver({
  signingSecret: process.env.SLACK_SIGNING_SECRET,
});

// Create Bolt app
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  receiver: awsLambdaReceiver,
  processBeforeResponse: true,
});

// Register all listeners
registerListeners(app);

// Vercel serverless function handler
export default async function handler(req, res) {
  // Convert Vercel request to AWS Lambda event format
  const awsEvent = {
    body: JSON.stringify(req.body),
    headers: req.headers,
    httpMethod: req.method,
    isBase64Encoded: false,
  };

  // AWS Lambda context (minimal for Vercel)
  const awsContext = {
    getRemainingTimeInMillis: () => 60000,
  };

  try {
    // Use the AWS Lambda receiver's handler
    const awsResponse = await awsLambdaReceiver.start()(awsEvent, awsContext);

    // Convert AWS Lambda response to Vercel response
    res.status(awsResponse.statusCode);

    // Set headers
    if (awsResponse.headers) {
      Object.entries(awsResponse.headers).forEach(([key, value]) => {
        res.setHeader(key, value);
      });
    }

    // Send body
    res.send(awsResponse.body);
  } catch (error) {
    console.error('Error processing Slack event:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
