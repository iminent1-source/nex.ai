'use strict';
/* NEX AI frontend. All AI calls go to /api/chat on the server — no keys live here. */
const $ = (s) => document.querySelector(s);

const ICONS = {
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v4"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/>',
  speaker: '<path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a9 9 0 010 14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
};
const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const paint = (root = document) => root.querySelectorAll('[data-i]').forEach((e) => { e.innerHTML = ic(e.dataset.i); });

/* ---------- storage & state ---------- */
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('Storage is full. Delete some chats.'); } },
};
let chats = store.get('nex.chats', []);
let activeId = store.get('nex.active', null);
const S = Object.assign({ theme: 'dark', speak: false, voice: '', rate: 1, lang: 'en-US', custom: '' }, store.get('nex.settings', {}));
let busy = false, ctrl = null, speakingKey = null;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const cur = () => chats.find((c) => c.id === activeId);
const saveChats = () => { store.set('nex.chats', chats); store.set('nex.active', activeId); };
const saveSettings = () => store.set('nex.settings', S);

/* ---------- elements ---------- */
const msgsEl = $('#msgs'), scrollEl = $('#scroll'), input = $('#input'), sendBtn = $('#sendBtn'), micBtn = $('#micBtn');

/* ---------- helpers ---------- */
let toastT;
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2800);
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch {
    const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); } catch { toast('Copy failed.'); document.body.removeChild(a); return false; }
    document.body.removeChild(a);
  }
  return true;
}
function ask({ title, text = '', value = null, ok = 'OK' }) {
  return new Promise((resolve) => {
    const d = $('#dlg'), inp = $('#dlgInput');
    $('#dlgTitle').textContent = title; $('#dlgText').textContent = text; $('#dlgOk').textContent = ok;
    inp.hidden = value === null; inp.value = value ?? '';
    $('#dlgText').hidden = !text;
    d.returnValue = '';
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); d.close('ok'); } };
    d.onclose = () => resolve(d.returnValue === 'ok' ? (value === null ? true : inp.value.trim()) : null);
    d.showModal();
    if (value !== null) { inp.focus(); inp.select(); }
  });
}

