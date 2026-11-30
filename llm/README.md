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

## Using an LLM from the hosted site (Render)

The hosted server always has the **trained AeroHalo intent model** (`training/assistant/REPORT.md`). To add free-form LLM answers, the easiest option is the **Mistral API free tier**. In Render → aerohalo-server → Environment:

| Key | Value |
|---|---|
| `LLM_API_URL` | `https://api.mistral.ai/v1` |
| `LLM_API_KEY` | your key from console.mistral.ai (only ever paste it here, never commit it) |
| `LLM_MODEL` | `mistral-small-latest` (already set by render.yaml; check Mistral's docs for current model names) |

### Built-in rate limiting (`server/src/assistant/rate-limiter.js`)

The free tier allows about 1 request per second, so the server protects it:

| Protection | Default | Setting |
|---|---|---|
| Global queue: calls are released at most N per second, with a 10 % safety margin | 1 / s | `LLM_RPS` |
| A user never waits longer than this; beyond it the trained model answers instantly | 6 s | `LLM_MAX_WAIT_MS`, `LLM_MAX_QUEUE` |
| Provider still says 429: pause for its `Retry-After`, retry once | – | – |
| Greetings, thanks, off-topic and live-status questions never use the LLM | – | – |
| Identical questions answered from a 6-hour cache | 300 entries | – |
| Per-user limit (by IP) | 10 / minute | `LLM_PER_USER_PER_MIN` |
| Daily cap | 1000 calls | `LLM_DAILY_LIMIT` |

Live counters: `GET /api/assistant/status`. Tested against a mock provider that enforces 1 request/s (`tests/llm-rate-limit.test.mjs`): 6 simultaneous users are all served by the LLM, a burst of 15 falls back gracefully, and no 429 errors occur.

Other options: your own PC running `LLM.gguf` behind a tunnel (`cloudflared tunnel --url http://localhost:8081`), or any OpenAI-compatible provider.

## How the prompt is built

Mistral's chat template has no system role, so `server/src/assistant/assistant.js` folds the grounding text (relevant knowledge-base entries plus the live telemetry summary) into the first user turn and keeps strict user/assistant alternation. If the LLM times out (default 90 s) or errors, the trained model answers instead.
