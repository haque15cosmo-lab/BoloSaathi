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

app = FastAPI(title="BoloSaathi Voice Server", version="2.7.0")
logger = logging.getLogger(__name__)
MAX_AUDIO_BYTES = 8 * 1024 * 1024
LANGUAGES = {"auto", "en", "hi", "bn", "ur", "hinglish", "ja", "zh", "ar"}
origins = ["http://localhost:5173", "http://127.0.0.1:5173",
           "https://bolosaathi-v2.onrender.com"]
origins.extend(x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip())
app.add_middleware(CORSMiddleware, allow_origins=origins,
                   allow_credentials=False, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"], expose_headers=["X-BoloSaathi-Voice"])

print("Loading BoloSaathi speech recognition model...")
MODEL_NAME = os.getenv("WHISPER_MODEL", "tiny")
model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8",
                     cpu_threads=2, num_workers=1)
print("BoloSaathi voice server is ready!")
inference_lock = asyncio.Lock()


@app.head("/")
@app.get("/")
@app.get("/health")
def home():
    return {"status": "ok", "version": "2.7.0", "languages": sorted(LANGUAGES), "model": MODEL_NAME, "message": "BoloSaathi voice server is running"}


SCRIPT_RANGES = {"hi": (0x0900, 0x097F), "bn": (0x0980, 0x09FF), "ur": (0x0600, 0x06FF)}
PROMPTS = {
    "hi": "हिंदी में बोलचाल और दुकान का ऑर्डर। चावल, आटा, दूध, चीनी, दाल, खाता।",
    "bn": "বাংলা ভাষায় দোকানের কথাবার্তা। চাল, আটা, দুধ, চিনি, ডাল, খাতা।",
    "ur": "اردو میں دکان کے آرڈر۔ چاول، آٹا، دودھ، چینی، دال، کھاتہ۔",
    "ja": "日本語の買い物。米、小麦粉、牛乳、砂糖、支払い、在庫。",
    "zh": "普通话购物。大米、面粉、牛奶、白糖、付款、库存。",
    "ar": "طلبات البقالة باللغة العربية. أرز، دقيق، حليب، سكر، دفع، مخزون.",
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
    if not text:
        return True
    letters = [c for c in text if unicodedata.category(c).startswith("L")]
    if not letters:
        return True
    def latin(c):
        return "LATIN" in unicodedata.name(c, "")
    def han(c):
        return "CJK UNIFIED IDEOGRAPH" in unicodedata.name(c, "") or "CJK COMPATIBILITY IDEOGRAPH" in unicodedata.name(c, "")
    def kana(c):
        return "HIRAGANA" in unicodedata.name(c, "") or "KATAKANA" in unicodedata.name(c, "")
    def arabic(c):
        return "ARABIC" in unicodedata.name(c, "")
    if language in {"en", "hinglish"}:
        return all(latin(c) for c in letters)
    if language == "ja":
        native = sum(han(c) or kana(c) for c in letters)
        allowed = all(han(c) or kana(c) or latin(c) for c in letters)
    elif language == "zh":
        native = sum(han(c) for c in letters)
        allowed = all(han(c) or latin(c) for c in letters)
    elif language in {"ar", "ur"}:
        native = sum(arabic(c) for c in letters)
        allowed = all(arabic(c) or latin(c) for c in letters)
    elif language in SCRIPT_RANGES:
        low, high = SCRIPT_RANGES[language]
        native = sum(low <= ord(c) <= high for c in letters)
        allowed = all(low <= ord(c) <= high or latin(c) for c in letters)
    else:
        return True
    return allowed and native * 2 >= len(letters)


def recognize(path, language):
    forced = "hi" if language == "hinglish" else (None if language == "auto" else language)
    def decode(prompt, threshold):
        segments, info = model.transcribe(
            path, language=forced, task="transcribe",
            initial_prompt=prompt,
            beam_size=5, vad_filter=True,
            vad_parameters={"threshold": threshold, "min_silence_duration_ms": 500, "speech_pad_ms": 500},
            condition_on_previous_text=False, temperature=0.0)
        parts = list(segments)
        text = unicodedata.normalize("NFC", " ".join(s.text.strip() for s in parts).strip())
        if language == "hinglish":
            text = roman_hinglish(text)
        if language == "ar":
            # Normalize presentation forms, not spelling or meaning.
            text = unicodedata.normalize("NFKC", text)
        effective = info.language if language == "auto" else language
        duration = sum(max(0.01, s.end - s.start) for s in parts)
        score = sum(s.avg_logprob * max(0.01, s.end - s.start) for s in parts) / duration if duration else -99
        return text, info, effective, score
    # Arabic is unprompted by default: grocery vocabulary can bias unrelated speech.
    first = decode(None if language == "ar" else PROMPTS.get(language), 0.5)
    text, info, effective, score = first
    if language in {"ar", "hi", "bn", "ja", "zh", "ur"} and (not text or not matches_script(text, effective) or score < -1.0):
        second = decode(PROMPTS.get(language) if language == "ar" else None, 0.35)
        candidates = [x for x in (first, second) if x[0] and matches_script(x[0], x[2])]
        if candidates:
            text, info, effective, score = max(candidates, key=lambda x: x[3])
    if text and not matches_script(text, effective):
        return {"text": "", "language": language, "warning": "Speech recognition returned the wrong script. Select the exact language and repeat clearly."}
    return {"text": text, "language": info.language, "requested_language": language, "engine": MODEL_NAME,
            "review_required": bool(text and score < -1.0)}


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
