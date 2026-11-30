/** Server configuration from environment variables (see .env.example). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const num = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' && Number.isFinite(+process.env[k]) ? +process.env[k] : d);

export const config = {
  port: Number(process.env.PORT || 8080),
  webDir: path.resolve(process.env.WEB_DIR || path.join(here, '..', '..', 'web')),

  // Shared public demo device (a simulated AeroHalo living on the server)
  demoDevice: process.env.DEMO_DEVICE !== '0',
  demoId: process.env.DEMO_DEVICE_ID || 'AH-DEMO',
  demoKey: process.env.DEMO_DEVICE_KEY || 'demo',

  // CORS for the REST API (the Vercel front-end calls it cross-origin)
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // LLM: any OpenAI-compatible endpoint, e.g. Mistral API or llama.cpp `llama-server -m llm/LLM.gguf`
  llmUrl: (process.env.LLM_API_URL || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, ''),
  llmKey: (process.env.LLM_API_KEY || '').trim(),
  llmModel: process.env.LLM_MODEL
    || (/api\.mistral\.ai/.test(process.env.LLM_API_URL || '') ? 'mistral-small-latest' : 'mistral-7b-instruct-v0.2'),
  llmTimeoutMs: num('LLM_TIMEOUT_MS', 25000),
  llmMaxTokens: num('LLM_MAX_TOKENS', 350),

  // Rate limiting (defaults suit the Mistral free tier: ~1 request/second)
  llmRps: num('LLM_RPS', 1),                     // max LLM calls per second, server-wide
  llmMaxQueue: num('LLM_MAX_QUEUE', 10),         // waiting requests before falling back
  llmMaxWaitMs: num('LLM_MAX_WAIT_MS', 6000),    // longest a user waits in the queue
  llmPerClientPerMin: num('LLM_PER_USER_PER_MIN', 10),
  llmDailyLimit: num('LLM_DAILY_LIMIT', 1000),   // 0 = unlimited

  maxMessageBytes: 16 * 1024,
};
