# BoloSaathi — Your Smart Shop Partner

**Your Shop. Your Voice. Your Saathi.**

![Project status](https://img.shields.io/badge/status-hosted%20prototype-167d62)
![Python](https://img.shields.io/badge/Python-3.12-3776AB)
![Node.js](https://img.shields.io/badge/Node.js-24-339933)
![React](https://img.shields.io/badge/frontend-React-61DAFB)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688)
[![CI](https://github.com/haque15cosmo-lab/BoloSaathi/actions/workflows/ci.yml/badge.svg)](https://github.com/haque15cosmo-lab/BoloSaathi/actions/workflows/ci.yml)

**[Live application](https://bolosaathi.onrender.com) · [API documentation](https://bolosaathi-voice.onrender.com/docs) · [Deployment guide](docs/DEPLOYMENT.md)**

Originally developed as a Wispr × Scaler Round 2 hackathon prototype.

## About BoloSaathi

BoloSaathi is an independently developed, AI-assisted multilingual retail management prototype for Indian shopkeepers. It brings voice transcription, inventory, customer credit (khata), orders and payment tracking together in one browser-based application.

**Developer:** [Aariz H.](https://github.com/haque15cosmo-lab) · [LinkedIn](https://www.linkedin.com/in/aariz-h-b294523a8/)

## Project demonstrations

- [Part 1 — raw project recording](https://youtube.com/shorts/2uEfHJtsn1Q)
- [Part 2 — raw project recording](https://youtu.be/EcFzf-A9dBI)

These are unedited technical demonstrations rather than professionally produced promotional material.

## Public access and permissions

Visitors may use the demo and view the public source code. Shop changes are stored in the current browser, not written back to GitHub or shared across visitors. Public GitHub visibility does not grant repository write access. Forks and proposed changes do not alter the original project unless an authorized maintainer accepts them. The public voice endpoint is not authenticated and is intended for non-sensitive sample audio only. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).


## Speech language options

English, Hindi, Bengali, Urdu, Hinglish (experimental) and Automatic Detection. The backend explicitly requests transcription, not translation. Hindi and Hinglish use short vocabulary context; Hinglish maps to Hindi decoding because Whisper has no separate Hinglish code. Output may contain mixed scripts and is not guaranteed to be Romanised. Automatic Detection accepts the four supported Whisper language codes and requests manual selection when model confidence is below 0.55 or the detected language is unsupported. This is a heuristic, not a calibrated accuracy guarantee; mixed speech can still be misidentified. Review every transcript before confirming an order.

## Problem and solution

Small shopkeepers often juggle paper stock lists, informal customer-credit ledgers and manual order entry. BoloSaathi brings these tasks into a single browser-based dashboard with multilingual speech transcription and explicit human confirmation of transactions.

A voice-assisted shop-management prototype for Indian shopkeepers. React + Vite frontend, FastAPI + Faster-Whisper backend. English, Hindi, Bengali, Urdu, experimental Hinglish and automatic speech-language selection are available. Transcripts are reviewed manually before saving orders.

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

## Repository structure

```text
BoloSaathi/
├── src/                     React UI and shop business logic
├── public/                  Website assets
├── voice_server.py/         FastAPI and Whisper backend
│   ├── app.py
│   └── requirements.txt
├── tests/                   Shop business-logic tests
├── docs/DEPLOYMENT.md        Hosting and acceptance checklist
├── .github/workflows/ci.yml Automated verification
├── Dockerfile.frontend
├── Dockerfile.backend
├── docker-compose.yml
├── package.json
├── requirements.txt
├── .env.example
├── SECURITY.md
├── CONTRIBUTING.md
└── CHANGELOG.md
```

## Verification

```powershell
npm ci
node --test tests/shop.test.mjs
npm run build # automatically runs shop tests first
python -m py_compile voice_server.py/app.py
docker compose config --quiet
```

Four automated business-logic tests cover saving/loading, stock deduction, credit sales, partial and full payment allocation, and rejecting invalid transactions. GitHub Actions is configured to run build, business tests, Python syntax and Compose validation; consult the Actions tab for actual results. The full Docker deployment and microphone flow must be verified on the target computer or hosted website. The live health endpoint verifies server readiness, not transcription accuracy.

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

## Roadmap

- Verify hosted microphone transcription and mobile usability.
- Improve Hindi, Bengali and Urdu transcription using representative test audio.
- Introduce authenticated, tenant-isolated cloud storage and database backups.
- Add product matching suggestions with explicit confirmation.
- Evaluate production monitoring, abuse protection and reliable hosting capacity.

## Project policies

See [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). No open-source licence has been selected; public visibility does not grant permission to redistribute the project.
