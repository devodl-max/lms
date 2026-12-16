"""Transcribe one audio/video file with faster-whisper (open-source Whisper, runs on CPU).

Usage: python scripts/transcribe.py <media-file> [--model base] [--language en]
Prints JSON: {"language": "en", "duration": 123.4, "segments": [{"start": 0.0, "end": 4.2, "text": "..."}]}
"""
import argparse
import json
import sys

from faster_whisper import WhisperModel


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("media")
    ap.add_argument("--model", default="base", help="tiny | base | small | medium (bigger = better, slower)")
    ap.add_argument("--language", default=None, help="e.g. en, hi; default auto-detect")
    args = ap.parse_args()

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(args.media, language=args.language, vad_filter=True, beam_size=5)
    out = {"language": info.language, "duration": info.duration, "segments": []}
    for s in segments:
        text = s.text.strip()
        if text:
            out["segments"].append({"start": round(s.start, 2), "end": round(s.end, 2), "text": text})
    json.dump(out, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
