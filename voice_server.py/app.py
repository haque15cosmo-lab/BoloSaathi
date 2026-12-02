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
AUTO_LANGUAGES = {"en", "hi", "bn", "ur"}
AUTO_MIN_CONFIDENCE = 0.55
LANGUAGE_PROMPTS = {
    "hi": "दुकान, ग्राहक, चावल, आटा, दूध, चीनी, किलो, रुपये, उधार।",
    "hinglish": "Hindi-English conversation, shop orders, milk, rice, kilo, packet, rupees, payment.",
}
origins = ["http://localhost:5173", "http://127.0.0.1:5173",
           "https://bolosaathi.onrender.com"]
origins.extend(x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip())
app.add_middleware(CORSMiddleware, allow_origins=origins,
                   allow_credentials=False, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"])

print("Loading BoloSaathi speech recognition model...")
model = WhisperModel("tiny", device="cpu", compute_type="int8",
                     cpu_threads=2, num_workers=1)
print("BoloSaathi voice server is ready!")
inference_lock = asyncio.Lock()


@app.head("/")
@app.get("/")
@app.get("/health")
def home():
    return {"status": "ok", "message": "BoloSaathi voice server is running"}


def recognize(path, language):
    # Whisper has no dedicated Hinglish language code. Hindi plus a short
    # code-switching context is an experimental decoding mode, not a translator.
    selected = None if language == "auto" else ("hi" if language == "hinglish" else language)
    options = {
        "language": selected,
        "task": "transcribe",
        "beam_size": 3,
        "vad_filter": True,
    }
    if language in LANGUAGE_PROMPTS:
        options["initial_prompt"] = LANGUAGE_PROMPTS[language]
        options["condition_on_previous_text"] = False
    segments, info = model.transcribe(path, **options)
    confidence = float(info.language_probability) if language == "auto" else None
    # Do not substitute a guessed language or invented words for uncertain audio.
    if language == "auto" and (
        info.language not in AUTO_LANGUAGES or confidence < AUTO_MIN_CONFIDENCE
    ):
        return {
            "text": "",
            "language": info.language,
            "language_probability": confidence,
            "requested_language": language,
            "warning": "Automatic language detection is uncertain. Select English, Hindi, Bengali, Urdu or Hinglish and record again.",
        }
    text = " ".join(s.text.strip() for s in segments).strip()
    result = {
        "text": text,
        "language": info.language,
        "language_probability": confidence,
        "requested_language": language,
    }
    # A Hindi-only recording should normally contain Devanagari. Do not
    # silently replace an English-looking output with fabricated Hindi.
    if text and language in {"hi", "auto"} and info.language == "hi" and not any(
        "\u0900" <= char <= "\u097f" for char in text
    ):
        result["warning"] = (
            "Hindi output contains no Devanagari. Review the text; select Hindi or Hinglish and retry if needed."
        )
    return result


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
