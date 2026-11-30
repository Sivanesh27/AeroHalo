/**
 * Rate-limiter test against a mock Mistral-style API that allows only
 * 1 request per second and answers 429 otherwise (like the free tier).
 * Run: node tests/llm-rate-limit.test.mjs
 */
import http from 'node:http';
import { Assistant } from '../server/src/assistant/assistant.js';

let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); if (!ok) failures++; };

/* ---- mock provider: 1 request / second, 429 + Retry-After otherwise ---- */
let calls = 0, violations = 0, lastCall = 0, forced429 = 0;
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const now = Date.now();
    if (forced429 > 0 || now - lastCall < 950) {
      if (forced429 > 0) forced429--; else violations++;
      res.writeHead(429, { 'retry-after': '1', 'content-type': 'application/json' });
      return res.end('{"message":"Requests rate limit exceeded"}');
    }
    lastCall = now; calls++;
    const q = JSON.parse(body).messages.at(-1).content.split('Question: ').pop();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: `LLM answer to: ${q}` } }] }));
  });
});
await new Promise((r) => mock.listen(0, r));
const url = `http://127.0.0.1:${mock.address().port}/v1`;

const cfg = {
  llmUrl: url, llmKey: 'test', llmModel: 'mistral-small-latest', llmTimeoutMs: 5000, llmMaxTokens: 100,
  llmRps: 1, llmMaxQueue: 10, llmMaxWaitMs: 6000, llmPerClientPerMin: 100, llmDailyLimit: 1000,
};
const quiet = () => {};

// 1. six people ask at the same moment: all served by the LLM, spaced 1 s apart, no 429
{
  const a = new Assistant(cfg, quiet);
  const qs = ['how does the coanda effect work', 'why is it safe for children', 'how much power does it use',
    'what sensors are used', 'how will you test it', 'what are the risks'];
  const t0 = Date.now();
  const out = await Promise.all(qs.map((question, i) => a.ask({ question, clientId: 'user' + i })));
  const llm = out.filter((o) => o.source === 'llm').length;
  check('6 simultaneous questions all answered by the LLM', llm === 6, `${llm}/6 in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  check('Provider never saw more than 1 request/second', violations === 0, `${violations} violations`);

  // 2. cache: repeating a question costs nothing
  const before = calls;
  const again = await a.ask({ question: 'How does the Coanda effect work?', clientId: 'x' });
  check('Repeated question served from cache', again.cached === true && calls === before);

  // 3. chit-chat and live status never spend quota
  const hi = await a.ask({ question: 'hello', clientId: 'x' });
  check('Greeting answered locally (no quota used)', hi.source === 'trained-model' && calls === before);
}

// 4. burst of 15: queue fills, extra users get the trained model instantly, still no 429
{
  await new Promise((r) => setTimeout(r, 1100));   // separate Assistant = separate queue (one per server in production)
  violations = 0;
  const a = new Assistant({ ...cfg, llmMaxWaitMs: 3000 }, quiet);
  const t0 = Date.now();
  const out = await Promise.all(Array.from({ length: 15 }, (_, i) => a.ask({ question: `explain the impeller design variant ${i}`, clientId: 'u' + i })));
  const llm = out.filter((o) => o.source === 'llm').length;
  const busy = out.filter((o) => o.fallback === 'LLM busy').length;
  check('Burst of 15: some via LLM, rest instantly via trained model', llm >= 3 && llm + busy === 15, `${llm} LLM, ${busy} fallback, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  check('Burst caused no provider rate-limit errors', violations === 0, `${violations} violations`);
}

// 5. provider still returns 429 (shared quota): pause for Retry-After and retry once
{
  await new Promise((r) => setTimeout(r, 1100));
  forced429 = 1;
  const a = new Assistant(cfg, quiet);
  const r = await a.ask({ question: 'what is the slit gap and why', clientId: 'z' });
  check('429 from provider: waits Retry-After, retries, succeeds', r.source === 'llm', r.fallback || r.source);
}

// 6. per-user limit protects the quota
{
  const a = new Assistant({ ...cfg, llmPerClientPerMin: 2 }, quiet);
  const res = [];
  for (const q of ['what is the cost of the prototype', 'what is the cfd plan', 'what is the project schedule']) res.push(await a.ask({ question: q, clientId: 'spammer' }));
  check('Per-user limit: 3rd question in a minute uses the trained model', res[2].fallback === 'per-user limit', res.map((r) => r.source).join(','));
}

// 7. daily budget
{
  const a = new Assistant({ ...cfg, llmDailyLimit: 1 }, quiet);
  await new Promise((r) => setTimeout(r, 1100));
  const r1 = await a.ask({ question: 'how do i install it on the ceiling', clientId: 'b' });
  const r2 = await a.ask({ question: 'how do i connect it to wifi', clientId: 'b' });
  check('Daily budget cap respected', r1.source === 'llm' && r2.fallback === 'daily LLM budget used');
}

mock.close();
console.log(failures ? `\n${failures} FAILED` : '\nRate-limit checks passed');
process.exit(failures ? 1 : 0);
