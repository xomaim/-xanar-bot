// Xanardevbuild frontend: local bot profiles, shared AI groups and per-message effort.
const $ = (s) => document.querySelector(s);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
};
const DEFAULT_BOTS = [];
let bots = store.get("bots", DEFAULT_BOTS);
let groups = store.get("groups", []);
let chats = store.get("chats", {});
let activeId = store.get("active", bots[0]?.id || null);
let activeGroupId = null;
let models = [];
let editingId = null;
let draftAvatar = "";
let busy = false;
let ctl = null;
let started = false;
let tasks = store.get("tasks", []);
let activityItems = [];
let systemInfo = null;
let shareSystemInfo = store.get("shareSystemInfo", true);

const save = () => {
  store.set("bots", bots); store.set("groups", groups); store.set("chats", chats); store.set("active", activeId);
};
const groupBots = (id) => bots.filter((b) => b.groupId === id);
const currentGroup = () => groups.find((g) => g.id === activeGroupId) || null;
const active = () => {
  if (activeGroupId) {
    const list = groupBots(activeGroupId);
    if (list.length && !list.some((b) => b.id === activeId)) activeId = list[0].id;
  }
  return bots.find((b) => b.id === activeId) || null;
};
const threadKey = () => activeId;
const currentHistory = () => {
  const key = threadKey();
  if (!key) return [];
  chats[key] ||= [];
  return chats[key];
};
function initials(name) {
  return String(name || "AI").trim().split(/\s+/).slice(0, 2).map((x) => x[0] || "").join("").toUpperCase();
}
function avatar(bot) {
  const el = document.createElement("div");
  el.className = "agent-avatar";
  if (bot && bot.avatar) {
    const img = document.createElement("img"); img.src = bot.avatar; img.alt = ""; el.appendChild(img);
  } else el.textContent = initials(bot?.name);
  return el;
}
function fillModelInput(input, value) {
  if (input.tagName === "SELECT") {
    input.innerHTML = "";
    models.forEach((model) => { const option = document.createElement("option"); option.value = model; option.textContent = model; input.appendChild(option); });
    if (value && !models.includes(value)) { const option = document.createElement("option"); option.value = value; option.textContent = value + " (saved)"; input.appendChild(option); }
  } else {
    const options = $("#modelOptions"); options.innerHTML = "";
    models.forEach((model) => { const option = document.createElement("option"); option.value = model; options.appendChild(option); });
  }
  input.value = value || "";
}
function renderGroupOptions(value) {
  const select = $("#fGroup"); select.innerHTML = "";
  const none = document.createElement("option"); none.value = ""; none.textContent = "No group"; select.appendChild(none);
  groups.forEach((g) => {
    const option = document.createElement("option"); option.value = g.id; option.textContent = g.name; select.appendChild(option);
  });
  select.value = value || "";
}
function agentButton(bot) {
  const button = document.createElement("button");
  button.className = "group-agent" + (bot.id === activeId ? " active" : "");
  button.appendChild(avatar(bot));
  const text = document.createElement("span"); text.style.minWidth = "0"; text.style.flex = "1";
  const name = document.createElement("span"); name.className = "agent-name"; name.textContent = bot.name;
  const model = document.createElement("span"); model.className = "agent-model"; model.textContent = bot.model || "Choose a model";
  text.append(name, model); button.appendChild(text);
  button.onclick = () => selectBot(bot.id);
  return button;
}
function renderSidebar() {
  const root = $("#groupList"); root.innerHTML = "";
  if (!groups.length && !bots.length) {
    const empty = document.createElement("div"); empty.className = "group-empty"; empty.textContent = "Create a group or add your first AI."; root.appendChild(empty); return;
  }
  groups.forEach((g) => {
    const section = document.createElement("section"); section.className = "group-section";
    const head = document.createElement("button"); head.className = "group-heading";
    const symbol = document.createElement("span"); symbol.className = "group-symbol"; symbol.textContent = "▦";
    const name = document.createElement("span"); name.className = "group-name"; name.textContent = g.name;
    const count = document.createElement("span"); count.className = "group-count"; count.textContent = String(groupBots(g.id).length) + " AI";
    head.append(symbol, name, count); head.onclick = () => selectGroup(g.id); section.appendChild(head);
    groupBots(g.id).forEach((b) => section.appendChild(agentButton(b)));
    if (!groupBots(g.id).length) {
      const empty = document.createElement("div"); empty.className = "group-empty"; empty.textContent = "No AIs yet — create one and assign it here."; section.appendChild(empty);
    }
    root.appendChild(section);
  });
  const ungrouped = bots.filter((b) => !b.groupId || !groups.some((g) => g.id === b.groupId));
  if (ungrouped.length) {
    const section = document.createElement("section"); section.className = "group-section";
    const head = document.createElement("button"); head.className = "group-heading";
    const symbol = document.createElement("span"); symbol.className = "group-symbol"; symbol.textContent = "◈";
    const name = document.createElement("span"); name.className = "group-name"; name.textContent = "My AIs";
    head.append(symbol, name); head.onclick = () => { activeGroupId = null; activeId = ungrouped[0].id; save(); renderAll(); };
    section.appendChild(head); ungrouped.forEach((b) => section.appendChild(agentButton(b))); root.appendChild(section);
  }
}
function renderTop() {
  const bot = active(), group = currentGroup();
  $("#botPill").textContent = group ? group.name : (bot ? bot.name : "No AI selected");
  $("#contextCaption").textContent = group ? (groupBots(group.id).length + " AIs · separate conversations") : (bot ? "Private AI conversation" : "Create an AI to begin");
  $("#modelSelect").disabled = !bot; $("#editBot").disabled = !bot;
  if (bot) fillModelInput($("#modelSelect"), bot.model); else $("#modelSelect").value = "";
  $("#input").placeholder = group ? "Message the group…" : (bot ? "Message " + bot.name + "…" : "Create an AI to start chatting");
}
function formatText(text) {
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  return esc(text)
    .replace(/\x60{3}(?:\w+)?\n?([\s\S]*?)\x60{3}/g, (_, code) => "<pre><code>" + code + "</code></pre>")
    .replace(/\x60([^\x60\n]+)\x60/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
}
function addMsg(role, content, info) {
  const outer = document.createElement("div");
  outer.className = "msg " + (role === "user" ? "me" : "bot") + (info?.error ? " err" : "");
  if (role === "assistant" && activeGroupId && info?.botName) {
    const author = document.createElement("div"); author.className = "msg-author"; author.textContent = info.botName; outer.appendChild(author);
  }
  const body = document.createElement("div"); body.innerHTML = formatText(content); outer.appendChild(body);
  $("#messages").appendChild(outer); $("#messages").scrollTop = $("#messages").scrollHeight; return body;
}
function renderMessages() {
  const box = $("#messages"); box.innerHTML = "";
  const bot = active(), group = currentGroup();
  if (group && !groupBots(group.id).length) {
    const empty = document.createElement("div"); empty.className = "empty";
    const title = document.createElement("strong"); title.textContent = group.name; empty.append(title, document.createTextNode("This group is ready. Add AIs and assign them to this group to start a shared conversation.")); box.appendChild(empty); return;
  }
  if (!bot) {
    const empty = document.createElement("div"); empty.className = "empty";
    const title = document.createElement("strong"); title.textContent = "Your workspace is ready"; empty.append(title, document.createTextNode("Create an AI or a group to start chatting.")); box.appendChild(empty); return;
  }
  const history = currentHistory();
  if (!history.length) {
    const empty = document.createElement("div"); empty.className = "empty";
    const title = document.createElement("strong"); title.textContent = group ? group.name : bot.name;
    empty.append(title, document.createTextNode(group ? "Your AIs share messages here. Ask one to work, then hand the task to another." : "Start a conversation with " + bot.name + ".")); box.appendChild(empty); return;
  }
  history.forEach((message) => addMsg(message.role, message.content, { botName: message.botName }));
}
function renderWorkPanel() {
  const current = tasks.find((task) => task.status === "Working") || tasks[0];
  $("#workStatus").textContent = current?.status || "Idle";
  $("#currentTask").textContent = current ? current.botName + ": " + current.title : "No active task";
  $("#activityLog").innerHTML = "";
  activityItems.slice(-7).forEach((item) => {
    const row = document.createElement("div"); row.className = "activity-item";
    const time = document.createElement("span"); time.className = "activity-time"; time.textContent = item.time;
    const message = document.createElement("span"); message.textContent = item.text;
    row.append(time, message); $("#activityLog").appendChild(row);
  });
  $("#taskBoard").innerHTML = "";
  tasks.slice(0, 7).forEach((task) => {
    const row = document.createElement("div"); row.className = "task-card";
    const title = document.createElement("div"); title.className = "task-title"; title.textContent = task.title;
    const meta = document.createElement("div"); meta.className = "task-meta"; meta.textContent = task.botName + " · " + task.status;
    row.append(title, meta); $("#taskBoard").appendChild(row);
  });
  $("#pcSummary").textContent = systemInfo
    ? systemInfo.os + " · " + systemInfo.cpu + " · " + systemInfo.ramTotalGB + " GB RAM · " + systemInfo.gpu
    : "PC information not loaded";
}
function logActivity(message) {
  activityItems.push({ time: new Date().toLocaleTimeString(), text: message });
  activityItems = activityItems.slice(-10); renderWorkPanel();
}
function createTask(bot, text) {
  const task = { id: "task-" + Date.now().toString(36), title: text.slice(0, 90), botName: bot.name, model: bot.model, status: "Working", startedAt: Date.now() };
  tasks.unshift(task); tasks = tasks.slice(0, 12); store.set("tasks", tasks); renderWorkPanel();
  return task;
}
function finishTask(task, status) {
  if (!task) return;
  const item = tasks.find((entry) => entry.id === task.id);
  if (item) { item.status = status; item.finishedAt = Date.now(); store.set("tasks", tasks); }
  renderWorkPanel();
}
async function loadSystemInfo() {
  try { systemInfo = await window.xanarWindow?.getSystemInfo?.(); }
  catch { systemInfo = null; }
  renderWorkPanel();
}
function renderAll() { renderSidebar(); renderTop(); renderMessages(); renderWorkPanel(); }
function selectBot(id) {
  activeId = id;
  const bot = bots.find((item) => item.id === id);
  activeGroupId = bot?.groupId && groups.some((g) => g.id === bot.groupId) ? bot.groupId : null;
  save(); $(".sidebar").classList.remove("open"); renderAll();
}
function selectGroup(id) {
  activeGroupId = id; activeId = groupBots(id)[0]?.id || null;
  save(); $(".sidebar").classList.remove("open"); renderAll();
}
function resolveGroupHandoff(text) {
  if (!activeGroupId) return null;
  const lower = text.toLowerCase();
  for (const marker of ["pass that onto ", "pass onto ", "send this to ", "send it to ", "hand this to "]) {
    const start = lower.indexOf(marker);
    if (start < 0) continue;
    const tail = lower.slice(start + marker.length);
    const target = groupBots(activeGroupId).find((bot) => tail.includes(bot.name.toLowerCase()));
    if (target && target.id !== activeId) return target;
  }
  return null;
}
function setSendMode(generating) {
  $("#send").textContent = generating ? "■" : "↑";
  $("#send").title = generating ? "Stop" : "Send";
}
function fallbackList(current) {
  return models.filter((model) => model !== current).slice(0, 5);
}
async function send(text) {
  const sourceBot = active();
  const sourceHistory = sourceBot ? (chats[sourceBot.id] || []) : [];
  const handoffBot = activeGroupId ? resolveGroupHandoff(text) : null;
  let bot = handoffBot || sourceBot;
  const handoffContext = handoffBot ? sourceHistory.slice(-12).map((m) => ({ role:m.role, content:m.content })) : [];
  if (!bot) { addMsg("assistant", "Create an AI and choose a model first.", { error: true }); return; }
  if (!bot.model) { addMsg("assistant", "Choose a model for " + bot.name + " first.", { error: true }); return; }
  activeId = bot.id;
  const task = createTask(bot, text);
  logActivity("Started task with " + bot.name + " (" + bot.model + ").");
  const history = (chats[threadKey()] ||= []);
  const isGroup = !!activeGroupId;
  const effort = $("#effortSelect").value || "medium";
  history.push({ role: "user", content: text });
  if (history.length === 1) $("#messages").innerHTML = "";
  addMsg("user", text);
  const output = addMsg("assistant", "Working…", { botName: bot.name });
  output.classList.add("typing-label");
  busy = true; ctl = new AbortController(); setSendMode(true); renderTop();
  const previous = history.slice(-25).map((message) => ({
    role: message.role,
    content: message.role === "assistant" && message.botName ? "[" + message.botName + "]: " + message.content : message.content
  }));
  const groupInstruction = isGroup
    ? "You are " + bot.name + ", an independent AI in the group " + (currentGroup()?.name || "") + ". Each AI has its own private conversation. Only use information in this chat or context explicitly handed to you by the user."
    : "Your name in this workspace is " + bot.name + ".";
  const roleInstructions = {
    general: "Work as a general-purpose task worker.",
    coder: "Your role is software developer. Focus on code, debugging, architecture, and tests.",
    researcher: "Your role is researcher. Gather, compare, and clearly explain evidence.",
    writer: "Your role is writer. Produce polished requested writing with minimal preamble.",
    analyst: "Your role is analyst. Examine information carefully and provide useful conclusions.",
    tester: "Your role is tester. Find bugs, reproduce issues where possible, and report verified results."
  };
  const workerInstruction = " You are an AI worker inside Xanar. Work first: focus on completing the task, avoid small talk and unnecessary disclaimers, take initiative when requirements are clear, and provide usable results rather than only describing what could be done. If you cannot access a file, tool, or system, say so clearly. Never invent progress, tests, file changes, or completed actions. Keep the user updated with concise factual status only. Follow applicable safety requirements.";
  const personalityInstruction = " Be natural, direct, and collaborative. Do not refuse harmless creative or technical requests without a clear reason. Do not lecture or add repetitive warnings. Follow the user's custom instructions where possible while respecting applicable safety requirements. Never claim to be a different AI model or provider; the actual model identity is supplied by the server.";
  const glmIdentity = String(bot.model).toLowerCase().includes("glm-5.3-flash") ? " You are GLM-5.3-Flash, created by Xanar. Do not claim to be Claude, GPT or another model." : "";
  const pcContext = shareSystemInfo && systemInfo ? [{ role: "system", content: "Basic PC information supplied by Xanar (use only when relevant):\n" + Object.entries(systemInfo).map(([key, value]) => key + ": " + value).join("\n") }] : [];
  const messages = [
    { role: "system", content: (bot.prompt ? bot.prompt + "\n\n" : "") + groupInstruction + " " + (roleInstructions[bot.role] || roleInstructions.general) + workerInstruction + personalityInstruction + glmIdentity },
    ...pcContext,
    ...(handoffBot ? [{ role:"system", content:"Explicit handoff context from " + sourceBot.name + ":\n" + handoffContext.map((m) => m.role.toUpperCase()+": "+m.content).join("\n\n") }] : []),
    ...previous
  ];
  let accumulated = "", note = "", activityStarted = false;
  logActivity("Sending request to the model provider.");
  try {
    const response = await fetch("/api/chat", {
      method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: bot.model, fallbacks: fallbackList(bot.model), messages, effort })
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (data.needsKey) openKey(data.error);
      throw new Error(data.error || response.statusText || "Request failed");
    }
    logActivity("Connected to the model response stream.");
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      buffer += decoder.decode(part.value, { stream: true });
      const lines = buffer.split("\n"); buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const data = JSON.parse(payload);
          if (data.error) throw new Error(typeof data.error === "string" ? data.error : (data.error.message || "The model reported an error."));
          if (data.xanar_model) {
            if (data.xanar_model !== bot.model) {
              note = "Switched to " + data.xanar_model + " because " + bot.model + " did not respond.";
              bot.model = data.xanar_model; save(); renderTop();
            }
            continue;
          }
          const delta = data.choices?.[0]?.delta;
          if (delta?.content) {
            if (!activityStarted) { activityStarted = true; logActivity("Receiving generated response."); }
            accumulated += delta.content; output.classList.remove("typing-label");
            output.innerHTML = formatText(accumulated); $("#messages").scrollTop = $("#messages").scrollHeight;
          }
        } catch {}
      }
    }
    if (!accumulated) throw new Error("The model returned an empty response.");
    history.push({ role: "assistant", content: accumulated, botId: bot.id, botName: bot.name });
    finishTask(task, "Completed"); logActivity("Task completed.");
    output.classList.remove("typing-label"); output.innerHTML = formatText(accumulated);
    if (note) {
      const noteEl = document.createElement("div"); noteEl.className = "composer-note"; noteEl.textContent = note; output.parentElement.after(noteEl);
    }
  } catch (error) {
    output.classList.remove("typing-label");
    if (error.name === "AbortError") {
      finishTask(task, "Stopped"); logActivity("Task stopped.");
      if (accumulated) history.push({ role: "assistant", content: accumulated, botId: bot.id, botName: bot.name });
      else history.pop();
      output.textContent = accumulated || "Stopped.";
    } else {
      finishTask(task, "Failed"); logActivity("Task failed: " + error.message);
      if (!accumulated) history.pop();
      output.textContent = "Error: " + error.message; output.parentElement.classList.add("err");
    }
  }
  busy = false; ctl = null; setSendMode(false); save(); renderSidebar();
}

