import asyncio
import logging
import os
import tempfile
import unicodedata

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel

app = FastAPI(title="BoloSaathi Voice Server", version="2.1.0")
logger = logging.getLogger(__name__)
MAX_AUDIO_BYTES = 8 * 1024 * 1024
LANGUAGES = {"auto", "en", "hi", "bn", "ur", "hinglish"}
origins = ["http://localhost:5173", "http://127.0.0.1:5173",
           "https://bolosaathi-v2.onrender.com"]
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
    return {"status": "ok", "version": "2.1.0", "languages": sorted(LANGUAGES), "message": "BoloSaathi voice server is running"}


SCRIPT_RANGES = {"hi": (0x0900, 0x097F), "bn": (0x0980, 0x09FF), "ur": (0x0600, 0x06FF)}
PROMPTS = {
    "hi": "हिंदी में बोलचाल और दुकान का ऑर्डर। चावल, आटा, दूध, चीनी, दाल, खाता।",
    "bn": "বাংলা ভাষায় দোকানের কথাবার্তা। চাল, আটা, দুধ, চিনি, ডাল, খাতা।",
    "ur": "اردو میں دکان کے آرڈر۔ چاول، آٹا، دودھ، چینی، دال، کھاتہ۔",
    "hinglish": "हिंदी और English में mixed shop orders. Rice, milk, आटा, चावल, खाता।",
}

def matches_script(text, language):
    if language not in SCRIPT_RANGES or not text:
        return True
    low, high = SCRIPT_RANGES[language]
    letters = [c for c in text if unicodedata.category(c).startswith("L")]
    native = sum(low <= ord(c) <= high for c in letters)
    return bool(letters) and native * 2 >= len(letters)


def recognize(path, language):
    forced = None if language in {"auto", "hinglish"} else language
    segments, info = model.transcribe(
        path, language=forced, task="transcribe",
        initial_prompt=PROMPTS.get(language),
        beam_size=3, vad_filter=True, condition_on_previous_text=False,
        temperature=0.0)
    text = unicodedata.normalize("NFC", " ".join(s.text.strip() for s in segments).strip())
    if text and not matches_script(text, language):
        return {"text": "", "language": language, "warning": "Speech recognition returned the wrong script. Please repeat clearly in the selected language, or choose Hinglish for mixed Hindi and English."}
    return {"text": text, "language": info.language, "requested_language": language}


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
