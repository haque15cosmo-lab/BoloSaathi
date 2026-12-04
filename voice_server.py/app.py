import asyncio
import logging
import os
import tempfile
import unicodedata
import subprocess
import shutil

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel, Field
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel

app = FastAPI(title="BoloSaathi Voice Server", version="2.5.0")
logger = logging.getLogger(__name__)
MAX_AUDIO_BYTES = 8 * 1024 * 1024
LANGUAGES = {"auto", "en", "hi", "bn", "ur", "hinglish"}
origins = ["http://localhost:5173", "http://127.0.0.1:5173",
           "https://bolosaathi-v2.onrender.com"]
origins.extend(x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip())
app.add_middleware(CORSMiddleware, allow_origins=origins,
                   allow_credentials=False, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"], expose_headers=["X-BoloSaathi-Voice"])

print("Loading BoloSaathi speech recognition model...")
model = WhisperModel(os.getenv("WHISPER_MODEL", "tiny"), device="cpu", compute_type="int8",
                     cpu_threads=2, num_workers=1)
print("BoloSaathi voice server is ready!")
inference_lock = asyncio.Lock()


@app.head("/")
@app.get("/")
@app.get("/health")
def home():
    return {"status": "ok", "version": "2.5.0", "languages": sorted(LANGUAGES), "message": "BoloSaathi voice server is running"}


SCRIPT_RANGES = {"hi": (0x0900, 0x097F), "bn": (0x0980, 0x09FF), "ur": (0x0600, 0x06FF)}
PROMPTS = {
    "hi": "हिंदी में बोलचाल और दुकान का ऑर्डर। चावल, आटा, दूध, चीनी, दाल, खाता।",
    "bn": "বাংলা ভাষায় দোকানের কথাবার্তা। চাল, আটা, দুধ, চিনি, ডাল, খাতা।",
    "ur": "اردو میں دکان کے آرڈر۔ چاول، آٹا، دودھ، چینی، دال، کھاتہ۔",
    "hinglish": "Rahul ko do kilo rice dena. Mujhe ek packet milk chahiye. Khata mein likh do. Aata, chawal, doodh, cheeni, dal.",
}

# Lightweight Roman-Hindi fallback: preserve English words and spoken meaning.
# Hindi schwa deletion and informal spelling are approximate.
import re

_ROMAN_WORDS = {"राहुल": "Rahul", "को": "ko", "दो": "do", "किलो": "kilo", "चावल": "chawal", "देना": "dena", "मुझे": "mujhe", "एक": "ek", "पैकेट": "packet", "दूध": "doodh", "चाहिए": "chahiye", "चाहिये": "chahiye", "खाता": "khata", "में": "mein", "लिख": "likh", "आटा": "aata", "चीनी": "cheeni", "दाल": "dal", "राइस": "rice", "मिल्क": "milk", "का": "ka", "की": "ki", "के": "ke", "और": "aur", "है": "hai", "हैं": "hain", "रुपये": "rupaye", "रुपए": "rupaye", "पाँच": "paanch", "पांच": "paanch", "तीन": "teen", "चार": "chaar", "दस": "das"}
_CONSONANTS = dict(zip("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह", "k kh g gh ng ch chh j jh ny t th d dh n t th d dh n p ph b bh m y r l w sh sh s h".split()))
_VOWELS = dict(zip("अआइईउऊऋएऐओऔ", "a aa i ee u oo ri e ai o au".split()))
_MARKS = dict(zip("ािीुूृेैोौ", "aa i ee u oo ri e ai o au".split()))
_NUKTA = {"क": "q", "ख": "kh", "ग": "gh", "ज": "z", "ड": "r", "ढ": "rh", "फ": "f"}
def roman_word(word):
    if word in _ROMAN_WORDS:
        return _ROMAN_WORDS[word]
    out = []
    i = 0
    while i < len(word):
        c = word[i]
        if c in _CONSONANTS:
            base = _CONSONANTS[c]
            i += 1
            if i < len(word) and word[i] == "़":
                base = _NUKTA.get(c, base)
                i += 1
            if i < len(word) and word[i] in _MARKS:
                out.append(base + _MARKS[word[i]])
                i += 1
            elif i < len(word) and word[i] == "्":
                out.append(base)
                i += 1
            else:
                out.append(base + ("a" if i < len(word) else ""))
            continue
        if c in _VOWELS:
            out.append(_VOWELS[c])
        elif c in "ंँ":
            out.append("n")
        elif c == "ः":
            out.append("h")
        elif "०" <= c <= "९":
            out.append(str(ord(c) - ord("०")))
        elif c in "।॥":
            out.append(".")
        i += 1
    return "".join(out)

def roman_hinglish(text):
    return re.sub(r"[\u0900-\u097f]+", lambda match: roman_word(match.group()), text)

def matches_script(text, language):
    if language == "hinglish":
        return all(not unicodedata.category(c).startswith("L") or "LATIN" in unicodedata.name(c, "") for c in text)
    if language not in SCRIPT_RANGES or not text:
        return True
    low, high = SCRIPT_RANGES[language]
    letters = [c for c in text if unicodedata.category(c).startswith("L")]
    native = sum(low <= ord(c) <= high for c in letters)
    return bool(letters) and native * 2 >= len(letters)


def recognize(path, language):
    forced = "hi" if language == "hinglish" else (None if language == "auto" else language)
    def decode(use_vad, prompt):
        segments, info = model.transcribe(
            path, language=forced, task="transcribe",
            initial_prompt=prompt,
            beam_size=5, vad_filter=use_vad,
            vad_parameters={"min_silence_duration_ms": 500, "speech_pad_ms": 400},
            condition_on_previous_text=False, temperature=0.0)
        parts = list(segments)
        text = unicodedata.normalize("NFC", " ".join(s.text.strip() for s in parts).strip())
        if language == "hinglish":
            text = roman_hinglish(text)
        effective = info.language if language == "auto" else language
        return text, info, effective
    text, info, effective_language = decode(True, PROMPTS.get(language))
    # Short Hindi/Bengali utterances can be missed by VAD. Retry once
    # without filtering or a vocabulary prompt when nothing valid was captured.
    if language in {"hi", "bn"} and (not text or not matches_script(text, effective_language)):
        text, info, effective_language = decode(False, None)
    if text and not matches_script(text, effective_language):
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


# Generate audio on the server, rather than relying on installed browser voices.
# Accept only a bounded string, never shell arguments. No third-party speech API.
class SpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=300)

speech_lock = asyncio.Lock()

def synthesize(text):
    engine = shutil.which("espeak-ng")
    if not engine:
        raise HTTPException(503, "Server speech engine is unavailable.")
    # Prefer the Indian English voice when present in this engine.
    for voice in ("en-in", "en"):
        try:
            result = subprocess.run(
                [engine, "-v", voice, "-s", "150", "--stdout", "--stdin"],
                input=text.encode("utf-8"), capture_output=True,
                timeout=8, check=True)
            if result.stdout.startswith(b"RIFF") and len(result.stdout) > 44:
                return result.stdout, voice
        except (subprocess.SubprocessError, OSError):
            continue
    raise HTTPException(503, "Server speech synthesis failed.")

@app.post("/speak")
async def speak(request: SpeechRequest):
    text = request.text.strip()
    if not text:
        raise HTTPException(400, "Speech text is empty.")
    if speech_lock.locked():
        raise HTTPException(503, "Speech server is busy.")
    async with speech_lock:
        audio, voice = await run_in_threadpool(synthesize, text)
    return Response(content=audio, media_type="audio/wav", headers={
        "Cache-Control": "no-store", "X-BoloSaathi-Voice": voice
    })
