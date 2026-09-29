import pkg from '@slack/bolt';
import { runOvertimeReminders } from '../../listeners/actions/overtime-reminders.js';
const { App } = pkg;

// Slack Web API 클라이언트만 사용 (리시버는 시작하지 않음)
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  tokenVerificationEnabled: false, // 시작 시 auth.test 호출 생략
});

// Vercel Cron 호출 시 Authorization: Bearer ${CRON_SECRET} 헤더가 붙음. CRON_SECRET 미설정이면 전부 거부
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const result = await runOvertimeReminders({ client: app.client });
    return res.status(200).json(result);
  } catch (e) {
    console.error('Overtime reminder cron failed:', e);
    return res.status(500).json({ error: 'Failed' });
  }
}
