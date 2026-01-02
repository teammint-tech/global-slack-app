# Google Sheets Integration Setup Guide

This guide explains how to set up Google Sheets integration for the Global TeamMint VN Slack app to track overtime work and part-time worktime.

## Prerequisites

1. Google Cloud Project with Sheets API enabled
2. Service Account credentials
3. Access to the target Google Sheet

## Step 1: Create Google Cloud Project & Service Account

### 1.1 Create a Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click "Select a project" → "New Project"
3. Enter project name (e.g., "TeamMint-Slack-Integration")
4. Click "Create"

### 1.2 Enable Google Sheets API

1. In your project, go to "APIs & Services" → "Library"
2. Search for "Google Sheets API"
3. Click on it and press "Enable"

### 1.3 Create Service Account

1. Go to "APIs & Services" → "Credentials"
2. Click "Create Credentials" → "Service Account"
3. Enter service account details:
   - Name: `teammint-slack-bot`
   - Description: `Service account for Slack overtime tracking`
4. Click "Create and Continue"
5. Skip optional steps and click "Done"

### 1.4 Create & Download Service Account Key

1. Click on the newly created service account
2. Go to "Keys" tab
3. Click "Add Key" → "Create new key"
4. Select "JSON" format
5. Click "Create" - this will download a JSON file

The downloaded JSON file will look like this:
```json
{
  "type": "service_account",
  "project_id": "your-project-id",
  "private_key_id": "...",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  "client_email": "teammint-slack-bot@your-project-id.iam.gserviceaccount.com",
  "client_id": "...",
  "auth_uri": "...",
  "token_uri": "...",
  "auth_provider_x509_cert_url": "...",
  "client_x509_cert_url": "..."
}
```

## Step 2: Configure Google Sheets

You will need to create and configure **two separate Google Sheets**:
1. **Overtime Sheet** - for tracking overtime work (`/request-overtime` command)
2. **Worktime Sheet** - for tracking part-time worktime (`/part-time` command)

### 2.1 Share Sheets with Service Account

For **both sheets**, follow these steps:

1. Open your Google Sheet
   - Overtime Sheet: [Your Overtime Sheet URL]
   - Worktime Sheet: [Your Worktime Sheet URL]
2. Click "Share" button
3. Add the service account email (from the JSON file, the `client_email` field)
   - Example: `teammint-slack-bot@your-project-id.iam.gserviceaccount.com`
4. Give it "Editor" permissions
5. Click "Send"

### 2.2 Set Up Sheet Structure

#### Overtime Sheet (Columns A-G)

For the **Overtime Sheet**, create a tab named **"Overtime"** with these columns:

| Column | Header | Description |
|--------|--------|-------------|
| A | Date | Date of work (YYYY-MM-DD) |
| B | Email | User's email address |
| C | Name | User's full name |
| D | Start Time | Start time (HH:MM format) |
| E | End Time | End time (HH:MM format) |
| F | Reason | Reason for overtime |
| G | Timestamp | Automatic timestamp when record was created |

#### Worktime Sheet (Columns A-J)

For the **Worktime Sheet**, create a tab named **"Worktime"** with these columns:

| Column | Header | Description |
|--------|--------|-------------|
| A | Date | Date of work (YYYY-MM-DD) |
| B | Email | User's email address |
| C | Name | User's full name |
| D | Project Code | Project code (e.g., MTM2503360) |
| E | Project Name | Full project name |
| F | Start Time | Start time (HH:MM format) |
| G | End Time | End time (HH:MM format) |
| H | Working Format | Working place (재택 근무 / 사무실 근무) |
| I | Reason | Work description / tasks performed |
| J | Timestamp | Automatic timestamp when record was created |

**Note**: You can manually add these headers to row 1 of each tab, or the app can set them up automatically (see Step 5.3).

## Step 3: Configure Environment Variables

### 3.1 Update .env File

Copy values from your service account JSON file to `.env`:

```bash
# Google Sheets Configuration
GOOGLE_SPREADSHEET_ID_OVERTIME=your_overtime_spreadsheet_id
GOOGLE_SPREADSHEET_ID_WORKTIME=your_worktime_spreadsheet_id
GOOGLE_SERVICE_ACCOUNT_EMAIL=teammint-slack-bot@your-project-id.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYour private key here...\n-----END PRIVATE KEY-----\n"
```

**Important Notes:**
- The `GOOGLE_PRIVATE_KEY` must include the quotes and newlines (`\n`)
- Keep the entire private key on one line with `\n` for line breaks
- The spreadsheet IDs are the long strings in the Google Sheets URLs
  - Example URL: `https://docs.google.com/spreadsheets/d/18dzqO31_ozzh0-AEuTx_ffcqnTWtC3nQxTgP5-YQhus/edit`
  - Spreadsheet ID: `18dzqO31_ozzh0-AEuTx_ffcqnTWtC3nQxTgP5-YQhus`

### 3.2 Example .env File

