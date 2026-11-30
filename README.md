# BoloSaathi — Round 2

A voice-assisted shop-management prototype for Indian shopkeepers. React + Vite frontend, FastAPI + Faster-Whisper backend. Existing English, Hindi, Bengali, Urdu and automatic speech-language selection are preserved. Transcripts are reviewed manually before saving orders.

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

The prototype saves records to localStorage in the browser, under a single key. Records survive refreshing and restarting Docker when opened in the same browser profile and URL. They are not synced across browsers or devices. Clearing site data removes records; download regular backups. The initial products and customers are sample data. Previously unsaved in-memory records cannot be recovered from the source ZIP. This is a single-user local prototype, not a production database or authenticated service. Speech transcription accuracy varies by language, accent and audio quality. Orders still require manual review and confirmation.

## Verification

```powershell
node --test tests/shop.test.mjs
```

Four automated business-logic tests cover saving/loading, stock deduction, credit sales, partial and full payment allocation, and rejecting invalid transactions. JSX syntax was checked. The full Docker deployment and microphone flow must be verified on the target computer.

## Environment variables and API keys

None are required for the current prototype. The frontend calls `http://127.0.0.1:8000/transcribe`; both services run locally. Docker Desktop, available ports 5173 and 8000, a modern browser, microphone permission, and initial internet access to download build dependencies and model weights are required. The `whisper-cache` Docker volume retains downloaded weights. No paid speech API is used.

## Architecture

Browser MediaRecorder → FastAPI `/transcribe` → Faster-Whisper tiny (CPU, int8) → editable transcript → manual order confirmation → localStorage. React manages inventory, credit balances, orders and payments.

## Demo workflow

1. Choose English, click Start Speaking, say “Rahul, two kilograms of rice”, and stop recording.
2. Review the transcript; select Rahul Sharma, Rice, quantity 2, leave Payment received unchecked, then confirm.
3. On fresh sample data, rice stock decreases from 50 to 48 kg and Rahul’s balance rises from INR 250 to INR 370.
4. In Khata, collect INR 100 from Rahul. Balance becomes INR 270. Check Payment History and Order History.
5. Refresh the browser to verify persistence; download a JSON backup from Dashboard.

## Prototype boundaries

Voice capture does not automatically parse products or execute transactions. Hindi and Urdu accuracy remains variable. No cloud sync, GST invoicing, payment gateway or production authentication is implemented. Customer records and audio should be treated as sensitive data. Do not publish personal shop data or backup files.
