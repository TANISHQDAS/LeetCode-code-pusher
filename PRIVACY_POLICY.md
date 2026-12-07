# Privacy Policy — LeetCode to GitHub Sync

**Effective Date:** December 7, 2026  
**Contact:** `[REPLACE_WITH_YOUR_SUPPORT_EMAIL_BEFORE_PUBLISHING]`

LeetCode to GitHub Sync ("the Extension") processes user-provided configuration and LeetCode submission data solely to provide its core features: syncing your LeetCode solutions to your GitHub repository, delaying active contest uploads until after the contest ends, and displaying your local solve statistics.

## 1. Information Processed & Collected

Depending on your configuration, the Extension processes:
- **GitHub Authentication & Repository Settings**: Your GitHub Personal Access Token (stored in `githubAuth`) and target repository, branch, base folder, and sync preferences (stored in `settings`).
- **LeetCode Submission & Problem Data**: Source code you submit on `leetcode.com`, language, runtime/memory metrics, submission status, problem title/ID/difficulty/topics/description, and active contest schedule (`start_time` and `duration`).
- **Local Solve Statistics & History**: Dates solved, unique problem slugs, difficulty counts, and recent upload metadata (`solveStats`, `recentUploads`, `totalUploaded`).
- **Temporary Contest Queue**: Accepted contest submissions held in `pendingContestUploads` until the active contest ends.

## 2. How Information Is Stored

All data above is stored **locally on your device** using `chrome.storage.local` (never `localStorage`).
- The GitHub Personal Access Token is kept in a dedicated storage key (`githubAuth`) accessed only by the Extension's background service worker and extension popup—content scripts running on `leetcode.com` cannot access your token.
- No developer-operated backend server exists; the publisher does not receive, store, or have access to your token, code, or statistics.

## 3. External Transmissions & Third-Party Services

Information leaves your device **only** over HTTPS to the two services required for the Extension to operate:
1. **`https://leetcode.com/*`**: To fetch problem details, submission details (when needed), and contest end times using your existing LeetCode browser session.
2. **`https://api.github.com/*`**: To verify your token, list or create repositories at your request, and commit your solution files and `README.md` notes to your selected GitHub repository.

We do **not** use third-party analytics, crash-reporting SDKs, advertising networks, or tracking pixels. We do **not** sell, rent, or transfer user data to third parties.

## 4. Chrome Web Store Limited Use & Data Handling Commitment

- Data accessed by the Extension is used strictly to provide and improve the single user-facing functionality of syncing LeetCode solutions and displaying local solve statistics.
- Data is never used for personalized advertising, creditworthiness checks, or sold to data brokers.
- This Extension does not request Google account or Google Workspace user data APIs.

## 5. User Consent, Controls & Data Deletion

- **Optional Stats Tracking**: You can disable local solve statistics tracking at any time in **Settings** (`Track daily solve stats & progress chart locally`).
- **Remove Token**: Click **Remove Token** in **Settings** to immediately delete your stored GitHub token.
- **Full Deletion**: Click **Delete All Local Data** in **Settings** (or uninstall the Extension from Chrome) to erase all stored settings, tokens, statistics, upload history, and queued contest submissions.

## 6. Changes & Contact

Updates to this policy will be reflected by updating the Effective Date above. For privacy questions or deletion inquiries, contact `[REPLACE_WITH_YOUR_SUPPORT_EMAIL_BEFORE_PUBLISHING]`.
