# Contributing

Thank you for contributing to **LeetCode to GitHub Sync**!

## Development Setup

1. Clone the repository and inspect the code under `src/`.
2. Load the folder in Chrome via `chrome://extensions` → **Developer mode** → **Load unpacked**.
3. Run syntax checks and unit tests after every change:
   ```bash
   node --test tests/shared.test.mjs
   ```
4. Build a clean Chrome Web Store package (excludes `tests/`, `scripts/`, and docs):
   ```bash
   python scripts/package.py
   ```

## Security & Privacy Rules for Pull Requests

- Do **not** add remote scripts, `eval()`, `new Function()`, or inline event handlers/styles.
- Do **not** expose `githubAuth` or tokens to content scripts or page contexts.
- Do **not** commit real tokens, `.env` files, `.pem`/`.crx` keys, or `dist/` artifacts.
- Keep permissions in `manifest.json` strictly minimal.
