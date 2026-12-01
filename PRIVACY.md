# BoloSaathi demo privacy notice

This is a public hackathon prototype, intended for fictional/sample data only.

## Data handling
- Inventory, customer and transaction records are stored in the current browser's localStorage. They are not intentionally sent to the backend or synced to other devices.
- Voice recordings are uploaded to the Render-hosted FastAPI server in Singapore for transcription by Faster-Whisper. Temporary audio files are removed after processing in the normal cleanup path. Crashes or infrastructure behavior may prevent immediate cleanup. The app does not intentionally retain transcripts on the server.
- Hosting and browser providers may process technical information such as IP addresses, requests and device information under their own policies. Provider retention has not been independently audited.
- Downloaded JSON backups contain shop records; keep them private and delete unwanted copies. Clear the website's browser data to remove local records.

## Limitations
There is no user authentication, access-controlled cloud database, or audited retention policy. Do not record private conversations, enter actual customer information, or use the demo for real financial records. HTTPS protects data in transit but does not make a public API private.

For privacy questions, contact the repository owner privately. Do not post personal information in GitHub issues. This notice describes the prototype's current behavior; it is not a certification of legal compliance.
