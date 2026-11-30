/** Server configuration from environment variables (see .env.example). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  port: Number(process.env.PORT || 8080),
  webDir: path.resolve(process.env.WEB_DIR || path.join(here, '..', '..', 'web')),

  // Shared public demo device (a simulated AeroHalo living on the server)
  demoDevice: process.env.DEMO_DEVICE !== '0',
  demoId: process.env.DEMO_DEVICE_ID || 'AH-DEMO',
  demoKey: process.env.DEMO_DEVICE_KEY || 'demo',

  // CORS for the REST API (the Vercel front-end calls it cross-origin)
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // LLM: any OpenAI-compatible endpoint, e.g. llama.cpp `llama-server -m llm/LLM.gguf`
  llmUrl: (process.env.LLM_API_URL || '').replace(/\/+$/, ''),
  llmKey: process.env.LLM_API_KEY || '',
  llmModel: process.env.LLM_MODEL || 'mistral-7b-instruct-v0.2',
  llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS || 90000),

  maxMessageBytes: 16 * 1024,
};
