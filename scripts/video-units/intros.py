"""Transcribe the opening of each lecture video (to learn which unit and topic it covers).

Usage: python scripts/video-units/intros.py <dir with <content-item-id>.mp4 heads> <out.json> [--seconds 90] [--model base]
Each file is only the first few MB of the video (MP4 with the index at the start), so decoding stops where the data ends.
Whisper runs with task=translate so Hindi/Odia/English lectures all come out as English text. Results are merged into
out.json ({id: {"language", "text"}}) after every file, so the run can be stopped and resumed.
"""
import argparse, json, os, sys
import numpy as np
import av
from faster_whisper import WhisperModel

ap = argparse.ArgumentParser()
ap.add_argument("dir"); ap.add_argument("out")
ap.add_argument("--seconds", type=float, default=90); ap.add_argument("--model", default="base")
a = ap.parse_args()

def head_audio(path, seconds):
    """Decode up to `seconds` of audio as 16 kHz mono float32, tolerating a truncated file."""
    chunks, total = [], 0
    try:
        with av.open(path) as c:
            res = av.AudioResampler(format="s16", layout="mono", rate=16000)
            for frame in c.decode(audio=0):
                for f in res.resample(frame):
                    arr = f.to_ndarray().reshape(-1)
                    chunks.append(arr); total += arr.size
                if total >= seconds * 16000: break
    except Exception as e:  # end of the downloaded part
        if not chunks: raise
    return (np.concatenate(chunks)[: int(seconds * 16000)].astype(np.float32) / 32768.0) if chunks else None

done = json.load(open(a.out, encoding="utf-8")) if os.path.exists(a.out) else {}
model = WhisperModel(a.model, device="cpu", compute_type="int8", cpu_threads=int(os.environ.get("WHISPER_THREADS", "2")))
files = sorted(f for f in os.listdir(a.dir) if f.endswith(".mp4") and f[:-4] not in done)
for i, f in enumerate(files, 1):
    vid = f[:-4]
    try:
        audio = head_audio(os.path.join(a.dir, f), a.seconds)
        segs, info = model.transcribe(audio, task="translate", vad_filter=True, beam_size=3)
        done[vid] = {"language": info.language, "text": " ".join(s.text.strip() for s in segs).strip()}
    except Exception as e:
        done[vid] = {"error": str(e)[:200]}
    json.dump(done, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    os.remove(os.path.join(a.dir, f))
    print(f"{i}/{len(files)} {vid} {done[vid].get('language','err')} {len(done[vid].get('text',''))} chars", flush=True)