/* ---------- safe markdown ---------- */
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function md(src) {
  const stash = [];
  const hold = (h) => `\u0000${stash.push(h) - 1}\u0000`;
  let t = esc(src).replace(/```(\w*)[^\S\n]*\n?([\s\S]*?)(```|$)/g, (m, lang, code) =>
    hold(`<div class="code"><div class="code-head"><span>${lang || 'code'}</span><button class="copy-code" type="button">Copy</button></div><pre><code>${code.replace(/\n$/, '')}</code></pre></div>`));
  t = t.replace(/`([^`\n]+)`/g, (m, c) => hold(`<code>${c}</code>`));
  const inl = (s) => s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of t.split('\n')) {
    let m;
    if ((m = line.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inl(m[1])}</li>`); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inl(m[1])}</li>`); }
    else if ((m = line.match(/^(#{1,4})\s+(.*)/))) { close(); const n = m[1].length + 1; out.push(`<h${n}>${inl(m[2])}</h${n}>`); }
    else if (!line.trim()) close();
    else if (/^\u0000\d+\u0000$/.test(line.trim())) { close(); out.push(line.trim()); }
    else { close(); out.push(`<p>${inl(line)}</p>`); }
  }
  close();
  return out.join('').replace(/\u0000(\d+)\u0000/g, (m, i) => stash[i]);
}

/* ---------- theme ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  document.querySelector('meta[name=theme-color]').content = S.theme === 'dark' ? '#050007' : '#fff3f9';
  const icon = S.theme === 'dark' ? 'sun' : 'moon';
  $('#themeIco').innerHTML = ic(icon);
  $('#themeLbl').textContent = S.theme === 'dark' ? 'Light mode' : 'Dark mode';
  $('#themeTop').innerHTML = ic(icon);
  $('#setTheme').value = S.theme;
}
function toggleTheme() { S.theme = S.theme === 'dark' ? 'light' : 'dark'; saveSettings(); applyTheme(); }

/* ---------- navigation ---------- */
const openSide = (o) => { $('#side').classList.toggle('open', o); $('#scrim').classList.toggle('show', o); };
function showView(v) {
  $('#chatView').hidden = v !== 'chat'; $('#settingsView').hidden = v !== 'settings';
  $('#topTitle').textContent = v === 'settings' ? 'Settings' : (cur()?.title || 'New chat');
  openSide(false);
  if (v === 'chat') input.focus({ preventScroll: true });
}

/* ---------- chats ---------- */
function newChat() {
  if (busy) return toast('Wait for the reply to finish, or press stop.');
  chats = chats.filter((c) => c.messages.length || c.id === activeId);
  let c = cur();
  if (!c || c.messages.length) {
    c = { id: uid(), title: 'New chat', messages: [], updated: Date.now() };
    chats.unshift(c); activeId = c.id;
  }
  saveChats(); renderList(); renderMsgs(); showView('chat');
}
function openChat(id) {
  if (busy && id !== activeId) return toast('Wait for the reply to finish, or press stop.');
  activeId = id; chats = chats.filter((c) => c.messages.length || c.id === activeId);
  saveChats(); renderList(); renderMsgs(); showView('chat');
}
function renderList() {
  const el = $('#list'); el.innerHTML = '';
  const sorted = [...chats].sort((a, b) => b.updated - a.updated);
  if (!sorted.length) { el.innerHTML = '<div class="empty">No chats yet.</div>'; return; }
  for (const c of sorted) {
    const d = document.createElement('div');
    d.className = 'item' + (c.id === activeId ? ' active' : '');
    d.dataset.id = c.id; d.tabIndex = 0;
    d.innerHTML = `<span></span><button data-act="rename" aria-label="Rename chat" title="Rename">${ic('edit')}</button><button class="del" data-act="delete" aria-label="Delete chat" title="Delete">${ic('trash')}</button>`;
    d.firstChild.textContent = c.title;
    el.appendChild(d);
  }
}
$('#list').addEventListener('click', async (e) => {
  const item = e.target.closest('.item'); if (!item) return;
  const c = chats.find((x) => x.id === item.dataset.id); if (!c) return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'rename') {
    const v = await ask({ title: 'Rename chat', value: c.title, ok: 'Save' });
    if (v) { c.title = v.slice(0, 80); saveChats(); renderList(); if (c.id === activeId) $('#topTitle').textContent = c.title; }
  } else if (act === 'delete') {
    if (busy && c.id === activeId) return toast('Stop the reply before deleting this chat.');
    if (await ask({ title: 'Delete chat?', text: `“${c.title}” will be permanently deleted.`, ok: 'Delete' })) {
      chats = chats.filter((x) => x.id !== c.id);
      if (c.id === activeId) { activeId = chats[0]?.id ?? null; if (!activeId) { newChat(); return; } }
      saveChats(); renderList(); renderMsgs(); toast('Chat deleted.');
    }
  } else openChat(c.id);
});
$('#list').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.classList.contains('item')) openChat(e.target.dataset.id);
});

/* ---------- rendering messages ---------- */
const SUGGEST = [
  'Explain how neural networks learn, in simple words',
  'Write a Python script that renames files in a folder',
  'Help me plan a 3-day study schedule for exams',
  'Give me 5 creative startup ideas for students',
];
function renderMsgs() {
  const c = cur(); msgsEl.innerHTML = '';
  $('#topTitle').textContent = $('#settingsView').hidden ? (c?.title || 'New chat') : 'Settings';
  if (!c || !c.messages.length) {
    const w = document.createElement('div'); w.className = 'welcome';
    w.innerHTML = `<svg class="logo"><use href="#logo"/></svg><h2>NEX AI</h2><p>Ask anything. Type, or tap the mic and speak.</p><div class="chips"></div>`;
    SUGGEST.forEach((s) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = s; b.onclick = () => send(s); w.querySelector('.chips').appendChild(b); });
    msgsEl.appendChild(w); return;
  }
  c.messages.forEach((m, i) => {
    const d = document.createElement('div');
    d.className = 'msg ' + m.role; d.dataset.i = i; d.dataset.k = c.id + ':' + i;
    d.innerHTML = `<div class="av">${m.role === 'user' ? 'You' : '<svg><use href="#logo"/></svg>'}</div><div class="body"><div class="bubble"></div><div class="acts"><button data-a="copy" aria-label="Copy message" title="Copy">${ic('copy')}</button>${m.role === 'assistant' ? `<button data-a="speak" aria-label="Read aloud" title="Read aloud">${ic('speaker')}</button>` : ''}</div></div>`;
    const b = d.querySelector('.bubble');
    if (m.role === 'user') b.textContent = m.content;
    else if (!m.content && busy) b.innerHTML = '<span class="dots" aria-label="NEX AI is thinking"><i></i><i></i><i></i></span>';
    else b.innerHTML = md(m.content);
    msgsEl.appendChild(d);
  });
  markSpeak(); scrollEl.scrollTop = scrollEl.scrollHeight;
}
function paintLast(c) {
  if (c.id !== activeId) return;
  const b = msgsEl.lastElementChild?.querySelector('.bubble'); if (!b) return;
  const near = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight < 140;
  b.innerHTML = md(c.messages[c.messages.length - 1].content);
  if (near) scrollEl.scrollTop = scrollEl.scrollHeight;
}
msgsEl.addEventListener('click', async (e) => {
  const code = e.target.closest('.copy-code');
  if (code) { if (await copyText(code.closest('.code').querySelector('code').textContent)) { code.textContent = 'Copied'; setTimeout(() => (code.textContent = 'Copy'), 1500); } return; }
  const btn = e.target.closest('[data-a]'); if (!btn) return;
  const msg = btn.closest('.msg'), m = cur()?.messages[+msg.dataset.i]; if (!m) return;
  if (btn.dataset.a === 'copy') {
    if (await copyText(m.content)) { btn.innerHTML = ic('check'); toast('Copied to clipboard.'); setTimeout(() => (btn.innerHTML = ic('copy')), 1500); }
  } else speak(m.content, msg.dataset.k);
});

/* ---------- sending ---------- */
function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 180) + 'px'; }
function setBusy() {
  sendBtn.innerHTML = ic(busy ? 'stop' : 'send');
  sendBtn.classList.toggle('stop', busy);
  sendBtn.setAttribute('aria-label', busy ? 'Stop generating' : 'Send message');
  sendBtn.title = busy ? 'Stop' : 'Send';
}
async function send(text) {
  text = (typeof text === 'string' ? text : input.value).trim();
  if (!text || busy) return;
  if (listening) rec.stop();
  stopSpeak();
  let c = cur(); if (!c) { newChat(); c = cur(); }
  if ($('#chatView').hidden) showView('chat');
  c.messages.push({ role: 'user', content: text });
  if (c.messages.length === 1) c.title = text.length > 42 ? text.slice(0, 42) + '…' : text;
  const a = { role: 'assistant', content: '' };
  c.messages.push(a); c.updated = Date.now();
  input.value = ''; grow(); busy = true; setBusy();
  saveChats(); renderList(); renderMsgs();
  ctrl = new AbortController();
  let failed = false;
  try {
    const r = await fetch('/api/chat', {
      method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: c.messages.slice(0, -1), custom: S.custom }),
    });
    if (!r.ok) { let e = `Request failed (${r.status})`; try { e = (await r.json()).error || e; } catch { /* keep default */ } throw new Error(e); }
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) {
        if (!l.startsWith('data:')) continue;
        let j; try { j = JSON.parse(l.slice(5)); } catch { continue; }
        if (j.type === 'content_block_delta' && j.delta?.text) { a.content += j.delta.text; paintLast(c); }
        else if (j.type === 'error') throw new Error(j.error?.message || 'The AI service returned an error.');
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') { failed = true; toast(e.message === 'Failed to fetch' ? 'Cannot reach the NEX AI server. Is it running?' : e.message); }
  }
  busy = false; ctrl = null; setBusy();
  if (!a.content) { // nothing came back: undo so the user can retry
    c.messages.pop();
    if (failed) { c.messages.pop(); input.value = text; grow(); if (!c.messages.length) c.title = 'New chat'; }
  }
  c.updated = Date.now(); saveChats(); renderList();
  if (c.id === activeId) renderMsgs();
  if (a.content && S.speak && c.id === activeId) speak(a.content, c.id + ':' + (c.messages.length - 1));
}
sendBtn.onclick = () => (busy ? ctrl?.abort() : send());
input.addEventListener('input', grow);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
});

/* ---------- voice output ---------- */
const synth = window.speechSynthesis;
const speakable = (t) => t.replace(/```[\s\S]*?```/g, ' (code block) ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_#`>]/g, '');
function markSpeak() {
  document.querySelectorAll('[data-a=speak]').forEach((b) => b.classList.toggle('on', speakingKey !== null && b.closest('.msg').dataset.k === speakingKey));
}
function stopSpeak() { speakingKey = null; if (synth) synth.cancel(); markSpeak(); }
function speak(text, key) {
  if (!synth) return toast('Voice output is not supported in this browser.');
  if (speakingKey === key && key) return stopSpeak();
  synth.cancel();
  const parts = (speakable(text).match(/[^.!?\n]+[.!?]*\s*/g) || [text]).reduce((acc, s) => {
    if (acc.length && (acc[acc.length - 1] + s).length < 200) acc[acc.length - 1] += s; else acc.push(s);
    return acc;
  }, []);
  const voice = synth.getVoices().find((v) => v.voiceURI === S.voice);
  speakingKey = key || '_'; markSpeak();
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    u.rate = +S.rate; if (voice) { u.voice = voice; u.lang = voice.lang; }
    if (i === parts.length - 1) u.onend = () => { speakingKey = null; markSpeak(); };
    u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') { speakingKey = null; markSpeak(); } };
    synth.speak(u);
  });
}

