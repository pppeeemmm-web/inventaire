"""AI bench, voice step: one Whisper model, a list of audio files -> one transcript each, timed.

  python scripts\\ai-bench\\voice_bench.py --model large-v3 --files samples.json

`samples.json` = [{"id": "...", "file": "<audio path>", "language": "fr" | null}, ...] written by scripts/ai-bench/index.mjs
(never run by hand except to try). Reads the audio, writes nothing, touches no database. It calls the batch's own
`transcribe_audio` (scripts/transcribe/voice_batch.py), so it measures what the voice notes run on. One line per event on
stdout, prefixed « BENCH » so library noise is ignored: {"loaded": seconds} then {"id", "text", "seconds", "audio_seconds",
"language"} or {"id", "error"}.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "transcribe"))
from common import MODELS_DIR, add_cuda_dll_dirs  # noqa: E402
from voice_batch import transcribe_audio  # noqa: E402


def emit(obj: dict) -> None:
    print("BENCH " + json.dumps(obj, ensure_ascii=False), flush=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True, help="folder name suffix under the models dir (faster-whisper-<model>)")
    ap.add_argument("--files", required=True, help="JSON list of {id, file, language}")
    ap.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    args = ap.parse_args()

    model_dir = MODELS_DIR / f"faster-whisper-{args.model}"
    if not (model_dir / "model.bin").exists():
        sys.exit(f"Model not found: {model_dir}")
    samples = json.loads(Path(args.files).read_text(encoding="utf-8"))

    add_cuda_dll_dirs()
    from faster_whisper import WhisperModel  # imported after the DLL path is set

    t0 = time.time()
    try:
        model = WhisperModel(str(model_dir), device=args.device, compute_type="float16" if args.device == "cuda" else "int8")
    except Exception:  # noqa: BLE001 — same fallback as the batch: CPU, slower
        model = WhisperModel(str(model_dir), device="cpu", compute_type="int8")
    emit({"loaded": round(time.time() - t0, 1)})

    for s in samples:
        try:
            t1 = time.time()
            text, info = transcribe_audio(model, s["file"], s.get("language"), None)
            emit(
                {
                    "id": s["id"],
                    "text": text,
                    "seconds": round(time.time() - t1, 1),
                    "audio_seconds": round(info.duration, 1),
                    "language": info.language,
                }
            )
        except Exception as err:  # noqa: BLE001 — one bad file must not stop the rest
            emit({"id": s["id"], "error": str(err)[:200]})


if __name__ == "__main__":
    main()
