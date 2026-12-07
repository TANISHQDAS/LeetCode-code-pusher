# Chrome Web Store Publishing Guide

Use this checklist when submitting **LeetCode to GitHub Sync** to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

## 1. Before You Submit
1. Replace `[REPLACE_WITH_YOUR_SUPPORT_EMAIL_BEFORE_PUBLISHING]` in `PRIVACY_POLICY.md` and `SECURITY.md` with your real support email.
2. Host `PRIVACY_POLICY.md` at a public HTTPS URL (e.g., GitHub Pages or your public repository URL) and enter it in the Developer Dashboard Privacy tab.
3. Build the production `.zip` package:
   ```bash
   python scripts/package.py
   ```
   This outputs `dist/leetcode-to-github-v1.0.0.zip` containing only `manifest.json`, `icons/`, and `src/`.

## 2. Store Listing Copy (Ready to Paste)
- **Single Purpose Description**:
  > Automatically syncs accepted LeetCode solutions and problem notes to a user's chosen GitHub repository, holds contest submissions until after the contest ends, and tracks daily solve streaks and progress in a local bar chart.

- **Permission Justifications**:
  - `storage`: Stores the user's GitHub token (`githubAuth`), repository preferences (`settings`), local solve statistics (`solveStats`), upload history (`recentUploads`), and temporarily queued contest submissions (`pendingContestUploads`) locally in `chrome.storage.local`.
  - `alarms`: Schedules background checks so submissions made during a live LeetCode contest are uploaded automatically only after the contest's scheduled end time.
  - `https://leetcode.com/*`: Detects submission completion on LeetCode pages and queries LeetCode's GraphQL and contest schedule APIs for problem metadata, code fallback, and contest end times.
  - `https://api.github.com/*`: Authenticates with GitHub using the user's Personal Access Token, lists/creates repositories on user action, and commits solution files and `README.md` notes to the user's selected repository.

- **Remote Code**:
  - **No, I am not using remote code.** All JavaScript, CSS, HTML, and SVG chart rendering are bundled inside the extension package, and `manifest.json` enforces `script-src 'self'; object-src 'none';`.

- **Privacy Disclosures**:
  - Data collected/processed stays on the user's device except direct user-initiated API requests to `leetcode.com` and `api.github.com`.
  - Does not sell user data, does not use data for advertising, and does not transfer data to unrelated third parties.

## 3. Store Assets Checklist
- **Extension Icon**: `icons/icon128.png` (128×128 PNG, included)
- **Screenshots** (capture before uploading, 1280×800 or 640×400):
  1. **Stats** tab showing Daily Solve status, streak, difficulty bar, and 7D/14D bar chart
  2. **Activity** tab showing Contest Queue + recent synced commits
  3. **Settings** tab showing repository configuration & Privacy/Data Controls
  4. In-page **Synced / Queued** toast notification on `leetcode.com`
