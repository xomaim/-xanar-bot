// Zero-dependency server: serves the UI and proxies NVIDIA's OpenAI-compatible API.
// Used by the Electron app (main.js) and also runnable alone with `node server.js`.
// The API key stays server-side and never reaches the page.
const http = require("http");
const fs = require("fs");
const path = require("path");

const BASE = process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1";
const PUBLIC = path.join(__dirname, "public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

function createServer({ getKey, setKey }) {
  let modelCache = { at: 0, key: "", data: null };

  const json = (res, code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  const noKey = (res) => json(res, 401, { error: "Add your NVIDIA API key to get started.", needsKey: true });
  const readBody = (req) =>
    new Promise((resolve, reject) => {
      let b = "";
      req.on("data", (c) => { b += c; if (b.length > 5e6) reject(new Error("Body too large")); });
      req.on("end", () => resolve(b));
      req.on("error", reject);
    });

  async function listModels(res) {
    const KEY = getKey();
    if (!KEY) return noKey(res);
    if (modelCache.data && modelCache.key === KEY && Date.now() - modelCache.at < 10 * 60e3) return json(res, 200, modelCache.data);
    const r = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${KEY}` } });
    if (r.status === 401 || r.status === 403) return json(res, 401, { error: "NVIDIA rejected that API key.", needsKey: true });
    if (!r.ok) return json(res, r.status, { error: `NVIDIA API: ${r.status} ${await r.text()}` });
    const body = await r.json();
    const skip = /embed|rerank|reward|guard|parse|retriev|clip|nvclip|vila|paligemma|neva|kosmos|fuyu|deplot|riva|audio|tts|asr|starcoder|codegemma|codellama|-base\b|_base\b|safety|translate|nemoretriever|molmim|diffusion|bge-|arctic-embed|calibration|usdcode/i;
    const models = (body.data || []).map((m) => m.id).filter((id) => !skip.test(id)).sort((a, b) => a.localeCompare(b));
    modelCache = { at: Date.now(), key: KEY, data: { models } };
    json(res, 200, modelCache.data);
  }

  async function chat(req, res) {
    const KEY = getKey();
    if (!KEY) return noKey(res);
    const { model, messages, temperature, max_tokens } = JSON.parse(await readBody(req));
    const upstream = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ model, messages, stream: true, temperature: temperature ?? 0.7, max_tokens: max_tokens ?? 2048 }),
    });
    if (!upstream.ok) return json(res, upstream.status, { error: `NVIDIA API: ${upstream.status} ${await upstream.text()}` });
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    try { for await (const chunk of upstream.body) res.write(chunk); } catch {}
    res.end();
  }

  return http.createServer(async (req, res) => {
    try {
      // Block other websites from driving the local API (CSRF / DNS rebinding).
      const host = (req.headers.host || "").split(":")[0];
      if (host !== "127.0.0.1" && host !== "localhost") { res.writeHead(403); return res.end("Forbidden"); }
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) { res.writeHead(403); return res.end("Forbidden"); }

      const url = new URL(req.url, "http://x");
      if (url.pathname === "/api/models" && req.method === "GET") return await listModels(res);
      if (url.pathname === "/api/chat" && req.method === "POST") return await chat(req, res);
      if (url.pathname === "/api/key" && req.method === "GET") return json(res, 200, { hasKey: !!getKey() });
      if (url.pathname === "/api/key" && req.method === "POST") {
        const { key } = JSON.parse(await readBody(req));
        setKey(String(key || "").trim());
        modelCache.data = null;
        return json(res, 200, { ok: true });
      }
      const p = url.pathname === "/" ? "/index.html" : url.pathname;
      const file = path.normalize(path.join(PUBLIC, p));
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: String(e.message || e) });
      else res.end();
    }
  });
}

module.exports = { createServer };

// Standalone mode: `node server.js` (key from .env / environment)
if (require.main === module) {
  try {
    for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
  let key = process.env.NVIDIA_API_KEY || "";
  const PORT = process.env.PORT || 3000;
  createServer({ getKey: () => key, setKey: (k) => (key = k) }).listen(PORT, "127.0.0.1", () =>
    console.log(`Xanar Bot → http://localhost:${PORT}`)
  );
}
