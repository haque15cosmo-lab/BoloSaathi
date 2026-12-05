"""Run on a cloud build machine, not a shopkeeper's device."""
from pathlib import Path
import subprocess
import tempfile
import torch
import soundfile as sf
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer

MODEL = "parler-tts/parler-tts-mini-v1"
CLIPS = {
    "portfolio": "It’s Bolo Saathi, your Saathi!",
    "welcome": "Welcome to BoloSaathi, your smart shop partner.",
    "enabled": "BoloSaathi sound is enabled.",
    "update": "Update saved successfully.",
    "deleted": "Deleted successfully.",
    "transaction": "Transaction saved successfully.",
    "payment": "Payment recorded successfully.",
    "order": "Order confirmed.",
}
DESCRIPTION = (
    "A female speaker with a natural Indian English accent speaks clearly in a warm, "
    "friendly, professional voice, at a moderate pace with natural intonation. "
    "The recording is very clear, with no background noise and no music."
)
torch.manual_seed(42)
torch.set_num_threads(2)
model = ParlerTTSForConditionalGeneration.from_pretrained(MODEL, attn_implementation="eager").eval()
tokenizer = AutoTokenizer.from_pretrained(MODEL)
desc_tokenizer = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
desc = desc_tokenizer(DESCRIPTION, return_tensors="pt")
output = Path("public/voice")
output.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as temp:
    for name, text in CLIPS.items():
        if (output / (name + ".mp3")).exists():
            print("Already generated:", name, flush=True)
            continue
        prompt = tokenizer(text, return_tensors="pt")
        with torch.inference_mode():
            speech = model.generate(input_ids=desc.input_ids, attention_mask=desc.attention_mask,
                prompt_input_ids=prompt.input_ids, prompt_attention_mask=prompt.attention_mask)
        wav = Path(temp) / (name + ".wav")
        sf.write(wav, speech.cpu().numpy().squeeze(), model.config.sampling_rate)
        subprocess.run(["ffmpeg","-v","error","-y","-i",str(wav),"-ac","1","-ar","24000",
            "-b:a","48k",str(output / (name + ".mp3"))], check=True)
        assert (output / (name + ".mp3")).stat().st_size > 500, name
        print("Generated:", name, flush=True)
