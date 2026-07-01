import io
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
# Use faster-whisper on GPU if possible
stt_model = WhisperModel("large-v3-turbo", device="auto", compute_type="default")

@app.post("/tts")
async def text_to_speech(text: str = Form(...)):
    """
    Generate realistic Khmer voice from text using VoxCPM.
    """
    print(f"Generating TTS for: {text}")
    # inference_timesteps controls speed vs quality. 10-20 is a good balance.
    wav = tts_model.generate(
        text=text,
        cfg_value=2.0,
        inference_timesteps=15,
        seed=42
    )
    
    # Write to a bytes buffer as Ogg/Vorbis
    buffer = io.BytesIO()
    sf.write(buffer, wav, tts_model.tts_model.sample_rate, format='OGG', subtype='VORBIS')
    buffer.seek(0)
    
    return Response(content=buffer.read(), media_type="audio/ogg")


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
