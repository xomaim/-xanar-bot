// Zero-dependency Node server: serves the UI and proxies NVIDIA's OpenAI-compatible API.
// The API key stays server-side (read from .env / environment) and never reaches the browser.
const http = require("http");
const fs = require("fs");
const path = require("path");

// Minimal .env loader (no dotenv needed)
try {
  for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

const KEY = process.env.NVIDIA_API_KEY;
const BASE = process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1";
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, "public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

let modelCache = { at: 0, data: null };

const json = (res, code, obj) => {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let b = "";
    req.on("data", (c) => {
      b += c;
      if (b.length > 5e6) reject(new Error("Body too large"));
    });
    req.on("end", () => resolve(b));
    req.on("error", reject);
  });

async function listModels(res) {
  if (!KEY) return json(res, 500, { error: "NVIDIA_API_KEY is not set. Add it to .env" });
  if (modelCache.data && Date.now() - modelCache.at < 10 * 60e3) return json(res, 200, modelCache.data);
  const r = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${KEY}` } });
  if (!r.ok) return json(res, r.status, { error: `NVIDIA API: ${r.status} ${await r.text()}` });
  const body = await r.json();
  // Keep chat-style models; drop embedding / rerank / vision-only utility models.
  const skip = /embed|rerank|reward|guard|parse|retriev|clip|nvclip|vila|paligemma|neva|kosmos|fuyu|deplot|riva|audio|tts|asr/i;
  const models = (body.data || [])
    .map((m) => m.id)
    .filter((id) => !skip.test(id))
    .sort((a, b) => a.localeCompare(b));
  modelCache = { at: Date.now(), data: { models } };
  json(res, 200, modelCache.data);
}

async function chat(req, res) {
  if (!KEY) return json(res, 500, { error: "NVIDIA_API_KEY is not set. Add it to .env" });
  const { model, messages, temperature, max_tokens } = JSON.parse(await readBody(req));
  const upstream = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature: temperature ?? 0.7,
      max_tokens: max_tokens ?? 2048,
    }),
  });
  if (!upstream.ok) return json(res, upstream.status, { error: `NVIDIA API: ${upstream.status} ${await upstream.text()}` });
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const ac = new AbortController();
  res.on("close", () => ac.abort());
  try {
    for await (const chunk of upstream.body) res.write(chunk);
  } catch {}
  res.end();
}

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      if (url.pathname === "/api/models" && req.method === "GET") return await listModels(res);
      if (url.pathname === "/api/chat" && req.method === "POST") return await chat(req, res);
      // static files
      let p = url.pathname === "/" ? "/index.html" : url.pathname;
      const file = path.normalize(path.join(PUBLIC, p));
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404);
        return res.end("Not found");
      }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: String(e.message || e) });
      else res.end();
    }
  })
  .listen(PORT, () => console.log(`Xanar Bot running → http://localhost:${PORT}${KEY ? "" : "  (NVIDIA_API_KEY missing!)"}`));
