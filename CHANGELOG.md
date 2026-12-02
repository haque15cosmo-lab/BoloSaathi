# Changelog

## 2026-12-02 — Speech-language handling update

- Added experimental Hinglish selection with Hindi-English vocabulary context.
- Explicitly requested transcription and added Hindi decoding context.
- Added uncertain/unsupported Auto Detect fallback and a Hindi script warning.
- Preserved the lightweight Tiny model and existing explicit English, Bengali and Urdu decoding settings.
- Accuracy and mixed-script output still require live speech validation.

## 2026-12-01 — Hosted prototype

- Created Render static website and Whisper voice service.
- Configurable frontend API URL with localhost fallback.
- Added hosted CORS origin, health endpoint, audio upload limit and serialized inference.
- Improved voice errors, timeout handling, mobile accessibility, title and favicon.
- Added cloud and local setup instructions, security guidance and backup migration documentation.
- Added project verification configuration and repository organization.

## 2026-11-30 — Round 2 prototype

- React/Vite dashboard, inventory, customer khata, order and payment history.
- FastAPI/Faster-Whisper multilingual voice transcription with manual confirmation.
- Browser-local persistence, JSON backup/restore, Docker Compose setup and business-logic tests.

This changelog records source changes, not proof that every feature has passed live deployment testing.
