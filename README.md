# LeetCode to GitHub Sync

A Manifest V3 Chrome extension built for public Chrome Web Store distribution that automatically commits your accepted LeetCode solutions to GitHub, holds active contest submissions until after the contest ends, and tracks daily solves and progress with a built-in bar chart.

## Features

- **Automatic GitHub Sync**: Captures submissions on `leetcode.com` (`fetch` and `XMLHttpRequest` hooks + GraphQL fallback) and commits solution code plus an optional `README.md`.
- **Contest-Safe Delayed Uploads**: Submissions made during an active contest (`/contest/<slug>/problems/...`) are queued locally and uploaded via `chrome.alarms` only **after** the contest ends.
- **Stats, Daily Solve Indicator & Bar Chart**:
  - **Solved Today ✓ / Not Solved Today** indicator with **Day Streak** and **Best Streak**.
  - **Problems Solved**, **Accepted Runs**, and **Easy / Medium / Hard** breakdown.
  - **7D / 14D SVG Bar Chart** of questions solved per day.
- **Privacy & Security First**:
  - Token isolated in `chrome.storage.local` (`githubAuth`)—never exposed to content scripts or `localStorage`.
  - Restrictive Manifest V3 CSP (`script-src 'self'; object-src 'none'`), validated message senders, path traversal protection, and built-in **Remove Token** / **Delete All Local Data** controls.

## Local Development & Verification

1. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select this directory.
2. Run unit tests:
   ```bash
   node --test tests/shared.test.mjs
   ```
3. Build Chrome Web Store zip (`dist/leetcode-to-github-v1.0.0.zip`):
   ```bash
   python scripts/package.py
   ```

See [PRIVACY_POLICY.md](PRIVACY_POLICY.md), [SECURITY.md](SECURITY.md), and [CHROME_WEB_STORE.md](CHROME_WEB_STORE.md) for privacy, security, and publishing details.
