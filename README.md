# Shelf-git — GitHub Repository Organizer

A Manifest V3 Chrome Extension that turns `github.com/<username>?tab=repositories` into an organized command center for developers with 100+ repositories.

## Features

- **Custom Colored Tags & Multi-Color Row Stripes**: Create custom tags with color swatches, filter by tag tabs, assign multiple tags per repo, and view matching tinted pills + segmented row stripes.
- **README Summaries**: Automatically shows the first meaningful line of a repo's README when the GitHub description is empty.
- **Fairer Signal Score & Work Intensity Graph**: Highlights original builds, live deployments, and active commit days (`activeCommitDays`) with a GitHub-green work mosaic.
- **Archived Tab & Pagination**: Browse paginated repositories (`15 / 30 / 50 / All`) and manage archived repos in a dedicated **Archived** tab with one-click archive/unarchive.
- **Portfolio Export**: Generate a Profile `README.md` table or Resume Bullets from your tagged repositories.
- **Repo Health Checklist**: Spot missing descriptions, READMEs, topics, or live deployment URLs on tagged & high-signal projects.
- **Scheduled Deploy Monitor**: Checks deployed URLs every 6 hours via `chrome.alarms` and flags links that went down since the previous check.
- **Cleanup Assistant & Backup/Restore**: Safely review old untouched forks/tiny tests, export/import JSON backups, and restore pre-reset snapshots.

## Load Unpacked in Chrome

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder (`C:\Users\adity\.gemini\antigravity\scratch\RepoLens`).
4. Visit `https://github.com/<your-username>?tab=repositories`.