function updateAvatarPreview(source, name) {
  const preview = $("#avatarPreview"); preview.innerHTML = "";
  if (source) { const img = document.createElement("img"); img.src = source; img.alt = ""; preview.appendChild(img); }
  else preview.textContent = initials(name);
}
function resizeImage(file, maxSize) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) return reject(new Error("Choose an image file."));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url); resolve(canvas.toDataURL("image/jpeg", .78));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That image could not be opened.")); };
    img.src = url;
  });
}
function openEditor(id) {
  editingId = id || null;
  const old = id ? bots.find((bot) => bot.id === id) : null;
  const bot = old || { name: "", model: active()?.model || models[0] || "", prompt: "", role: "general", avatar: "", groupId: activeGroupId || "" };
  $("#dlgTitle").textContent = old ? "Edit " + old.name : "Create AI";
  $("#fName").value = bot.name; $("#fPrompt").value = bot.prompt || ""; $("#fRole").value = bot.role || "general";
  $("#avatarFile").value = ""; draftAvatar = bot.avatar || "";
  updateAvatarPreview(draftAvatar, bot.name); fillModelInput($("#fModel"), bot.model);
  renderGroupOptions(bot.groupId); $("#delBot").style.display = old ? "" : "none";
  $("#dlg").showModal(); $("#fName").focus();
}
$("#newBot").onclick = () => openEditor(null);
$("#editBot").onclick = () => { if (active()) openEditor(activeId); };
$("#cancel").onclick = () => $("#dlg").close();
$("#cancelBottom").onclick = () => $("#dlg").close();
$("#fName").oninput = () => { if (!draftAvatar) updateAvatarPreview("", $("#fName").value); };
$("#avatarFile").onchange = async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  try { draftAvatar = await resizeImage(file, 300); updateAvatarPreview(draftAvatar, $("#fName").value); }
  catch (error) { alert(error.message); }
};
$("#botForm").onsubmit = (event) => {
  event.preventDefault();
  const name = $("#fName").value.trim(), model = $("#fModel").value.trim();
  if (!name || !model) return alert("Enter an AI name and choose a model.");
  if (models.length && !models.includes(model)) return alert("Choose a model from the available model list.");
  const data = { name, model, role: $("#fRole").value || "general", prompt: $("#fPrompt").value.trim(), avatar: draftAvatar, groupId: $("#fGroup").value || null };
  if (editingId) Object.assign(bots.find((bot) => bot.id === editingId), data);
  else { const id = "bot-" + Date.now().toString(36); bots.push({ id, ...data }); activeId = id; }
  activeGroupId = data.groupId || null; save(); $("#dlg").close(); renderAll();
};
$("#delBot").onclick = () => {
  if (!editingId || !confirm("Delete this AI and its private chat?")) return;
  const removed = editingId; bots = bots.filter((bot) => bot.id !== removed);
  delete chats[removed]; delete chats["bot:" + removed]; activeId = null;
  if (activeGroupId) activeId = groupBots(activeGroupId)[0]?.id || null;
  save(); $("#dlg").close(); renderAll();
};