/* ---------- voice input ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false;
micBtn.onclick = () => {
  if (!SR) return toast('Voice input is not supported here. Try Chrome, Edge or Safari.');
  if (listening) { rec.stop(); return; }
  stopSpeak();
  rec = new SR(); rec.lang = S.lang; rec.interimResults = true; rec.continuous = false;
  const base = input.value ? input.value.trimEnd() + ' ' : '';
  rec.onresult = (e) => { let t = ''; for (const r of e.results) t += r[0].transcript; input.value = base + t; grow(); };
  rec.onerror = (e) => toast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone blocked. Allow access in your browser settings (needs https or localhost).' : e.error === 'no-speech' ? 'No speech detected. Try again.' : `Voice input error: ${e.error}`);
  rec.onend = () => { listening = false; micBtn.classList.remove('rec'); micBtn.setAttribute('aria-label', 'Voice input'); input.focus({ preventScroll: true }); };
  try { rec.start(); listening = true; micBtn.classList.add('rec'); micBtn.setAttribute('aria-label', 'Stop listening'); toast('Listening…'); }
  catch { toast('Could not start the microphone.'); }
};

/* ---------- settings ---------- */
function fillVoices() {
  if (!synth) return;
  const sel = $('#setVoice'), vs = synth.getVoices();
  sel.innerHTML = '<option value="">Browser default</option>' + vs.map((v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('');
  sel.value = S.voice;
}
function initSettings() {
  $('#setSpeak').checked = S.speak; $('#setRate').value = S.rate; $('#rateOut').textContent = (+S.rate).toFixed(1) + '×';
  $('#setLang').value = S.lang; $('#setCustom').value = S.custom;
  fillVoices(); if (synth) synth.onvoiceschanged = fillVoices;
  $('#setTheme').onchange = (e) => { S.theme = e.target.value; saveSettings(); applyTheme(); };
  $('#setSpeak').onchange = (e) => { S.speak = e.target.checked; saveSettings(); if (!synth && S.speak) toast('Voice output is not supported in this browser.'); };
  $('#setVoice').onchange = (e) => { S.voice = e.target.value; saveSettings(); };
  $('#setRate').oninput = (e) => { S.rate = +e.target.value; $('#rateOut').textContent = S.rate.toFixed(1) + '×'; saveSettings(); };
  $('#setLang').onchange = (e) => { S.lang = e.target.value; saveSettings(); };
  $('#setCustom').oninput = (e) => { S.custom = e.target.value; saveSettings(); };
  $('#testVoice').onclick = () => speak('Hello, I am NEX AI. This is how I sound.', '_test');
  $('#exportBtn').onclick = () => {
    if (!chats.some((c) => c.messages.length)) return toast('No chats to export yet.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(chats, null, 2)], { type: 'application/json' }));
    a.download = 'nex-ai-chats.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#clearAll').onclick = async () => {
    if (busy) return toast('Stop the reply first.');
    if (await ask({ title: 'Delete all chats?', text: 'This permanently removes every conversation in this browser.', ok: 'Delete all' })) {
      chats = []; activeId = null; newChat(); toast('All chats deleted.');
    }
  };
}

/* ---------- init ---------- */
paint();
applyTheme(); setBusy(); initSettings();
$('#newChat').onclick = newChat; $('#newChatTop').onclick = newChat;
$('#openSide').onclick = () => openSide(true); $('#closeSide').onclick = () => openSide(false); $('#scrim').onclick = () => openSide(false);
$('#openSettings').onclick = () => showView('settings'); $('#backBtn').onclick = () => showView('chat');
$('#themeBtn').onclick = toggleTheme; $('#themeTop').onclick = toggleTheme;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') openSide(false); });
if (!cur()) { chats.length ? (activeId = chats[0].id) : newChat(); }
renderList(); renderMsgs(); saveChats();
fetch('/api/status').then((r) => r.json()).then((s) => {
  $('#modelInfo').textContent = `Model: ${s.model}`;
  if (!s.ready) toast('Server has no API key yet. Add ANTHROPIC_API_KEY to .env and restart.');
}).catch(() => toast('Cannot reach the NEX AI server. Start it with: node server.js'));
