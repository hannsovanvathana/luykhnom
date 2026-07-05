import io
import sys

# Windows consoles default to cp1252, which can't print Khmer text — a debug
# print() would then 500 the whole request. Force UTF-8 (replace on failure).
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")

import soundfile as sf
from fastapi import FastAPI, Form, File, UploadFile
from fastapi.responses import Response
from fastapi.middleware.cors import CORSMiddleware
from voxcpm import VoxCPM
from faster_whisper import WhisperModel

app = FastAPI(title="LuyKnhom AI Voice Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

print("Loading VoxCPM TTS model...")
# VoxCPM automatically selects CUDA if available
tts_model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False)

print("Loading Whisper STT model...")
# Prefer GPU, but device="auto" picks CUDA whenever a GPU is merely *present* — even
# when the CUDA runtime DLLs (e.g. cublas64_12.dll) can't be loaded, which then 500s
# every /stt at inference time. Probe a real CUDA encode first and fall back to CPU
# (slower, but it works) if the GPU path isn't actually usable on this machine.
def _load_stt_model():
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() > 0:
            model = WhisperModel("large-v3-turbo", device="cuda", compute_type="default")
            # Exercise the exact path that 500s on missing CUDA DLLs (transcribe -> encode)
            # with 1s of silence, so a broken GPU is caught here, not on the first request.
            import numpy as np
            list(model.transcribe(np.zeros(16000, dtype=np.float32))[0])
            print("STT using CUDA.")
            return model
    except Exception as e:
        print(f"STT CUDA unavailable ({e}); falling back to CPU.")
    return WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")

stt_model = _load_stt_model()

@app.post("/tts")
async def text_to_speech(text: str = Form(...)):
    """
    Generate realistic Khmer voice from text using VoxCPM.
    """
    print(f"Generating TTS for: {text}")
    # inference_timesteps controls speed vs quality. 10-20 is a good balance.
    # NOTE: this voxcpm version has no `seed` kwarg — passing one 500s the request.
    wav = tts_model.generate(
        text=text,
        cfg_value=2.0,
        inference_timesteps=15
    )
    
    # Write to a bytes buffer as Ogg/Vorbis
    buffer = io.BytesIO()
    sf.write(buffer, wav, tts_model.tts_model.sample_rate, format='OGG', subtype='VORBIS')
    buffer.seek(0)
    
    return Response(content=buffer.read(), media_type="audio/ogg")


@app.post("/remove-bg")
async def remove_background(image: UploadFile = File(...)):
    """
    Cut the product out of the photo (rembg / u2net) and composite it onto a pure
    white background. Pixel-preserving: the product and its label text are the
    ORIGINAL pixels — nothing is regenerated (unlike diffusion-based "enhance").
    """
    from PIL import Image as PILImage
    from rembg import remove, new_session

    global _rembg_session
    if "_rembg_session" not in globals() or _rembg_session is None:
        print("Loading rembg (u2net) model...")
        _rembg_session = new_session("u2net")  # first call downloads ~170MB once

    data = await image.read()
    cut = remove(PILImage.open(io.BytesIO(data)).convert("RGBA"), session=_rembg_session)

    white = PILImage.new("RGBA", cut.size, (255, 255, 255, 255))
    out = PILImage.alpha_composite(white, cut).convert("RGB")

    buffer = io.BytesIO()
    out.save(buffer, format="PNG")
    buffer.seek(0)
    return Response(content=buffer.read(), media_type="image/png")


@app.post("/stt")
async def speech_to_text(audio: UploadFile = File(...)):
    """
    Transcribe audio (from Telegram) to text using Whisper.
    """
    audio_data = await audio.read()
    buffer = io.BytesIO(audio_data)
    
    # Whisper can transcribe from a file-like object
    segments, info = stt_model.transcribe(buffer, beam_size=5, language="km")
    
    transcription = " ".join([segment.text for segment in segments])
    print(f"Transcribed: {transcription}")
    
    return {"text": transcription.strip()}


if __name__ == "__main__":
    import uvicorn
    print("Starting LuyKnhom AI Voice Service on port 8000...")
    uvicorn.run(app, host="0.0.0.0", port=8000)