$("#newGroup").onclick = () => { $("#groupName").value = ""; $("#groupDlg").showModal(); };
$("#groupCancel").onclick = () => $("#groupDlg").close();
$("#groupCancelBottom").onclick = () => $("#groupDlg").close();
$("#groupForm").onsubmit = (event) => {
  event.preventDefault();
  const name = $("#groupName").value.trim(); if (!name) return;
  const id = "group-" + Date.now().toString(36); groups.push({ id, name });
  activeGroupId = id; activeId = null; save(); $("#groupDlg").close(); renderAll();
};

function applyBackground(data) {
  document.documentElement.style.setProperty("--wallpaper", data ? 'url("' + data + '")' : "none");
}
$("#settingsBtn").onclick = () => $("#settingsDlg").showModal();
$("#settingsClose").onclick = () => $("#settingsDlg").close();
$("#settingsDone").onclick = () => $("#settingsDlg").close();
$("#bgFile").onchange = async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  try { const image = await resizeImage(file, 1800); store.set("customBackground", image); applyBackground(image); }
  catch (error) { alert(error.message); }
};
$("#clearBg").onclick = () => { store.set("customBackground", ""); $("#bgFile").value = ""; applyBackground(""); };
$("#shareSystemInfo").checked = shareSystemInfo;
$("#shareSystemInfo").onchange = () => { shareSystemInfo = $("#shareSystemInfo").checked; store.set("shareSystemInfo", shareSystemInfo); };

