# Vercel Deployment Guide

This guide explains how to deploy your Slack app to Vercel using HTTP mode while keeping Socket Mode for local development.

## Architecture Overview

- **Local Development**: Uses Socket Mode (app.js) - Requires persistent WebSocket connection
- **Production (Vercel)**: Uses HTTP Mode (api/slack/events.js) - Serverless functions

## Prerequisites

1. [Vercel account](https://vercel.com/signup)
2. [Vercel CLI](https://vercel.com/docs/cli) installed: `npm i -g vercel`
3. Slack app with proper OAuth scopes (see manifest.json)
4. Google Cloud service account credentials (see GOOGLE_SHEETS_SETUP.md)

## Step 1: Install Vercel CLI

```bash
npm install -g vercel
```

## Step 2: Login to Vercel

```bash
vercel login
```

## Step 3: Configure Environment Variables FIRST

**IMPORTANT**: You must configure environment variables BEFORE deploying, otherwise Slack URL verification will fail.

Go to your Vercel account:

1. Create a new project at https://vercel.com/new
2. Import your Git repository (or skip for now)
3. Navigate to **Settings** → **Environment Variables**
4. Add all required variables (see Step 4 below)

## Step 4: Add Environment Variables on Vercel

Add the following variables in your Vercel project settings:

| Variable Name | Value | Notes |
|--------------|-------|-------|
| `SLACK_BOT_TOKEN` | xoxb-your-bot-token | From Slack App OAuth & Permissions |
| `SLACK_SIGNING_SECRET` | your-signing-secret | From Slack App Basic Information |
| `GOOGLE_SPREADSHEET_ID` | your-spreadsheet-id | Your Google Sheets ID |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | your-service-account@xxx.iam.gserviceaccount.com | Service account email |
| `GOOGLE_PRIVATE_KEY` | -----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY----- | Full private key with \n preserved |

**Important for GOOGLE_PRIVATE_KEY:**
- Include the entire key including BEGIN/END markers
- Keep the `\n` characters (don't replace with actual newlines in Vercel UI)
- Wrap in quotes if needed

## Step 5: Deploy to Vercel

From your project directory:

```bash
vercel --prod
```

Follow the prompts:
- **Set up and deploy?** Yes
- **Which scope?** Select your account/team
- **Link to existing project?** Select the project you created in Step 3
- **Project name?** global-teammint-vn-slack-app (or your preferred name)
- **Directory?** ./ (current directory)
- **Override settings?** No

Vercel will deploy and provide you with a deployment URL like:
```
https://global-teammint-vn-slack-app.vercel.app
```

## Step 6: Update Slack App Settings

After deployment, you need to configure your Slack app to use HTTP mode:

1. Go to [api.slack.com/apps](https://api.slack.com/apps)
2. Select your app
3. Navigate to **Event Subscriptions**

### Enable Event Subscriptions

- **Enable Events**: ON
- **Request URL**: `https://your-vercel-url.vercel.app/slack/events`

  Replace `your-vercel-url` with your actual Vercel deployment URL.

  Slack will send a challenge request to verify the URL. If configured correctly, you'll see a green "Verified" checkmark.

### Subscribe to Bot Events

Make sure these events are subscribed (matching your local setup):
- `app_home_opened`
- `message.channels`
- Any other events your app uses

4. **Save Changes**

### Update Interactive Components (if using)

If your app uses interactive components (modals, buttons, etc.):

1. Navigate to **Interactivity & Shortcuts**
2. **Enable Interactivity**: ON
3. **Request URL**: `https://your-vercel-url.vercel.app/slack/events`
4. **Save Changes**

### Update Slash Commands

For each slash command (e.g., `/request-overtime-work`):

1. Navigate to **Slash Commands**
2. Edit each command
3. **Request URL**: `https://your-vercel-url.vercel.app/slack/events`
4. **Save**

## Step 7: Test Your Deployment

1. Open Slack workspace
2. Try your slash command: `/request-overtime-work`
3. Check Vercel logs for any errors:
   ```bash
   vercel logs
   ```

## Local Development vs Production

### Local Development (Socket Mode)

Use the existing app.js:

```bash
npm run dev
```

This uses:
- Socket Mode (persistent WebSocket)
- SLACK_APP_TOKEN required
- No public URL needed

### Production (HTTP Mode)

Deployed to Vercel:
- HTTP Mode (serverless functions)
- No SLACK_APP_TOKEN needed
- Requires public URL for Request URLs

## Troubleshooting

### Verification Failed on Slack

**Problem**: Slack shows "Your URL didn't respond with the value of the challenge parameter"

This is the most common deployment issue. Follow these steps in order:

**Step 1: Verify Environment Variables**
```bash
# Check if variables are set in Vercel
vercel env ls
```

Ensure these are configured:
- ✅ SLACK_BOT_TOKEN
- ✅ SLACK_SIGNING_SECRET
- ✅ GOOGLE_SPREADSHEET_ID
- ✅ GOOGLE_SERVICE_ACCOUNT_EMAIL
- ✅ GOOGLE_PRIVATE_KEY

**Step 2: Redeploy with Environment Variables**
```bash
vercel --prod
```

**Step 3: Check Deployment Status**
```bash
# View real-time logs
vercel logs --follow
```

**Step 4: Test the Endpoint Manually**
```bash
curl -X POST https://your-app.vercel.app/slack/events \
  -H "Content-Type: application/json" \
  -d '{"type":"url_verification","challenge":"test123"}'
```

Expected response:
```json
{"challenge":"test123"}
```

**Step 5: Verify Signing Secret**
1. Go to https://api.slack.com/apps
2. Select your app → **Basic Information**
3. Copy **Signing Secret** (not Client Secret!)
4. Update in Vercel dashboard
5. Redeploy: `vercel --prod`

**Step 6: Check Function Logs in Vercel**
1. Go to Vercel dashboard → Your project
2. Click **Deployments** → Select latest
3. Click **Functions** → `/api/slack/events`
4. Check for errors

**Common Causes**:
- ❌ SLACK_SIGNING_SECRET not set → Set in Vercel env vars
- ❌ Wrong signing secret (using Client Secret instead) → Copy from Basic Information
- ❌ Environment variables not deployed → Redeploy after adding env vars
- ❌ Function timeout → Check function execution time
- ❌ Express app not exporting correctly → Check api/slack/events.js file

### Environment Variable Issues

**Problem**: App can't access environment variables

**Solutions**:
1. Verify all variables are set in Vercel dashboard
2. For GOOGLE_PRIVATE_KEY, ensure `\n` characters are preserved
3. Redeploy after adding variables: `vercel --prod`

### Google Sheets Integration Not Working

**Problem**: Overtime data not saving to sheets

**Solutions**:
1. Verify GOOGLE_PRIVATE_KEY formatting (keep `\n` as literal text)
2. Check service account has edit access to the sheet
3. Verify GOOGLE_SPREADSHEET_ID is correct
4. Check Vercel function logs for errors

### Function Timeout

**Problem**: Vercel functions timing out

**Solutions**:
- Hobby plan: 10-second limit
- Pro plan: 60-second limit
- Optimize long-running operations
- Consider upgrading Vercel plan if needed

## Deployment Commands Reference

```bash
# Deploy to preview
vercel

# Deploy to production
vercel --prod

# View logs
vercel logs

# View environment variables
vercel env ls

# Add environment variable
vercel env add VARIABLE_NAME

# Remove deployment
vercel rm deployment-url
```

## Monitoring

### View Logs

```bash
# Real-time logs
vercel logs --follow

# Logs for specific deployment
vercel logs your-deployment-url
```

### Vercel Dashboard

Monitor your deployment at:
- https://vercel.com/dashboard
- View function invocations
- Check error rates
- Monitor response times

## Updating Your App

When you make code changes:

```bash
# Stage and commit changes
git add .
git commit -m "feat: your changes"

# Deploy to production
vercel --prod
```

Vercel will automatically redeploy when you push to your connected Git repository (if configured).

## Cost Considerations

**Vercel Hobby Plan (Free)**:
- 100 GB bandwidth/month
- 100 hours serverless function execution/month
- 10-second function timeout
- Usually sufficient for small teams

**Vercel Pro Plan ($20/month)**:
- 1 TB bandwidth/month
- Unlimited serverless function execution
- 60-second function timeout
- Better for production apps

## Security Best Practices

1. **Never commit .env files** - Use Vercel environment variables
2. **Rotate tokens regularly** - Update in Vercel dashboard when changed
3. **Use environment-specific tokens** - Separate dev/prod credentials
4. **Monitor function logs** - Check for suspicious activity
5. **Limit Google Sheets access** - Only grant necessary permissions

## Next Steps

1. ✅ Deploy to Vercel
2. ✅ Configure environment variables
3. ✅ Update Slack app Request URLs
4. ✅ Test all slash commands and interactions
5. ✅ Monitor logs for errors
6. Consider setting up CI/CD with GitHub/GitLab integration
7. Configure custom domain (optional)

## Support

- [Vercel Documentation](https://vercel.com/docs)
- [Slack Bolt Documentation](https://slack.dev/bolt-js)
- [Vercel Community](https://github.com/vercel/vercel/discussions)
