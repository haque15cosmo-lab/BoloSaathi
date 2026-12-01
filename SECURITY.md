# Security and privacy

BoloSaathi is a public demonstration, not a production service. There is no authentication or cloud database. Shop records are stored in browser localStorage; do not enter real customer records, financial information or confidential audio in the public demo.

Audio is sent to the voice API and processed in a temporary file. The application deletes the file after processing; this is not a guarantee about hosting-provider logs or infrastructure retention. The API has an application-level upload limit and serializes inference, but is not protected against all abuse. CORS is not authentication.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting on the repository's Security tab if available. Otherwise contact the repository owner privately to arrange a disclosure. Do not post exploitable details, credentials, personal data or audio in a public issue.

Never commit .env files, secrets or shop backup files. Revoke exposed secrets promptly. Production deployment requires authentication, authorization, rate limiting, monitoring, privacy review and secure database access.
