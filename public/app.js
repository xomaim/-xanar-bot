// Xanar Bot front-end: multiple named bots with icons, per-bot model, streaming chat.
const $ = (s) => document.querySelector(s);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

const SHAPES = {
  blob: "M50 6c14 0 22 8 34 14s14 20 10 34-2 26-14 34S60 96 46 94 18 86 10 72 6 40 16 24 36 6 50 6z",
  squircle: "M30 6h40c18 0 24 6 24 24v40c0 18-6 24-24 24H30C12 94 6 88 6 70V30C6 12 12 6 30 6z",
  flower: "M50 4c10 0 14 10 22 14s20 0 24 10-4 18-2 28 10 18 4 26-18 8-26 14-14 10-22 10-16-6-24-10-20-4-26-14 2-18 0-26-12-18-4-28 16-8 26-12S40 4 50 4z",
  cloud: "M28 30c6-14 30-16 38-2 16-2 28 14 20 28 8 12-4 28-18 24-8 10-28 10-34 0-16 2-26-14-16-26-6-12 0-22 10-24z",
};
const SHAPE_KEYS = Object.keys(SHAPES);
const DEFAULT_BOTS = [
  { id: "launch", name: "Launch Bot", shape: "blob", color: "#4fc3a1", emoji: "", model: "", prompt: "You are Launch Bot, a sharp product-launch assistant. Be concise and practical.", temp: 0.7 },
  { id: "edit", name: "Edit Bot", shape: "squircle", color: "#8b5cf6", emoji: "🎬", model: "", prompt: "You are a video/photo/text editing assistant. Give clear, actionable editing advice.", temp: 0.6 },
  { id: "copy", name: "Copy Bot", shape: "cloud", color: "#ec4899", emoji: "", model: "", prompt: "You are a copywriter. Write punchy, on-brand copy.", temp: 0.9 },
];

let bots = store.get("bots", DEFAULT_BOTS);
let chats = store.get("chats", {});
let activeId = store.get("active", bots[0]?.id);
let models = [];
let editingId = null; // null = new bot
let busy = false;
let ctl = null;
function setSendMode(generating) {
  const b = $("#send");
  b.textContent = generating ? "■" : "➤";
  b.title = generating ? "Stop (Esc)" : "Send";
}

const active = () => bots.find((b) => b.id === activeId) || bots[0];
const save = () => { store.set("bots", bots); store.set("chats", chats); store.set("active", activeId); };

function avatar(bot, cls = "") {
  const el = document.createElement("div");
  el.className = "av " + cls;
  el.innerHTML = `<svg viewBox="0 0 100 100"><path d="${SHAPES[bot.shape] || SHAPES.blob}" fill="${bot.color}"/></svg>`;
  const inner = document.createElement(bot.emoji ? "span" : "div");
  if (bot.emoji) inner.textContent = bot.emoji;
  else { inner.className = "eyes"; inner.innerHTML = "<i></i><i></i>"; }
  el.appendChild(inner);
  return el;
}

function renderSidebar() {
  const pinned = $("#pinned"), list = $("#list");
  pinned.innerHTML = list.innerHTML = "";
  bots.forEach((b, i) => {
    if (i < 3) {
      const t = document.createElement("button");
      t.className = "tile" + (b.id === activeId ? " active" : "");
      t.appendChild(avatar(b));
      t.append(b.name);
      t.onclick = () => select(b.id);
      pinned.appendChild(t);
    } else {
      const r = document.createElement("div");
      r.className = "row-item" + (b.id === activeId ? " active" : "");
      r.appendChild(avatar(b));
      const last = (chats[b.id] || []).slice(-1)[0];
      const t = document.createElement("div");
      t.className = "t";
      t.innerHTML = `<div class="n"></div><div class="s"></div>`;
      t.querySelector(".n").textContent = b.name;
      t.querySelector(".s").textContent = last ? last.content.slice(0, 60) : b.model || "No messages yet";
      r.appendChild(t);
      r.onclick = () => select(b.id);
      list.appendChild(r);
    }
  });
}

function renderTop() {
  const b = active();
  const pill = $("#botPill");
  pill.innerHTML = "";
  pill.appendChild(avatar(b));
  pill.append(b.name);
  $("#input").placeholder = `Message ${b.name}`;
  fillModelSelect($("#modelSelect"), b.model);
}

function fillModelSelect(sel, value) {
  sel.innerHTML = "";
  const list = models.length ? models : value ? [value] : [];
  if (!list.length) sel.innerHTML = "<option value=''>Loading models…</option>";
  for (const m of list) {
    const o = document.createElement("option");
    o.value = o.textContent = m;
    sel.appendChild(o);
  }
  if (value && list.includes(value)) sel.value = value;
}