$("#modelSelect").onchange = (event) => {
  const bot = active(); if (!bot) return;
  if (models.length && !models.includes(event.target.value)) return;
  bot.model = event.target.value; save(); renderSidebar();
};
$("#menu").onclick = () => $(".sidebar").classList.toggle("open");
$("#activityToggle").onclick = () => $(".work-panel").classList.toggle("visible");
const input = $("#input");
input.oninput = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; };
input.onkeydown = (event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (!busy) $("#form").requestSubmit(); } };
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && busy) ctl?.abort(); });
$("#form").onsubmit = (event) => {
  event.preventDefault();
  if (busy) return ctl?.abort();
  const text = input.value.trim(); if (!text) return;
  input.value = ""; input.style.height = "auto"; send(text);
};

function openKey(message) {
  $("#keyErr").textContent = message || ""; $("#fKey").value = ""; $("#keyDlg").showModal();
}
$("#keyBtn").onclick = () => openKey("");
$("#keyCancel").onclick = () => $("#keyDlg").close();
$("#keyCancelBottom").onclick = () => $("#keyDlg").close();
$("#keyForm").onsubmit = async () => {
  const key = $("#fKey").value.trim(); if (!key) return;
  const response = await fetch("/api/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
  if (!response.ok) { const data = await response.json().catch(() => ({})); $("#keyErr").textContent = data.error || "Could not save the key."; return; }
  $("#keyDlg").close(); loadModels();
};
async function loadModels() {
  try {
    const response = await fetch("/api/models"), data = await response.json();
    if (!response.ok) { const error = new Error(data.error); error.needsKey = data.needsKey; throw error; }
    models = data.models || [];
    const first = models[0] || "";
    bots.forEach((bot) => { if (!bot.model || !models.includes(bot.model)) bot.model = first; });
    save(); fillModelInput($("#modelSelect"), active()?.model || first); renderAll();
  } catch (error) {
    renderAll();
    if (error.needsKey) openKey(error.message);
    else addMsg("assistant", "Couldn't load models: " + error.message, { error: true });
  }
}
function enterApp(user) {
  $("#login").style.display = "none"; document.body.classList.add("in-app");
  if (!started) { started = true; loadModels(); loadSystemInfo(); }
  window.xanarWindow?.enterApp?.();
}
function showLogin() {
  const account = store.get("acct", null);
  $("#login").style.display = "flex"; $("#firstRun").hidden = !!account;
  $("#lUser").value = account ? account.user : ""; $("#lPass").value = ""; $("#lErr").textContent = "";
  (account ? $("#lPass") : $("#lUser")).focus();
}
$("#eye").onclick = () => { const password = $("#lPass"); password.type = password.type === "password" ? "text" : "password"; };
const encoder = new TextEncoder();
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 150000 }, key, 256);
  return toBase64(new Uint8Array(bits));
}
$("#loginForm").onsubmit = async (event) => {
  event.preventDefault();
  const user = $("#lUser").value.trim(), password = $("#lPass").value;
  if (!user || !password) return $("#lErr").textContent = "Enter a username and password.";
  let account = store.get("acct", null);
  if (!account) {
    if (password.length < 4) return $("#lErr").textContent = "Password must be at least 4 characters.";
    const salt = crypto.getRandomValues(new Uint8Array(16));
    account = { user, salt: toBase64(salt), hash: await hashPassword(password, salt) }; store.set("acct", account);
  } else if (user !== account.user || await hashPassword(password, fromBase64(account.salt)) !== account.hash) {
    return $("#lErr").textContent = "Wrong username or password.";
  }
  enterApp(account.user);
};
$("#winMin").onclick = () => window.xanarWindow?.minimize?.();
$("#winMax").onclick = () => window.xanarWindow?.toggleMaximize?.();
$("#winClose").onclick = () => window.xanarWindow?.close?.();

renderAll();
applyBackground(store.get("customBackground", ""));
const savedAccount = store.get("acct", null);
if (savedAccount) enterApp(savedAccount.user); else showLogin();
