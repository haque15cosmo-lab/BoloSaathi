import asyncio
import logging
import os
import tempfile

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel

app = FastAPI(title="BoloSaathi Voice Server", version="1.0.0")
logger = logging.getLogger(__name__)
MAX_AUDIO_BYTES = 8 * 1024 * 1024
LANGUAGES = {"auto", "en", "hi", "bn", "ur", "hinglish"}
origins = ["http://localhost:5173", "http://127.0.0.1:5173",
           "https://bolosaathi.onrender.com"]
origins.extend(x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip())
app.add_middleware(CORSMiddleware, allow_origins=origins,
                   allow_credentials=False, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"])

print("Loading BoloSaathi speech recognition model...")
model = WhisperModel(os.getenv("WHISPER_MODEL", "tiny"), device="cpu", compute_type="int8",
                     cpu_threads=2, num_workers=1)
print("BoloSaathi voice server is ready!")
inference_lock = asyncio.Lock()


@app.head("/")
@app.get("/")
@app.get("/health")
def home():
    return {"status": "ok", "message": "BoloSaathi voice server is running"}


def recognize(path, language):
    segments, info = model.transcribe(
        path, language=None if language in {"auto", "hinglish"} else language,
        initial_prompt="Hindi and English mixed shop orders, rice, milk, sugar, atta, chawal, khata." if language == "hinglish" else None,
        beam_size=3, vad_filter=True)
    return {"text": " ".join(s.text.strip() for s in segments).strip(),
            "language": info.language}


@app.post("/transcribe")
async def transcribe(audio: UploadFile = File(...), language: str = Form("auto")):
    temp_path = None
    try:
        if language not in LANGUAGES:
            raise HTTPException(400, "Unsupported speech language.")
        if audio.size is not None and audio.size > MAX_AUDIO_BYTES:
            raise HTTPException(413, "Audio exceeds the 8 MB limit.")
        if inference_lock.locked():
            raise HTTPException(503, "Voice server is busy. Please try again shortly.")
        async with inference_lock:
            data = await audio.read(MAX_AUDIO_BYTES + 1)
            if not data:
                raise HTTPException(400, "No audio received.")
            if len(data) > MAX_AUDIO_BYTES:
                raise HTTPException(413, "Audio exceeds the 8 MB limit.")
            with tempfile.NamedTemporaryFile(delete=False, suffix=".audio") as temp:
                temp_path = temp.name
                temp.write(data)
            return await run_in_threadpool(recognize, temp_path, language)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Speech transcription failed (%s)", type(exc).__name__)
        raise HTTPException(422, "Could not transcribe audio. Please record again.")
    finally:
        await audio.close()
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
