# Deployment and verification

## Public demo

- Frontend: https://bolosaathi.onrender.com
- Voice backend: https://bolosaathi-voice.onrender.com/docs
- Health: https://bolosaathi-voice.onrender.com/health

Render configuration: static site on master, Node 24.22.3, npm ci && npm run build, publish dist; VITE_API_BASE_URL=https://bolosaathi-voice.onrender.com. Voice web service on master using Dockerfile.backend at repository root, port 8000, Singapore, free plan.

Automatic deploys are configured. Compare the commit listed on each service's Deploys page with the current GitHub master commit. If automatic deployments do not arrive, check the GitHub connection in Render and use Manual Deploy > Deploy latest commit. Do not create duplicate services.

## Acceptance checklist

- Build and tests pass for the same commit.
- Public frontend loads on HTTPS; backend /health returns status ok.
- Open Voice Assistant; select English; allow microphone; say "Two kilograms of rice"; stop and verify transcript.
- Select customer, product and quantity manually; confirm a credit order; verify stock and khata balances.
- Record a partial payment; refresh; verify history and browser persistence.
- Download a backup and restore it in a separate browser profile (sample data only).
- Check mobile layout and keyboard navigation.
- Check errors for denied microphone permission, unavailable server and invalid audio.

Free hosting can sleep or hit resource limits. Data is isolated per browser origin. For production, add authenticated cloud storage, access controls, rate limiting, monitoring and backups. Do not assume a free database is permanent.