```bash
SLACK_CLIENT_ID=your_slack_client_id
SLACK_CLIENT_SECRET=your_slack_client_secret
SLACK_SIGNING_SECRET=your_slack_signing_secret
SLACK_APP_TOKEN=xapp-1-...
SLACK_BOT_TOKEN=xoxb-...

# Google Sheets Configuration
GOOGLE_SPREADSHEET_ID_OVERTIME=your_overtime_spreadsheet_id
GOOGLE_SPREADSHEET_ID_WORKTIME=your_worktime_spreadsheet_id
GOOGLE_SERVICE_ACCOUNT_EMAIL=teammint-slack-bot@your-project-id.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC...\n-----END PRIVATE KEY-----\n"
```

## Step 4: Update Slack App Permissions

1. Go to [Slack API Apps](https://api.slack.com/apps)
2. Select your app
3. Go to "OAuth & Permissions"
4. Under "Scopes" → "Bot Token Scopes", ensure you have:
   - `channels:history`
   - `chat:write`
   - `commands`
   - `im:write`
   - `users:read` (needed to get user info)
   - `users:read.email` (needed to get user email)
5. If you added new scopes, you need to reinstall the app to your workspace

## Step 5: Testing

### 5.1 Start the App

```bash
npm run dev
```

### 5.2 Test the Slash Commands

#### Test Overtime Tracking

1. In any Slack channel, type: `/request-overtime`
2. Fill out the modal form:
   - Date: Select the overtime date
   - Start Time: Select start time
   - End Time: Select end time
   - Reason: Enter the reason for overtime
3. Click "Submit"
4. Check your **Overtime Google Sheet** (tab: "Overtime") to verify the data was added

#### Test Worktime Tracking

1. In any Slack channel, type: `/part-time`
2. Fill out the modal form:
   - Date: Select the worktime date
   - Start Time: Select start time
   - End Time: Select end time
   - Reason: Enter the reason for worktime
3. Click "Submit"
4. Check your **Worktime Google Sheet** (tab: "Worktime") to verify the data was added

### 5.3 Set Up Headers (Optional)

If you want to automatically set up the headers, you can run this in your Node.js console or create a setup script:

```javascript
import sheetsClient from './utils/googleSheetsClient.js';

// Setup headers for Overtime sheet
const overtimeSpreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_OVERTIME;
await sheetsClient.setupHeaders(overtimeSpreadsheetId, 'Overtime');

// Setup headers for Worktime sheet
const worktimeSpreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
await sheetsClient.setupHeaders(worktimeSpreadsheetId, 'Worktime');
```

## Troubleshooting

### Error: "Unable to parse range"
- Check that the `GOOGLE_SPREADSHEET_ID_OVERTIME` and `GOOGLE_SPREADSHEET_ID_WORKTIME` are correct
- Verify the tab names are "Overtime" and "Worktime" respectively

### Error: "The caller does not have permission"
- Make sure you shared the Google Sheet with the service account email
- Verify the service account has Editor permissions

### Error: "Invalid private key"
- Check that the private key in `.env` includes proper newlines (`\n`)
- Ensure the private key is wrapped in quotes
- Verify there are no extra spaces or characters

### No data appearing in Sheet
- Check the app logs for errors
- Verify Google Sheets API is enabled in your Google Cloud project
- Confirm the service account credentials are correct

## Architecture

### Files Modified/Created

1. **`utils/googleSheetsClient.js`** - Google Sheets API client with methods:
   - `initialize()` - Set up authentication
   - `appendTimeRecord(data, spreadsheetId, tabName)` - Append time record to specified sheet
   - `setupHeaders(spreadsheetId, tabName)` - Set up column headers

2. **`listeners/commands/time-entry.js`** - `/request-overtime` command handler
3. **`listeners/commands/worktime-entry.js`** - `/part-time` command handler

4. **`listeners/views/time-entry-submission.js`** - Overtime submission handler:
   - Get user email and name from Slack
   - Call Google Sheets client to save to Overtime sheet
   - Show success/error feedback

5. **`listeners/views/worktime-entry-submission.js`** - Worktime submission handler:
   - Get user email and name from Slack
   - Call Google Sheets client to save to Worktime sheet
   - Show success/error feedback

6. **`.env.sample`** - Added Google credentials placeholders

7. **`manifest.json`** - Added required Slack permissions

### Data Flow

#### Overtime Flow
1. User runs `/request-overtime` command in Slack
2. Modal opens with form fields (date, start time, end time, reason)
3. User fills form and submits
4. App retrieves user's email and name from Slack API
5. App writes data to **Overtime Google Sheet** (tab: "Overtime") via service account
6. User receives confirmation message

#### Worktime Flow
1. User runs `/part-time` command in Slack
2. Modal opens with form fields (date, start time, end time, reason)
3. User fills form and submits
4. App retrieves user's email and name from Slack API
5. App writes data to **Worktime Google Sheet** (tab: "Worktime") via service account
6. User receives confirmation message

## Security Best Practices

1. **Never commit `.env` file** - It's already in `.gitignore`
2. **Never commit the service account JSON file**
3. **Use environment variables** for all sensitive data
4. **Limit service account permissions** - Only give Editor access to specific sheets
5. **Rotate credentials periodically** - Update service account keys regularly
6. **Monitor API usage** - Check Google Cloud Console for unusual activity

## Additional Resources

- [Google Sheets API Documentation](https://developers.google.com/sheets/api)
- [Google Cloud Service Accounts](https://cloud.google.com/iam/docs/service-accounts)
- [Slack Bolt for JavaScript](https://slack.dev/bolt-js/)
