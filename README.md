# Global TeamMint VN Slack App

A Slack application built with **@slack/bolt** (v3.17.1) for tracking part-time worktime and overtime records at Global TeamMint VN. Integrates directly with Google Sheets for persistent record keeping and includes duplicate detection and management tools.

The repository also includes a Next.js landing page deployed to Vercel alongside a serverless Bolt handler endpoint (`/api/slack/events`).

---

## Key Features & Slash Commands

### 1. Worktime Entry (`/part-time`)
* **Multi-Step Modal Flow:** Allows users to log worktime per project and task code across active projects (Craver, LG, Encar, GlobalTeam).
* **Worktime Edit (`/part-time edit`):** Date selection modal for reviewing, updating, or deleting existing worktime entries from Google Sheets. When duplicate entries are detected, the modal displays a preview of rows to be removed and surfaces two quick-action buttons (Refresh, Remove All Duplicates) directly in the date selection step.
* **Duplicate Detection (`/part-time duplicate [email|all]`):**
  * Detects duplicate entries matching date, task code, start time, and end time.
  * Admins (`DUPLICATE_CHECK_ADMIN_EMAILS`) can inspect duplicates for specific users or scan all users globally with pagination constraints.
  * Provides quick-action buttons and modal submission flows to delete duplicate entries while preserving the earliest recorded entry.
* **Inline Duplicate Warning on `/part-time`:** When a user invokes `/part-time`, the command handler checks for existing duplicate entries and injects a warning notice into the response if any are found, prompting the user to run `/part-time edit` before logging new entries.
* **Worktime Hours Summary (`/part-time my-hour [email]`):** Calculates total recorded hours for self or target user (admin only).

### 2. Overtime Request (`/request-overtime`)
* Modal form submission for requesting overtime hours per project with detailed reasons.

---

## Project Structure & Architecture

```text
.
├── api/
│   └── slack/
│       └── events.js         # Vercel serverless HTTP endpoint (Bolt + ExpressReceiver)
├── app.js                    # Local development entry point (Socket Mode)
├── app-oauth.js              # Development entry point for OAuth/HTTP mode
├── app/                      # Next.js App Router landing page
├── listeners/
│   ├── index.js              # Main listener aggregator
│   ├── actions/              # Interactive component action listeners
│   │   ├── worktime-refresh-date-list.js           # refresh_date_list action
│   │   └── worktime-remove-all-duplicate-entries.js # remove_all_duplicate_entries action
│   ├── commands/             # Slash command listeners (/part-time, /request-overtime)
│   │   ├── worktime-entry.js
│   │   ├── time-entry.js
│   │   └── my-hour.js
│   ├── shortcuts/            # Global Slack shortcuts
│   ├── views/                # Modal view submission & UI handlers
│   │   ├── project-selection-worktime.js
│   │   ├── task-code-selection.js
│   │   ├── worktime-entry-submission.js
│   │   ├── worktime-edit-date-selection.js
│   │   ├── worktime-edit-selection.js
│   │   ├── worktime-edit-submission.js
│   │   ├── worktime-duplicate-selection.js
│   │   ├── worktime-duplicate-submission.js
│   │   └── worktime-confirmation-submission.js
│   └── events/               # Slack events (e.g. app_home_opened)
├── utils/
│   ├── googleSheetsClient.js # Singleton Google Sheets API client (row indexing, read/write, deletion)
│   ├── worktimeDuplicates.js # Duplicate detection logic & row index mapping helpers
│   └── debugLogger.js        # File and console debug logging
└── manifest.json             # Slack App manifest configuration
```

---

## Setup & Local Development

### Prerequisites
* Node.js (v18+)
* Google Cloud Service Account credentials with read/write access to Google Sheets.

### Installation

```bash
# Install dependencies
npm install

# Start Slack App locally (Socket Mode)
npm run dev

# Start Next.js landing page locally
npm run next:dev

# Build Next.js app for production
npm run next:build
```

---

## Environment Variables

Copy `.env.sample` (or create `.env`) and configure the required keys:

```env
# Slack Credentials
SLACK_BOT_TOKEN=xoxb-...
SLACK_APP_TOKEN=xapp-...
SLACK_SIGNING_SECRET=...
SLACK_CLIENT_ID=...
SLACK_CLIENT_SECRET=...

# Google Sheets Configuration
GOOGLE_SERVICE_ACCOUNT_EMAIL=...
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_SPREADSHEET_ID_WORKTIME=...
GOOGLE_SPREADSHEET_ID_OVERTIME=...
GOOGLE_WORKTIME_SPREADSHEET_ID=...
GOOGLE_WORKTIME_TAB_NAME=Worktime

# Permissions & Notifications
ADMIN_EMAILS=user1@team-mint.io,user2@team-mint.io
TIME_ENTRY_NOTIFICATION_RECIPIENTS=U12345678,C12345678
```

---

## License

Internal application for Global TeamMint VN.
