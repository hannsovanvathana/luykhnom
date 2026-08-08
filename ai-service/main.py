import io
import logging
import os
import sys
from asyncio import Lock

# Windows consoles default to cp1252, which can't print Khmer text — a debug
# print() would then 500 the whole request. Force UTF-8 (replace on failure).
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")

import soundfile as sf
from fastapi import FastAPI, Form, File, HTTPException, Request, UploadFile
from fastapi.responses import Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from voxcpm import VoxCPM
from faster_whisper import WhisperModel

app = FastAPI(title="LuyKnhom AI Voice Service")

logger = logging.getLogger("luyknhom.ai")
MAX_UPLOAD_BYTES = int(os.getenv("AI_MAX_UPLOAD_BYTES", str(20 * 1024 * 1024)))
MAX_TTS_CHARACTERS = int(os.getenv("AI_MAX_TTS_CHARACTERS", "2000"))
allowed_origins = [
    origin.strip()
    for origin in os.getenv("AI_ALLOWED_ORIGINS", "http://localhost:4200,http://127.0.0.1:4200").split(",")
    if origin.strip()
]
api_key = os.getenv("AI_SERVICE_API_KEY", "").strip()
inference_lock = Lock()

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-API-Key"],
)


@app.middleware("http")
async def authenticate(request: Request, call_next):
    if api_key and request.url.path != "/health" and request.headers.get("X-API-Key") != api_key:
        return Response(status_code=401, content="Unauthorized")
    return await call_next(request)


@app.get("/health")
async def health():
    return {"status": "ok"}


async def read_upload(upload: UploadFile, allowed_types: set[str]) -> bytes:
    if upload.content_type not in allowed_types:
        raise HTTPException(status_code=415, detail="Unsupported media type")
    data = await upload.read(MAX_UPLOAD_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="The uploaded file is too large")
    return data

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
    text = text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required")
    if len(text) > MAX_TTS_CHARACTERS:
        raise HTTPException(status_code=413, detail="Text is too long")
    logger.info("Generating TTS for %d characters", len(text))
    # inference_timesteps controls speed vs quality. 10-20 is a good balance.
    # NOTE: this voxcpm version has no `seed` kwarg — passing one 500s the request.
    async with inference_lock:
        wav = await run_in_threadpool(
            lambda: tts_model.generate(text=text, cfg_value=2.0, inference_timesteps=15)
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

    data = await read_upload(image, {"image/jpeg", "image/png", "image/webp"})

    def process_image():
        PILImage.MAX_IMAGE_PIXELS = 40_000_000
        with PILImage.open(io.BytesIO(data)) as source:
            source.load()
            cut = remove(source.convert("RGBA"), session=_rembg_session)
        white = PILImage.new("RGBA", cut.size, (255, 255, 255, 255))
        return PILImage.alpha_composite(white, cut).convert("RGB")

    try:
        async with inference_lock:
            out = await run_in_threadpool(process_image)
    except (OSError, ValueError, PILImage.DecompressionBombError) as exc:
        raise HTTPException(status_code=400, detail="Invalid image") from exc

    buffer = io.BytesIO()
    out.save(buffer, format="PNG")
    buffer.seek(0)
    return Response(content=buffer.read(), media_type="image/png")


@app.post("/stt")
async def speech_to_text(audio: UploadFile = File(...)):
    """
    Transcribe audio (from Telegram) to text using Whisper.
    """
    audio_data = await read_upload(audio, {
        "audio/ogg", "audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav",
        "audio/webm", "application/ogg", "application/octet-stream"
    })
    buffer = io.BytesIO(audio_data)
    
    # Whisper can transcribe from a file-like object
    def transcribe():
        segments, _ = stt_model.transcribe(buffer, beam_size=5, language="km")
        return " ".join(segment.text for segment in segments).strip()

    async with inference_lock:
        transcription = await run_in_threadpool(transcribe)
    logger.info("Transcribed audio to %d characters", len(transcription))
    
    return {"text": transcription}


if __name__ == "__main__":
    import uvicorn
    print("Starting LuyKnhom AI Voice Service on port 8000...")
    uvicorn.run(app, host="0.0.0.0", port=8000)
