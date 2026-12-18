// Local server: serves the UI and proxies NVIDIA's OpenAI-compatible API.
const http = require("http");
const fs = require("fs");
const path = require("path");
const BASE = process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1";
const PUBLIC = path.join(__dirname, "public");
const TYPES = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".svg":"image/svg+xml", ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp", ".gif":"image/gif" };

function createServer({ getKey, setKey }) {
  let modelCache = { at: 0, key: "", data: null };
  const json = (res, code, body) => { res.writeHead(code, { "Content-Type":"application/json" }); res.end(JSON.stringify(body)); };
  const noKey = (res) => json(res, 401, { error:"Add your NVIDIA API key to get started.", needsKey:true });
  const readBody = (req) => new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; if (body.length > 5e6) { reject(new Error("Body too large")); req.destroy(); } });
    req.on("end", () => resolve(body)); req.on("error", reject);
  });
  async function listModels(res) {
    const key = getKey(); if (!key) return noKey(res);
    if (modelCache.data && modelCache.key === key && Date.now() - modelCache.at < 600000) return json(res, 200, modelCache.data);
    const response = await fetch(BASE + "/models", { headers:{ Authorization:"Bearer " + key } });
    if (response.status === 401 || response.status === 403) return json(res, 401, { error:"NVIDIA rejected that API key.", needsKey:true });
    if (!response.ok) return json(res, response.status, { error:"NVIDIA API: " + response.status + " " + await response.text() });
    const body = await response.json();
    const skip = /embed|rerank|reward|guard|parse|retriev|clip|nvclip|vila|paligemma|neva|kosmos|fuyu|deplot|riva|audio|tts|asr|starcoder|codegemma|codellama|-base\b|_base\b|safety|translate|nemoretriever|molmim|diffusion|bge-|arctic-embed|calibration|usdcode/i;
    const models = (body.data || []).map((item) => item.id).filter((id) => !skip.test(id)).sort((a,b) => a.localeCompare(b));
    modelCache = { at:Date.now(), key, data:{ models } }; json(res, 200, modelCache.data);
  }
  async function chat(req, res) {
    const key = getKey(); if (!key) return noKey(res);
    const body = JSON.parse(await readBody(req));
    const model = body.model, fallbacks = Array.isArray(body.fallbacks) ? body.fallbacks : [];
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const effort = ["low","medium","high"].includes(body.effort) ? body.effort : "medium";
    const candidates = [...new Set([model, ...fallbacks])].filter(Boolean).slice(0, 6);
    const tried = [];
    const effortText = {
      low:"Task effort is LOW. Prioritize a quick, concise and useful answer.",
      medium:"Task effort is MEDIUM. Balance speed and completeness. Check the request carefully and provide a clear, useful result.",
      high:"Task effort is HIGH. Work carefully, cover important details, check edge cases and provide a complete result. Do not expose private chain-of-thought; give the answer and concise conclusions."
    }[effort];
    for (const candidate of candidates) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      try {
        const identity = "You are running the model " + candidate + ". If asked which model you are, identify yourself using exactly that model identifier. Do not claim to be Claude, ChatGPT, Gemini, or another model unless the model identifier says so.";
        const requestMessages = [{ role:"system", content:identity + " " + effortText }, ...messages];
        const upstream = await fetch(BASE + "/chat/completions", {
          method:"POST", signal:controller.signal,
          headers:{ Authorization:"Bearer " + key, "Content-Type":"application/json", Accept:"text/event-stream" },
          body:JSON.stringify({ model:candidate, messages:requestMessages, stream:true, temperature:0.7, max_tokens:effort === "low" ? 1024 : (effort === "high" ? 3072 : 2048) })
        });
        if (upstream.status === 401 || upstream.status === 403) { clearTimeout(timer); return json(res, 401, { error:"NVIDIA rejected that API key.", needsKey:true }); }
        if (!upstream.ok) { const detail = await upstream.text().catch(() => ""); clearTimeout(timer); tried.push(candidate + ": " + upstream.status + (detail ? " " + detail.slice(0, 260) : "")); continue; }
        const reader = upstream.body.getReader(), first = await reader.read();
        clearTimeout(timer);
        if (first.done || !first.value?.length) { tried.push(candidate + ": empty response"); continue; }
        res.writeHead(200, { "Content-Type":"text/event-stream", "Cache-Control":"no-cache", Connection:"keep-alive" });
        res.write("data: " + JSON.stringify({ xanar_model:candidate, tried }) + "\n\n");
        res.write(first.value);
        res.on("close", () => controller.abort());
        try { for (;;) { const item = await reader.read(); if (item.done) break; res.write(item.value); } } catch {}
        return res.end();
      } catch (error) {
        clearTimeout(timer);
        tried.push(candidate + ": " + (error.name === "AbortError" ? "first response timed out" : error.message));
      }
    }
    json(res, 502, { error:"The selected model and available fallbacks failed. " + tried.join(" | ") });
  }
  return http.createServer(async (req, res) => {
    try {
      const host = (req.headers.host || "").split(":")[0];
      if (host !== "127.0.0.1" && host !== "localhost") { res.writeHead(403); return res.end("Forbidden"); }
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) { res.writeHead(403); return res.end("Forbidden"); }
      const url = new URL(req.url, "http://local");
      if (url.pathname === "/api/models" && req.method === "GET") return await listModels(res);
      if (url.pathname === "/api/chat" && req.method === "POST") return await chat(req, res);
      if (url.pathname === "/api/key" && req.method === "GET") return json(res, 200, { hasKey:!!getKey() });
      if (url.pathname === "/api/key" && req.method === "POST") {
        const input = JSON.parse(await readBody(req)); setKey(String(input.key || "").trim()); modelCache.data = null; return json(res, 200, { ok:true });
      }
      const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
      const file = path.normalize(path.join(PUBLIC, pathname));
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "Content-Type":TYPES[path.extname(file)] || "application/octet-stream" }); fs.createReadStream(file).pipe(res);
    } catch (error) { if (!res.headersSent) json(res, 500, { error:String(error.message || error) }); else res.end(); }
  });
}
module.exports = { createServer };
if (require.main === module) {
  try {
    for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
  let key = process.env.NVIDIA_API_KEY || "", port = process.env.PORT || 3000;
  createServer({ getKey:() => key, setKey:(value) => { key = value; } }).listen(port, "127.0.0.1", () => console.log("Xanardevbuild → http://localhost:" + port));
}
