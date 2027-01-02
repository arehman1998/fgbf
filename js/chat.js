// League chat and direct messages (feed/Chat.gs). Needs the owner sign-in. Messages are held in memory only, never
// stored on the device; this device remembers just the newest message id read in each conversation.
window.FGBFChat = function (api) {
  const esc = api.esc, FAST = 12000, SLOW = 90000;
  let key = "", S;
  const reset = () => { S = { rooms: null, rev: "", me: "", room: "league", draft: {}, tried: {}, sending: false, error: "", off: false, last: 0, busy: false }; };
  reset();
  // A new or ended session forgets everything the last owner could see.
  function session() {
    const o = api.owner(), k = o && o.ready ? o.token : "";
    if (k !== key) { key = k; reset(); }
    return k ? o : null;
  }
  const $ = s => document.querySelector(s);
  const onScreen = () => !!$("#chat");
  const seenKey = () => "fgbf-chat-seen-" + S.me;
  const seen = () => { try { return JSON.parse(localStorage.getItem(seenKey()) || "{}") || {}; } catch (_) { return {}; } };
  const unreadIn = (room, marks) => ((S.rooms && S.rooms[room]) || []).filter(m => m.from !== S.me && m.id > (marks[room] || 0)).length;
  const unread = () => { if (!session() || !S.rooms) return 0; const marks = seen(); return Object.keys(S.rooms).reduce((n, r) => n + unreadIn(r, marks), 0); };
  function markRead() {
    const list = S.rooms && S.rooms[S.room];
    if (!list || !list.length || document.hidden || !onScreen()) return;
    const marks = seen(); marks[S.room] = Math.max(marks[S.room] || 0, list[list.length - 1].id);
    try { localStorage.setItem(seenKey(), JSON.stringify(marks)); } catch (_) {}
  }

  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

  function roomsHtml() {
    const marks = seen(), ids = ["league", ...api.teams().map(t => t.id).filter(id => id !== S.me)];
    return ids.map(id => {
      const n = id === S.room ? 0 : unreadIn(id, marks);
      return `<a href="#chat/${esc(id)}"${id === S.room ? ' aria-current="page"' : ""}>${id === "league" ? '<span class="crest chat-all" aria-hidden="true">#</span>' : api.crest(id)}<span>${id === "league" ? "League" : api.name(id)}</span>${n ? `<b class="tbadge" aria-label="${n} unread">${n > 9 ? "9+" : n}</b>` : ""}</a>`;
    }).join("");
  }
  function messagesHtml() {
    if (S.off) return `<p class="fine">Chat isn't switched on yet. Ask the commissioner.</p>`;
    if (!S.rooms) return `<p class="fine">${S.error ? "Couldn't load messages yet." : "Loading messages…"}</p>`;
    const list = S.rooms[S.room] || [];
    if (!list.length) return `<p class="fine">${S.room === "league" ? "No league messages yet." : "No messages with " + api.name(S.room) + " yet."}</p>`;
    let last = "";
    return list.map(m => {
      const at = new Date(m.at), good = !isNaN(at), d = good ? day.format(at) : "", head = d !== last ? `<p class="chat-day">${esc(d)}</p>` : "";
      last = d;
      const mine = m.from === S.me;
      return `${head}<div class="chat-msg${mine ? " mine" : ""}">${mine ? "" : api.crest(m.from)}<div><p class="chat-who">${mine ? "You" : api.name(m.from)}${good ? ` <time datetime="${esc(m.at)}">${esc(time.format(at))} ET</time>` : ""}</p><p class="chat-text">${esc(m.text)}</p></div></div>`;
    }).join("");
  }
  // Redraw everything but the box being typed in.
  function update() {
    if (!onScreen()) return;
    const box = $("#chat-msgs"), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60 || box.dataset.room !== S.room;
    markRead();
    const html = messagesHtml();
    if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; if (atEnd) box.scrollTop = box.scrollHeight; }
    box.dataset.room = S.room;
    const rooms = $("#chat-rooms"), chips = roomsHtml();
    if (rooms.dataset.html !== chips) { rooms.innerHTML = chips; rooms.dataset.html = chips; }
    const input = $("#chat-input");
    input.placeholder = S.room === "league" ? "Message the league" : "Message " + (api.plainName(S.room) || "owner");
    input.disabled = S.off;
    $("#chat-send").disabled = S.off || S.sending || !S.rooms;
    $("#chat-send").textContent = S.sending ? "Sending…" : "Send";
    const err = $("#chat-error"); err.textContent = S.error; err.hidden = !S.error;
  }

  async function call(body) {
    const o = session(); if (!o) return null;
    const mine = key, r = await api.post({ ...body, team: o.team, session: o.token });
    if (session() === null || key !== mine) return null;   // signed out or switched while waiting
    if (!r.ok) throw Object.assign(Error(r.error || "Chat is unavailable."), { server: true });
    return r.view;
  }
  function take(view) {
    S.off = false; S.rev = view.rev;
    if (!view.unchanged) { S.rooms = view.rooms; S.me = view.me; }
  }
  async function load() {
    if (!session() || S.busy) return;
    const state = S;
    state.busy = true; state.last = Date.now();
    try {
      const view = await call({ action: "chat_load", rev: state.rooms ? state.rev : undefined });
      if (view) { take(view); S.error = ""; api.changed(); }
    } catch (e) {
      if (state !== S) return;
      if (e.message === "Missing view") S.off = true;   // the script on the server has no chat yet
      else S.error = e.server ? e.message : "Couldn't check for messages. Retrying.";
    } finally { state.busy = false; update(); }
  }
  async function send() {
    const room = S.room, text = (S.draft[room] || "").trim(), state = S;
    if (!text || S.sending || !session()) return;
    // The same text sent again reuses its id, so a lost reply never posts it twice.
    const tried = S.tried[room], requestId = tried && tried.text === text ? tried.id : crypto.randomUUID();
    S.tried[room] = { text, id: requestId }; S.sending = true; S.error = ""; update();
    try {
      const view = await call({ action: "chat_send", to: room, text, requestId });
      if (!view) return;
      take(view); delete S.tried[room];
      if ((S.draft[room] || "").trim() === text) { S.draft[room] = ""; if (S.room === room && $("#chat-input")) $("#chat-input").value = ""; }
      api.changed();
    } catch (e) {
      if (state === S) S.error = e.server ? e.message : "Not confirmed. Tap Send again; it won't post twice.";
    } finally {
      state.sending = false; update();
      const box = $("#chat-msgs"); if (box) box.scrollTop = box.scrollHeight;
    }
  }

  function render(room) {
    const o = session();
    if (!o) return `<section class="lineup chat-signin"><h2>Chat</h2><p class="fine">League chat and direct messages are for signed-in owners.</p>${api.signIn()}</section>`;
    S.me = S.me || o.team;
    S.room = room && room !== o.team && api.teams().some(t => t.id === room) ? room : "league";
    // New look: "Signed in as" above the chat; Sign out lives in the account menu.
    return `${api.newLook ? api.signIn() : ""}<section id="chat"><h2 class="vh">Chat</h2><nav id="chat-rooms" aria-label="Conversations"></nav>
      <div id="chat-msgs" role="log" aria-live="polite"></div>
      <p id="chat-error" class="lumsg err" role="alert" hidden></p>
      <form id="chat-form"><textarea id="chat-input" rows="1" maxlength="500" aria-label="Message" enterkeyhint="send">${esc(S.draft[S.room] || "")}</textarea><button id="chat-send" type="submit">Send</button></form>
      <p class="fine">Direct messages are hidden from other owners, but the commissioner can read stored messages. New ones can take about 15 seconds. ${api.alertsOn(o.team) ? "" : '<a href="#alerts">Turn on phone alerts for new messages</a>' + (api.newLook ? "" : " · ")}${api.newLook ? "" : '<button type="button" class="linkbtn" data-owner-out>Sign out</button>'}</p></section>`;
  }
  // Called after render's markup is on the page.
  function open() { update(); const box = $("#chat-msgs"); if (box) box.scrollTop = box.scrollHeight; if (Date.now() - S.last > 3000) load(); }

  function tick() {
    if (document.hidden || !session()) return;
    if (S.off && !onScreen()) return;
    if (Date.now() - S.last >= (onScreen() ? FAST : SLOW)) load();
  }
  document.addEventListener("input", e => { if (e.target.id === "chat-input") S.draft[S.room] = e.target.value; });
  document.addEventListener("keydown", e => {   // Enter sends; Shift+Enter makes a new line.
    if (e.target.id === "chat-input" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  document.addEventListener("submit", e => { if (e.target.id === "chat-form") { e.preventDefault(); send(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { tick(); update(); } });
  setInterval(tick, 3000);
  return { render, open, update, unread, tick, roomOnScreen: () => onScreen() ? S.room : "" };
};
