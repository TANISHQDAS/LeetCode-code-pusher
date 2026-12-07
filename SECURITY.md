# Security Policy

## Architecture & Security Controls

**LeetCode to GitHub Sync** follows Manifest V3 least-privilege principles:

- **Strict Content Security Policy (CSP)**: Bundled extension pages enforce `default-src 'self'; script-src 'self'; object-src 'none'; style-src 'self'; img-src 'self'; connect-src https://api.github.com https://leetcode.com;` with zero remote code execution and zero `eval` / `new Function`.
- **Credential Isolation**: Your GitHub Personal Access Token (`githubAuth`) is stored locally in `chrome.storage.local` and is accessed only by the background service worker. Content scripts injected on `leetcode.com` never read or receive the GitHub token.
- **Sender & Origin Validation**:
  - `window.postMessage` events are checked for `event.source === window` and `event.origin === "https://leetcode.com"`.
  - `chrome.runtime.onMessage` validates `sender.id === chrome.runtime.id`, verifies tab origin for content-script messages, and restricts privileged settings/token/deletion actions strictly to extension pages.
- **Input & URL Sanitization**:
  - Repository owners, names, branches, base paths, and LeetCode slugs are validated and sanitized to prevent path traversal (`..` segments are stripped/rejected).
  - External links rendered in the popup and in-page toast are validated against `https://github.com/`.
  - Problem HTML descriptions are stripped of `<script>` and `<style>` blocks before Markdown conversion.
  - All UI rendering uses DOM node APIs and `textContent` (no dynamic `innerHTML`).

## Reporting a Vulnerability

If you discover a security vulnerability, please **do not** open a public issue with exploit details. Instead, contact the repository maintainer privately (replace `[YOUR_SECURITY_CONTACT_EMAIL]` before publishing) with:
- A description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Affected version (`manifest.json` version)

## Contributor & Maintainer Git Push Checklist

Before committing or pushing to GitHub:
1. Verify `git status` and staged diffs (`git diff --cached`).
2. Confirm no `.env`, `.pem`, `.crx`, Personal Access Tokens (`ghp_...`, `github_pat_...`), or user data are present.
3. Run `node --test tests/shared.test.mjs` and syntax checks on all `src/*.js` files.
4. Enable **GitHub Secret Scanning** and **Push Protection** in repository settings.
