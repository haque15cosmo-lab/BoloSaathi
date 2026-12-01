# BoloSaathi — Your Smart Shop Partner

A voice-assisted shop-management prototype for Indian shopkeepers. React + Vite frontend, FastAPI + Faster-Whisper backend. Existing English, Hindi, Bengali, Urdu and automatic speech-language selection are preserved. Transcripts are reviewed manually before saving orders.

## Live hosted demo

- Website: https://bolosaathi.onrender.com
- Voice API: https://bolosaathi-voice.onrender.com/docs
- Health endpoint: https://bolosaathi-voice.onrender.com/health

Render hosts the React static site and Python voice service separately. HTTPS enables microphone access in supported browsers. The free voice service may sleep, take time to wake, or encounter memory limits. This is a demonstration, not an uptime-guaranteed production service. No laptop or local Docker installation is necessary to use the hosted version.

## Run locally without Docker

With Node.js (24 recommended) and Python 3.12 installed, open two terminals in the repository root.

Frontend:

```powershell
npm ci
npm run dev
```

Backend:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r voice_server.py/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app:app --app-dir voice_server.py --host 127.0.0.1 --port 8000
```

Open http://localhost:5173 and keep both terminals running.

## Run using Docker Desktop

From the project folder:

```powershell
docker compose up --build -d
```

Open http://localhost:5173. Voice API documentation: http://127.0.0.1:8000/docs. The first backend launch may need to download the Whisper model. Allow microphone access in the browser.

## Features

- Dashboard with today's sales, inventory counts, low stock and customer credit.
- Add, edit, restock and remove products (with confirmation).
- Voice transcription and manually confirmed paid/credit orders; stock and customer credit update together.
- Add customers; record full or partial credit payments. Opening balances are settled first, then the oldest unpaid orders.
- Saved order history, payment history, and downloadable JSON backup/restore.
- Responsive layout.

## Storage and limitations

The prototype saves records to localStorage in the browser, under a single key. Records survive refreshing and restarting Docker when opened in the same browser profile and URL. They are not synced across browsers or devices. Clearing site data removes records; download regular backups. The initial products and customers are sample data. Previously unsaved in-memory records cannot be recovered from the source ZIP. The hosted demo is also a single-browser prototype, not a production database or authenticated service. To migrate existing records from localhost to the hosted website, download a backup from the old address and restore it on the new address. Speech transcription accuracy varies by language, accent and audio quality. Orders still require manual review and confirmation.

## Verification

```powershell
node --test tests/shop.test.mjs
```

Four automated business-logic tests cover saving/loading, stock deduction, credit sales, partial and full payment allocation, and rejecting invalid transactions. JSX syntax was checked. The full Docker deployment and microphone flow must be verified on the target computer or hosted website. The live health endpoint verifies server readiness, not transcription accuracy.

## Environment variables and API keys

- `VITE_API_BASE_URL`: frontend build-time backend URL; hosted value is `https://bolosaathi-voice.onrender.com`. If omitted, defaults to `http://127.0.0.1:8000`.
- `CORS_ORIGINS`: optional comma-separated additional allowed frontend origins on the backend.
- No paid speech API or API key is required. Local Docker retains model weights in the `whisper-cache` volume.
- Render static site: branch `master`, build `npm ci && npm run build`, publish `dist`, Node 24.22.3.
- Render voice service: branch `master`, Dockerfile.backend, port 8000, free plan, Singapore.
- Audio is uploaded to the backend, processed in a temporary file and deleted after processing. Requests are limited to 8 MB of audio; only one transcription runs at a time. CORS is not authentication. Do not submit confidential audio or use this public demo for sensitive shop data.

## Architecture

Browser MediaRecorder → FastAPI `/transcribe` → Faster-Whisper tiny (CPU, int8) → editable transcript → manual order confirmation → localStorage. React manages inventory, credit balances, orders and payments.

## Demo workflow

1. Choose English, click Start Speaking, say “Rahul, two kilograms of rice”, and stop recording.
2. Review the transcript; select Rahul Sharma, Rice, quantity 2, leave Payment received unchecked, then confirm.
3. On fresh sample data, rice stock decreases from 50 to 48 kg and Rahul’s balance rises from INR 250 to INR 370.
4. In Khata, collect INR 100 from Rahul. Balance becomes INR 270. Check Payment History and Order History.
5. Refresh the browser to verify persistence; download a JSON backup from Dashboard.

## Prototype boundaries

Voice capture does not automatically parse products or execute transactions. Hindi, Bengali and Urdu accuracy remains variable. No cloud sync, GST invoicing, payment gateway or production authentication is implemented. Customer records and audio should be treated as sensitive data. Do not publish personal shop data or backup files.
