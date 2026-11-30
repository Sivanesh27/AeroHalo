# Project LLM

`LLM.gguf` is **Mistral-7B-Instruct v0.2**, 2-bit quantised (Q2_K, ~3 GB). The AeroHalo assistant uses it to answer questions in plain language, grounded in the project knowledge base (`web/js/core/knowledge-base.js`) and the live fan telemetry.

The file is in `.gitignore`: GitHub rejects files over 100 MB, and the free Render tier has 512 MB RAM, which is far too little for a 7B model.

## Run it on your laptop / PC (≈ 4 GB free RAM)

```powershell
# terminal 1: serve the model with llama.cpp (offers to install it via winget)
npm run llm                       # = llm/start-llm-server.ps1, listens on :8081

# terminal 2: start AeroHalo pointing at it
$env:LLM_API_URL = "http://127.0.0.1:8081/v1"
npm start                         # open http://localhost:8080 -> Assistant tab shows "Mistral-7B LLM"
```

Manual alternative: `llama-server -m llm/LLM.gguf --port 8081 -c 4096`.

## Using it from the hosted site (Render)

The hosted server automatically uses the **trained AeroHalo intent model** (`npm run train`, see `training/assistant/REPORT.md`), so the assistant always works. To use the real LLM from the hosted site, choose one of these:

1. **Your PC as the LLM host.** Run the model as above, expose port 8081 with a tunnel (e.g. `cloudflared tunnel --url http://localhost:8081`), and set `LLM_API_URL=https://<tunnel>/v1` in the Render dashboard. It only works while your PC is on.
2. **Any OpenAI-compatible provider** that serves Mistral-7B-Instruct. Set `LLM_API_URL`, `LLM_API_KEY` and `LLM_MODEL` in Render.

## How the prompt is built

Mistral's chat template has no system role, so `server/src/assistant/assistant.js` folds the grounding text (relevant knowledge-base entries plus the live telemetry summary) into the first user turn and keeps strict user/assistant alternation. If the LLM times out (default 90 s) or errors, the trained model answers instead.
