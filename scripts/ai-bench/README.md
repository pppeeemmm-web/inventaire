# AI bench

`npm run ai:bench` runs every installed candidate model of each AI job (cover, scan, card, voice, embed) on a fixed sample set and prints one page: per model, per sample, fields right / wrong (word error rate for scan text and voice), seconds per item, a total per job. It calls the robot's own reading code (`scripts/ai-agent/*.mjs`, `transcribe_audio` in `scripts/transcribe/voice_batch.py`).

- Samples live OUTSIDE the repo: `%USERPROFILE%\PEM-AI-bench\manifest.json` (`--manifest` or `AI_BENCH_MANIFEST` to move it). Format: `manifest.example.json`. Never copy private photos, voice notes or papers into the repo.
- Only fields listed in `expected` are scored; `null` / `[]` means nothing is printed. `unsure_fields` (or `"unsure": true`) are shown with `~` but left out of the totals until Pem confirms.
- Voice runs without the words-list prompt the batch can take (`--words`); the rest is the batch's own code.
- Reads only: nothing is written to the database, the Vault or the web. No model is downloaded: pull a candidate by hand, on Pem's OK, then re-run.
- Flags: `--kinds cover,card` · `--models a,b` · `--samples id,id` · `--no-save`. Each run is kept in `<manifest folder>\runs\` and the next one prints what moved (better / WORSE).
- `npm run ai:score` (read only): live `ai_job` counts per kind, model, month: accepted / refused / undecided / failed. Counts only, no text. A correction after accepting is not recorded in `ai_job`.
- Tests: `node --test scripts/ai-bench/*.test.mjs`.
