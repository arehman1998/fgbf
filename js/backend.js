// Preview of the new backend, on only when the address has ?backend=1 (js/config.js). The site keeps calling its owner
// web app; this answers those calls from the backend instead, in the same shapes. Owners sign in with Google.
// The database checks every change; this only asks and renames. Add &league=test to try moves in the Test league.
(function () {
  var C = window.FGBF_CONFIG;
  if (!C || !C.backend) return;
  var client = null, loading = null;

  function db() {
    if (client) return Promise.resolve(client);
    loading = loading || new Promise(function (ok, bad) {
      var s = document.createElement("script");
      s.src = "js/vendor/supabase-2.121.0.js";
      s.onload = function () { client = window.supabase.createClient(C.backend.url, C.backend.key, { auth: { flowType: "pkce" } }); ok(client); };
      s.onerror = function () { loading = null; bad(new Error("Sign-in didn't load.")); };
      document.head.appendChild(s);
    });
    return loading;
  }
  async function ask(query) {
    var r = await query;
    if (r.error) throw new Error(r.error.message);
    return r.data;
  }
  async function from(table, columns, filters) {
    var q = (await db()).from(table).select(columns);
    Object.keys(filters || {}).forEach(function (k) { q = q.eq(k, filters[k]); });
    return ask(q);
  }
  async function rpc(fn, args) { return ask((await db()).rpc(fn, args)); }

  // A claim, pickup, trade or vote. The database keeps the answer under the request's id, so asking again after a lost reply
  // gets the same answer and never does it twice. An error with a code came from the database: a real no.
  async function move(me, action, args, id) {
    var sb = await db(), sent = { team: me.id, request_id: id || crypto.randomUUID(), action: action, args: args }, r;
    for (var i = 0; i < 2; i++) {
      r = await sb.rpc("make_move", sent);
      if (!r.error) return r.data;
      if (r.error.code) throw new Error(r.error.message);
    }
    throw Object.assign(new Error("Request unconfirmed. Reload and check before retrying."), { uncertain: true });
  }

  // The signed-in owner's team, or null. The site's team id is the owner name in lower case; `uuid` and `id` translate.
  async function mine() {
    var sb = await db(), session = (await sb.auth.getSession()).data.session;
    if (!session) return null;
    var leagues = await from("league", "id", { id: C.backend.league });
    if (!leagues.length) return { email: session.user.email };
    var teams = await from("league_team", "id,owner_name,owner_user_id,waiver_spot", { league_id: leagues[0].id });
    var own = teams.find(function (t) { return t.owner_user_id === session.user.id; });
    if (!own) return { email: session.user.email };
    var slug = function (t) { return t.owner_name.toLowerCase(); };
    return {
      team: slug(own), id: own.id, league: leagues[0].id, teams: teams,
      uuid: new Map(teams.map(function (t) { return [slug(t), t.id]; })),
      slug: new Map(teams.map(function (t) { return [t.id, slug(t)]; }))
    };
  }

  async function lineup(me) {
    var res = await Promise.all([
      rpc("lineup_period", { league: me.league }),
      ask((await db()).from("league_period").select("code,starts_on").eq("league_id", me.league).order("starts_on")),
      from("roster_player", "player_id,name", { league_id: me.league, team_id: me.id }),
      from("lineup_slot", "period_code,player_id", { league_id: me.league, team_id: me.id, starter: true })
    ]);
    var open = res[0][0], periods = res[1], slots = res[3];
    var roster = res[2].slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!open) throw new Error("No period is open for lineups.");
    var names = new Map(roster.map(function (r) { return [r.player_id, r.name]; }));
    var of = function (code) { return slots.filter(function (s) { return s.period_code === code; }).map(function (s) { return s.player_id; }); };
    // A team with nothing saved for this period keeps its last starters who are still on its roster.
    var saved = of(open.code), at = periods.findIndex(function (p) { return p.code === open.code; });
    var kept = saved.length ? saved : periods.slice(0, at).reverse().map(function (p) { return of(p.code); }).find(function (x) { return x.length; }) || [];
    var starters = kept.filter(function (id) { return names.has(id); }).map(function (id) { return names.get(id); });
    while (starters.length < 4) starters.push("");
    return {
      code: open.code, name: open.name, ids: new Map(roster.map(function (r) { return [r.name, r.player_id]; })),
      reply: {
        ok: true, period: open.code,
        lineup: { defaults: starters, changes: ["", "", "", ""], eligible: roster.map(function (r) { return r.name; }), savedNote: "" },
        lock: open.locked ? { locked: true, reason: "Lineups are locked for " + open.name + "." } : { locked: false, locksAt: open.locks_at }
      }
    };
  }

  // Everyone the league can roster, and who holds whom: names ↔ ids for moves and trades.
  async function players(me) {
    var res = await Promise.all([
      from("league_player", "player_id,name,role,am,waivers_until", { league_id: me.league }),
      from("roster_player", "team_id,player_id,name", { league_id: me.league })
    ]);
    var all = res[0].slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var held = res[1].slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var name = new Map(all.map(function (p) { return [p.player_id, p.name]; }));
    var id = new Map(all.map(function (p) { return [p.name, p.player_id]; }));
    var rosters = {};
    me.teams.forEach(function (t) { rosters[me.slug.get(t.id)] = []; });
    held.forEach(function (r) { rosters[me.slug.get(r.team_id)].push(r.name); });
    return { all: all, held: new Set(held.map(function (r) { return r.player_id; })), rosters: rosters,
      name: function (n) { return name.get(n) || "Unknown player"; }, id: function (n) { return id.get(n); } };
  }

  async function movesView(me, p) {
    var res = await Promise.all([
      rpc("moves_phase", { league: me.league }),
      from("waiver_claim", "id,period_code,rank,add_id,drop_id,status,note", { league_id: me.league, team_id: me.id }),
      rpc("new_ams", { league: me.league })
    ]);
    var ph = res[0][0], now = Date.now(), open = ph.kind === "claims" || ph.kind === "fa";
    // New AMs have a claim window of their own, also during free agency.
    var ams = new Map(res[2].map(function (a) { return [a.playerId, a]; }));
    var claims = res[1].filter(function (c) { return c.status === "Pending" || (c.period_code === ph.period_code && c.status !== "Cancelled"); })
      .sort(function (a, b) { return (a.status === "Pending" ? 0 : 1) - (b.status === "Pending" ? 0 : 1) || a.rank - b.rank; });
    var order = me.teams.filter(function (t) { return t.waiver_spot; }).sort(function (a, b) { return a.waiver_spot - b.waiver_spot; });
    return {
      phase: { kind: ph.kind, reason: ph.reason, periodId: ph.period_code, name: ph.period_name, claimsFrom: ph.claims_from, claimsTo: ph.claims_to, lockAt: ph.locks_at },
      roster: p.rosters[me.team],
      claims: claims.map(function (c) {
        return { id: String(c.id), rank: c.rank, add: p.name(c.add_id), drop: p.name(c.drop_id), status: c.status, note: c.note, editable: c.status === "Pending" && open };
      }),
      newAm: res[2],
      waiverSpot: order.findIndex(function (t) { return t.id === me.id; }) + 1 || null,
      waiverOrder: order.map(function (t) { return t.owner_name; }),
      available: !open ? [] : p.all.filter(function (x) { return !p.held.has(x.player_id); }).map(function (x) {
        var am = ams.get(x.player_id);
        return { name: x.name, role: x.role, avg: "", pro: "", onWaivers: !!am || ph.kind !== "fa" || Date.parse(x.waivers_until) > now,
          individualClaim: !!am && am.phase === "claim", individualLocked: !!am && am.phase !== "claim", deadline: am ? am.deadline : null };
      })
    };
  }

  async function moves(me, body) {
    var act = body.action;
    if (act === "moves_receipt") {
      var done = body.requestId ? await rpc("move_receipt", { team: me.id, request_id: body.requestId }) : null;
      return done ? { ok: true, msg: done } : { pending: true };
    }
    var p = await players(me);
    if (act === "moves_load") return { ok: true, view: await movesView(me, p) };
    try {
      var msg;
      if (act === "moves_claim") msg = await move(me, "claim", { add: p.id(body.add), drop: p.id(body.drop) }, body.requestId);
      else if (act === "moves_add") msg = await move(me, "add", { add: p.id(body.add), drop: p.id(body.drop) }, body.requestId);
      else if (act === "moves_cancel" || act === "moves_reorder") {
        var ids = body.ids;
        if (act === "moves_cancel") ids = (await movesView(me, p)).claims.filter(function (c) { return c.status === "Pending" && c.id !== body.id; }).map(function (c) { return c.id; });
        msg = await move(me, "claims", { claims: ids.map(Number) }, body.requestId);
        if (act === "moves_cancel") msg = "Claim cancelled.";
      } else return { ok: false, error: "Unknown move." };
      return { ok: true, msg: msg, view: await movesView(me, await players(me)) };
    } catch (e) {
      if (e.uncertain) return { ok: false, uncertain: true, error: e.message };
      return { ok: false, error: e.message, view: await movesView(me, await players(me)) };
    }
  }

  var tradeShape = function (me, p, t) {
    return { id: String(t.id), from: me.slug.get(t.from_team), to: me.slug.get(t.to_team), give: t.gives.map(p.name), get: t.gets.map(p.name),
      status: t.status, proposed: t.proposed_at, ends: t.review_ends, vetoes: t.vetoes, note: t.note || "" };
  };

  async function tradeView(me) {
    var res = await Promise.all([
      players(me),
      rpc("trade_window", { league: me.league }),
      from("trade", "*", { league_id: me.league }),
      rpc("my_vetoes", { league: me.league }),
      from("league_team", "id,eliminated", { league_id: me.league })
    ]);
    var p = res[0], w = res[1][0], rows = res[2].slice().sort(function (a, b) { return b.id - a.id; }), voted = new Set(res[3].map(String));
    var mineOf = function (t) { return t.from_team === me.id || t.to_team === me.id; };
    return {
      window: { open: w.is_open, canAccept: w.is_open, reason: w.reason, cutoff: w.cutoff,
        lockAt: w.cutoff ? new Date(Date.parse(w.cutoff) + 864e5).toISOString() : null },
      eliminated: res[4].filter(function (t) { return t.eliminated; }).map(function (t) { return me.slug.get(t.id); }),
      roster: p.rosters[me.team], rosters: p.rosters,
      offers: rows.filter(function (t) { return t.status === "Proposed" && mineOf(t); }).map(function (t) { return tradeShape(me, p, t); }),
      reviews: rows.filter(function (t) { return t.status === "Under review"; }).map(function (t) {
        return Object.assign(tradeShape(me, p, t), { mine: mineOf(t), voted: voted.has(String(t.id)) });
      })
    };
  }

  async function trade(me, body) {
    var act = body.action;
    if (act === "trade_load") return { ok: true, view: await tradeView(me) };
    try {
      var msg;
      if (act === "trade_propose") {
        var p = await players(me);
        msg = await move(me, "offer", { to: me.uuid.get(body.to), gives: body.give.map(p.id), gets: body.get.map(p.id) }, body.requestId);
      } else if (act === "trade_veto") msg = await move(me, "veto", { trade: Number(body.id) }, body.requestId);
      else if (/^trade_(accept|decline|cancel)$/.test(act)) msg = await move(me, "answer", { trade: Number(body.id), answer: act.slice(6) }, body.requestId);
      else return { ok: false, error: "Unknown trade action." };
      var out = { ok: true, msg: msg, view: await tradeView(me) };
      if (act === "trade_veto") out.vote = (await voteTotals({ id: Number(body.id) }))[0];
      return out;
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  // Vote counts of trades the signed-in owner can see.
  async function voteTotals(filter) {
    var sb = await db();
    if (!(await sb.auth.getSession()).data.session) return [];
    return (await from("trade", "id,status,vetoes", filter))
      .filter(function (t) { return t.status === "Under review" || t.status === "Vetoed"; })
      .map(function (t) { return { id: String(t.id), status: t.status, vetoes: t.vetoes }; });
  }

  async function chat(me, body) {
    if (body.action === "chat_send") {
      try {
        await rpc("send_chat", { league: me.league, to_team: body.to === "league" ? null : me.uuid.get(body.to), body: body.text, request_id: body.requestId });
      } catch (e) { return { ok: false, error: e.message }; }
    }
    var all = await rpc("chat_recent", { league: me.league });
    var rev = String(all.length ? all[all.length - 1].id : 0);
    if (body.action === "chat_load" && body.rev === rev) return { ok: true, view: { rev: rev, unchanged: true } };
    var rooms = { league: [] };
    me.teams.forEach(function (t) { if (t.id !== me.id) rooms[me.slug.get(t.id)] = []; });
    all.forEach(function (m) {
      var room = m.to_team === null ? "league" : me.slug.get(m.from_team === me.id ? m.to_team : m.from_team);
      if (rooms[room]) rooms[room].push({ id: m.id, at: m.sent_at, from: me.slug.get(m.from_team), text: m.body });
    });
    return { ok: true, view: { rev: rev, me: me.team, rooms: rooms } };
  }

  async function looks(me, body) {
    try {
      if (body.action === "team_reset") await rpc("reset_team_look", { team: me.uuid.get(body.target || me.team) });
      else await rpc("set_team_look", { team: me.id, name: body.name, logo: body.logo === undefined ? null : body.logo });
    } catch (e) { return { ok: false, error: e.message }; }
    var view = await rpc("league_looks", { league: me.league });
    return { ok: true, msg: body.action === "team_reset" ? "Back to the default." : "Saved.", view: view };
  }

  async function handle(body) {
    var action = String(body.action || "");
    if (action === "owner_session_logout") { await (await db()).auth.signOut(); return { ok: true, verified: true }; }
    var me = await mine();
    if (!me || !me.team) return { ok: false, error: "Session expired. Sign in again." };
    if (body.team !== me.team) return { ok: false, error: "You can only act for your own team." };
    if (/^moves_/.test(action)) return moves(me, body);
    if (/^trade_/.test(action)) return trade(me, body);
    if (/^chat_/.test(action)) return chat(me, body);
    if (/^team_/.test(action)) return looks(me, body);
    if (action !== "load" && action !== "save") return { ok: false, error: "This isn't connected to the new backend yet. Use the regular site." };
    var now = await lineup(me);
    if (action === "load") return now.reply;
    // The picks belong to the period the page was showing. If another one is open by now, they are not saved to it.
    if (body.period !== now.code) return Object.assign(now.reply, { ok: false, error: "Lineups are now open for " + now.name + ", so nothing was saved. Check your starters and save again." });
    var picks = (body.starters || []).map(function (n) { return now.ids.get(n); });
    try { await rpc("set_lineup", { team: me.id, period: body.period, starters: picks }); }
    catch (e) { return { ok: false, error: e.message }; }
    var after = (await lineup(me)).reply;
    return Object.assign(after, { saved: true, msg: "Lineup saved.", confirmedAt: Date.now() });
  }

  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = String((input && input.url) || input);
    if (url.indexOf(C.lineupUrl) !== 0) return realFetch(input, init);
    var reply = init && init.method === "POST"
      ? handle(JSON.parse(init.body)).catch(function (e) { return { ok: false, error: e.message || "Couldn't reach the new backend." }; })
      : voteTotals().then(function (t) { return { totals: t }; }, function () { return { totals: [] }; });
    return reply.then(function (r) { return new Response(JSON.stringify(r), { headers: { "content-type": "application/json" } }); });
  };

  // Phone alerts: the browser's own push service instead of OneSignal. Its worker has its own folder, so the site's
  // offline worker is untouched.
  var PUSH_KEY = "fgbf-backend-push", pushEl = null, pushOwner = null, pushNote = "", pushBusy = false;
  var saved = function () { try { return localStorage.getItem(PUSH_KEY) || ""; } catch (e) { return ""; } };
  var keep = function (v) { try { v ? localStorage.setItem(PUSH_KEY, v) : localStorage.removeItem(PUSH_KEY); } catch (e) {} };
  var bytes = function (k) { return Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), function (c) { return c.charCodeAt(0); }); };
  var apple = function () { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); };

  async function device() {
    var reg = await navigator.serviceWorker.getRegistration("push/backend/");
    return reg && /push\/backend\/$/.test(reg.scope) ? reg.pushManager.getSubscription() : null;
  }
  async function turnOn() {
    if (await Notification.requestPermission() !== "granted") throw new Error("Notifications were not allowed.");
    var key = await rpc("push_public_key");
    if (!key) throw new Error("Alerts are not switched on for the server yet.");
    var reg = await navigator.serviceWorker.register("push/backend/sw.js" + location.search);
    var worker = reg.installing || reg.waiting;
    if (!reg.active && worker) await new Promise(function (ok) {
      worker.addEventListener("statechange", function () { if (worker.state === "activated") ok(); });
    });
    var sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    var keys = sub.toJSON().keys;
    await rpc("push_register", { endpoint: sub.endpoint, p256dh: keys.p256dh, auth: keys.auth });
  }
  async function turnOff() {
    var sub = await device();
    if (sub) { await rpc("push_unregister", { endpoint: sub.endpoint }); await sub.unsubscribe(); }
  }

  async function pushDraw() {
    var el = pushEl;
    if (!el || !el.isConnected) return;
    var o = pushOwner && pushOwner(), supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    var head = '<div class="mhead"><h3>Push notifications</h3></div><p class="fine">Chat, lineup lock, trade, waiver and result alerts. An alert never includes a message or any names.</p>';
    var note = "", buttons = [];
    if (apple() && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches) note = "On iPhone or iPad (iOS 16.4+), add FGBF to your Home Screen from Safari, then open it from there and turn alerts on.";
    else if (!supported) note = "This browser can't receive alerts. Try Chrome, or Safari from the Home Screen.";
    else if (!o || !o.ready) note = "Sign in first to connect this device to your team.";
    else {
      var sub = null, on = false;
      try { sub = await device(); on = !!sub && Notification.permission === "granted" && await rpc("push_registered", { endpoint: sub.endpoint }); } catch (e) { pushNote = e.message; }
      keep(on ? o.team : "");
      note = on ? "Alerts are on for this device." : Notification.permission === "denied" ? "Notifications are blocked. Allow them for this site in your phone or browser settings." : "Alerts are off for this device.";
      if (on) buttons = [["Send me a test alert", async function () { await rpc("push_test"); pushNote = "Test sent. It should arrive within a minute."; }],
        ["Turn off notifications", async function () { await turnOff(); keep(""); pushNote = ""; }]];
      else buttons = [["Enable notifications", async function () { await turnOn(); keep(o.team); pushNote = ""; }]];
    }
    if (pushEl !== el) return;
    el.innerHTML = head + '<p class="fine" data-note></p><div class="push-actions"></div><p role="status" class="fine" data-msg></p>';
    el.querySelector("[data-note]").textContent = note;
    el.querySelector("[data-msg]").textContent = pushNote;
    buttons.forEach(function (x) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "btn push-button"; b.textContent = x[0]; b.disabled = pushBusy;
      b.addEventListener("click", async function () {
        pushBusy = true; b.disabled = true;
        try { await x[1](); } catch (e) { pushNote = e.message || "Could not change alerts."; }
        pushBusy = false; pushDraw();
      });
      el.querySelector(".push-actions").appendChild(b);
    });
  }
  // js/push.js (OneSignal) loads after this file; replace it once every script has run.
  document.addEventListener("DOMContentLoaded", function () {
    window.FGBFPush = {
      enrolledFor: function (team) { return saved() === team; },
      mount: function (el, getOwner) { pushEl = el; pushOwner = getOwner; pushDraw(); }
    };
  });

  window.FGBF_BACKEND = {
    mine: mine,
    signIn: async function () {
      var sb = await db();
      await ask(sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname + location.search } }));
    }
  };
})();
