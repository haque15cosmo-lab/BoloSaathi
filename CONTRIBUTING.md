# Contributing to BoloSaathi

1. Fork or clone the repository and create a branch from master.
2. Install Node.js 24 and Python 3.12, or use Docker Compose. See README.md.
3. Make focused changes; do not include personal data, backups or credentials.
4. Run npm ci, npm run build, node --test tests/shop.test.mjs, and python -m py_compile voice_server.py/app.py.
5. Verify the affected feature manually where possible. For voice changes, use non-sensitive sample audio.
6. Open a pull request with a clear description, test results and any limitations.

For bugs, include browser/OS, steps to reproduce, expected and actual behaviour. Please do not share customer records or confidential audio. See SECURITY.md for vulnerabilities.

The repository is public for viewing and evaluation. No open-source license has been selected; contact the owner before redistributing or reusing the code.