// very small markdown: ```code```, `inline`, **bold**
function fmt(text) {
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  return esc(text)
    .replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, c) => `<pre><code>${c}</code></pre>`)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
}

function addMsg(role, content, cls = "") {
  const d = document.createElement("div");
  d.className = `msg ${role === "user" ? "me" : "bot"} ${cls}`;
  d.innerHTML = fmt(content);
  $("#messages").appendChild(d);
  $("#messages").scrollTop = 1e9;
  return d;
}

function renderMessages() {
  const box = $("#messages"), b = active();
  box.innerHTML = "";
  const msgs = chats[b.id] || [];
  if (!msgs.length) {
    const e = document.createElement("div");
    e.className = "empty";
    e.appendChild(avatar(b));
    e.append(`Say something to ${b.name}`);
    box.appendChild(e);
    return;
  }
  msgs.forEach((m) => addMsg(m.role, m.content));
}

function select(id) {
  activeId = id; save();
  $(".sidebar").classList.remove("open");
  renderAll();
}
function renderAll() { renderSidebar(); renderTop(); renderMessages(); }

// Models to try if the chosen one fails: known-good chat models first.
function fallbackList(cur) {
  return models.filter((m) => m !== cur).slice(0, 5);
}

async function send(text) {
  const b = active();
  if (!b.model) return addMsg("assistant", "Pick a model from the dropdown first.", "err");
  busy = true; ctl = new AbortController(); setSendMode(true);
  const hist = (chats[b.id] ||= []);
  hist.push({ role: "user", content: text });
  if (hist.length === 1) $("#messages").innerHTML = "";
  addMsg("user", text);
  const out = addMsg("assistant", "…");
  let acc = "", note = "";
  try {
    const messages = [
      ...(b.prompt ? [{ role: "system", content: b.prompt }] : []),
      ...hist.slice(-30),
    ];
    const r = await fetch("/api/chat", {
      method: "POST", signal: ctl.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: b.model, fallbacks: fallbackList(b.model), messages, temperature: b.temp }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      if (j.needsKey) openKey(j.error);
      if (r.status === 404 || r.status === 400) throw new Error("This model can't chat on your account. Pick a different one from the dropdown (the first ones listed are the safest). " + (j.error || ""));
      throw new Error(j.error || r.statusText);
    }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const l of lines) {
        if (!l.startsWith("data:")) continue;
        const p = l.slice(5).trim();
        if (!p || p === "[DONE]") continue;
        try {
          const j = JSON.parse(p);
          if (j.xanar_model) {
            if (j.xanar_model !== b.model) { // auto-switched: keep the one that works
              note = `Switched ${b.name} to ${j.xanar_model} (${b.model} failed)`;
              b.model = j.xanar_model; save(); renderTop();
            }
            continue;
          }
          const d = j.choices?.[0]?.delta;
          if (d?.content) { acc += d.content; out.innerHTML = fmt(acc); $("#messages").scrollTop = 1e9; }
          else if (d?.reasoning_content && !acc) out.textContent = "thinking…";
        } catch {}
      }
    }
    if (!acc) throw new Error("Empty response from model");
    hist.push({ role: "assistant", content: acc });
    if (note) { const n = document.createElement("div"); n.className = "hint"; n.textContent = note; out.after(n); }
  } catch (e) {
    if (e.name === "AbortError") { // stopped by the user: keep what was written so far
      if (acc) { hist.push({ role: "assistant", content: acc }); out.innerHTML = fmt(acc); }
      else { hist.pop(); out.classList.add("err"); out.textContent = "Stopped."; }
    } else {
      out.classList.add("err");
      out.textContent = "Error: " + e.message;
      if (!acc) hist.pop(); // drop the unanswered user turn so retry is clean
    }
  }
  busy = false; ctl = null; setSendMode(false);
  save(); renderSidebar();
}

// ---- bot editor dialog ----
function drawShapes(sel) {
  const box = $("#shapes");
  box.innerHTML = "";
  SHAPE_KEYS.forEach((k) => {
    const s = document.createElement("button");
    s.type = "button";
    s.className = "shape" + (k === sel ? " sel" : "");
    s.dataset.k = k;
    s.innerHTML = `<svg viewBox="0 0 100 100"><path d="${SHAPES[k]}" fill="${$("#fColor").value}"/></svg>`;
    s.onclick = () => { drawShapes(k); updatePreview(); };
    box.appendChild(s);
  });
}
const draft = () => ({
  shape: $("#shapes .sel")?.dataset.k || "blob",
  color: $("#fColor").value,
  emoji: $("#fEmoji").value.trim(),
});
function updatePreview() {
  const p = $("#iconPreview");
  p.innerHTML = "";
  p.appendChild(avatar(draft()));
  $("#shapes").querySelectorAll("path").forEach((el) => el.setAttribute("fill", $("#fColor").value));
}

