from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel
import tempfile
import os

app = FastAPI(title="BoloSaathi Voice Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://bolosaathi.onrender.com",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

print("Loading BoloSaathi speech recognition model...")
model = WhisperModel(
    "tiny",
    device="cpu",
    compute_type="int8",
)
print("BoloSaathi voice server is ready!")


@app.get("/")
def home():
    return {
        "message": "BoloSaathi voice server is running"
    }



@app.post("/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    language: str = Form("auto")
):
    temp_path = None

    try:
        suffix = os.path.splitext(
            audio.filename or ""
        )[1] or ".webm"

        with tempfile.NamedTemporaryFile(
            delete=False,
            suffix=suffix
        ) as temp:
            temp.write(await audio.read())
            temp_path = temp.name

        segments, info = model.transcribe(
            temp_path,
            language=None if language == "auto" else language,
            beam_size=3,
            vad_filter=True
        )

        text = " ".join(
            segment.text.strip()
            for segment in segments
        ).strip()

        return {
            "text": text,
            "language": info.language
        }

    except Exception as error:
        return {
            "error": str(error)
        }

    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)

