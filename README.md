# Sonar Issue Workbench

A small local React + Node app for fixing SonarQube issues without constant context switching.

## Why I built this

I had 2,000+ SonarQube issues across maintainability, reliability, security, and other categories. The normal workflow was slow and frustrating:

1. Open the Sonar report
2. Find the issue
3. Switch to the IDE
4. Locate the file and line
5. Fix it
6. Go back to the report
7. Repeat

For 2,000 issues, that meant roughly 4,000 context switches.

This tool makes the loop simple: **fetch the Sonar report, click an issue, jump to the exact file and line, edit, save, and move to the next issue** — all in one screen.

## What it does

- Fetches unresolved issues from SonarQube (`/api/issues/search`) and stores the report locally.
- Shows issues in a table (severity, message, rule, file, line).
- Opens the source file from your local project when you click an issue.
- Jumps to the reported line number.
- Lets you edit and save the file back to disk.
- Keeps config/report locally so you can reload and continue.

## Tech stack

- **Frontend:** React + Vite
- **Backend:** Node.js + Express
- **Storage:** Local JSON files in `data/`

## Requirements

- Node.js 18+ (project declares Node 25+ in `package.json`; adjust `engines` if needed)

## Setup

```bash
npm install
```

## Run (development)

Starts the Vite frontend (5173) and Node API server (3001):

```bash
npm run dev
```

Open http://localhost:5173

## Run (production-style)

```bash
npm run build
npm start
```

Open http://localhost:3001

## Configuration

Create/update config from the UI, or copy the example:

```bash
cp data/config.example.json data/config.json
```

`data/config.json` fields:

```json
{
  "projectPath": "/absolute/path/to/your/local/project",
  "sonarUrl": "https://sonar.example.com",
  "projectKey": "your-sonar-project-key",
  "token": "YOUR_SONAR_TOKEN_OPTIONAL"
}
```

- **projectPath**: Absolute path to the local source code you want to edit.
- **sonarUrl**: SonarQube base URL (the app normalizes dashboard URLs).
- **projectKey**: Sonar project key/component key.
- **token**: Optional Sonar token (sent as Basic auth token).

> `data/config.json` and `data/report.json` are git-ignored because they may contain local paths, tokens, or project-specific data.

## Usage

1. Enter **Project Path**, **Sonar URL**, **Project Key**, and optional **Token**.
2. Click **Save Config**.
3. Click **Fetch / Refresh Report** to pull unresolved issues from Sonar.
4. Click an issue row to open the file at the reported line.
5. Fix the code in the editor.
6. Click **Save File**.
7. Move to the next issue.

## Notes / safety

- File reads/writes are restricted to the configured `projectPath`.
- Sonar fetch paginates through issues (up to 20 pages × 500 issues per page).
- The app stores the last fetched report in `data/report.json` for local reuse.
- This is a local developer tool; review changes with your normal tests/git workflow before committing.

## Suggested repo name

**`sonar-issue-workbench`** (alternatives: `sonar-fixboard`, `sonar-issues-local-viewer`)