function openEditor(id) {
  editingId = id;
  const b = id ? bots.find((x) => x.id === id) : { name: "", shape: "blob", color: "#4fc3a1", emoji: "", model: active().model, prompt: "", temp: 0.7 };
  $("#dlgTitle").textContent = id ? `Edit ${b.name}` : "New bot";
  $("#fName").value = b.name;
  $("#fEmoji").value = b.emoji;
  $("#fColor").value = b.color;
  $("#fPrompt").value = b.prompt;
  $("#fTemp").value = b.temp; $("#tVal").textContent = b.temp;
  fillModelSelect($("#fModel"), b.model);
  drawShapes(b.shape);
  updatePreview();
  $("#delBot").style.display = id && bots.length > 1 ? "" : "none";
  $("#dlg").showModal();
}

$("#newBot").onclick = () => openEditor(null);
$("#editBot").onclick = () => openEditor(activeId);
$("#cancel").onclick = () => $("#dlg").close();
$("#fColor").oninput = updatePreview;
$("#fEmoji").oninput = updatePreview;
$("#fTemp").oninput = (e) => ($("#tVal").textContent = e.target.value);
$("#botForm").onsubmit = (e) => {
  const d = { ...draft(), name: $("#fName").value.trim(), model: $("#fModel").value, prompt: $("#fPrompt").value, temp: +$("#fTemp").value };
  if (!d.name) return;
  if (editingId) Object.assign(bots.find((x) => x.id === editingId), d);
  else { const id = "b" + Date.now().toString(36); bots.push({ id, ...d }); activeId = id; }
  save(); renderAll();
};
$("#delBot").onclick = () => {
  if (!confirm("Delete this bot and its chat?")) return;
  bots = bots.filter((b) => b.id !== editingId);
  delete chats[editingId];
  activeId = bots[0].id;
  save(); $("#dlg").close(); renderAll();
};

// ---- composer / controls ----
$("#modelSelect").onchange = (e) => { active().model = e.target.value; save(); renderSidebar(); };
$("#clear").onclick = () => { if (confirm("Clear this chat?")) { chats[activeId] = []; save(); renderAll(); } };
$("#menu").onclick = () => $(".sidebar").classList.toggle("open");
const input = $("#input");
input.oninput = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; };
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && busy) ctl?.abort(); });
input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!busy) $("#form").requestSubmit(); } };
$("#form").onsubmit = (e) => {
  e.preventDefault();
  if (busy) return ctl?.abort(); // button is a stop button while generating
  const t = input.value.trim();
  if (!t) return;
  input.value = ""; input.style.height = "auto";
  send(t);
};

// ---- API key dialog ----
function openKey(msg = "") {
  $("#keyErr").textContent = msg;
  $("#fKey").value = "";
  $("#keyDlg").showModal();
}
$("#keyBtn").onclick = () => openKey();
$("#keyCancel").onclick = () => $("#keyDlg").close();
$("#keyForm").onsubmit = async () => {
  const key = $("#fKey").value.trim();
  if (!key) return;
  await fetch("/api/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
  loadModels();
};

// ---- boot ----
async function loadModels() {
  try {
    const r = await fetch("/api/models");
    const j = await r.json();
    if (!r.ok) { const e = new Error(j.error); e.needsKey = j.needsKey; throw e; }
    // Put well-known chat models first so the picker starts with ones that work.
    const GOOD = ["meta/llama-3.3-70b-instruct","meta/llama-3.1-70b-instruct","nvidia/llama-3.1-nemotron-70b-instruct","meta/llama-3.1-8b-instruct","mistralai/mistral-large-2-instruct","qwen/qwen2.5-72b-instruct","deepseek-ai/deepseek-r1","google/gemma-2-27b-it"];
    const rank = (m) => { const i = GOOD.indexOf(m); return i < 0 ? 99 : i; };
    models = [...j.models].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const pref = models[0];
    // v2: reset models saved by the first version (it could pick non-chat models)
    const reset = store.get("modelsV", 1) < 2;
    bots.forEach((b) => { if (reset || !b.model || !models.includes(b.model)) b.model = pref; });
    store.set("modelsV", 2);
    save(); renderAll();
  } catch (e) {
    renderAll();
    if (e.needsKey) { if (!$("#keyDlg").open) openKey(e.message); }
    else addMsg("assistant", "Couldn't load models: " + e.message, "err");
  }
}
renderAll();
loadModels();
