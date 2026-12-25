// Preview of the new backend, on only when the address has ?backend=1 (js/config.js). The site keeps calling its owner
// web app; this answers those calls from the backend instead, in the same shapes. Owners sign in with Google.
// Lineups only so far: moves, trades, chat, team looks and alerts say they aren't connected.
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

  // The signed-in owner's team in FGBF, or null. The site's team id is the owner name in lower case.
  async function mine() {
    var sb = await db(), session = (await sb.auth.getSession()).data.session;
    if (!session) return null;
    var leagues = await ask(sb.from("league").select("id").eq("name", "FGBF"));
    if (!leagues.length) return { email: session.user.email };
    var teams = await ask(sb.from("league_team").select("id,owner_name").eq("league_id", leagues[0].id).eq("owner_user_id", session.user.id));
    return teams.length ? { team: teams[0].owner_name.toLowerCase(), id: teams[0].id, league: leagues[0].id } : { email: session.user.email };
  }

  async function lineup(me) {
    var sb = await db();
    var res = await Promise.all([
      ask(sb.rpc("lineup_period", { league: me.league })),
      ask(sb.from("league_period").select("code,starts_on").eq("league_id", me.league).order("starts_on")),
      ask(sb.from("roster_player").select("player_id,name").eq("league_id", me.league).eq("team_id", me.id).order("name")),
      ask(sb.from("lineup_slot").select("period_code,player_id").eq("league_id", me.league).eq("team_id", me.id).eq("starter", true))
    ]);
    var open = res[0][0], periods = res[1], roster = res[2], slots = res[3];
    if (!open) throw new Error("No period is open for lineups.");
    var names = new Map(roster.map(function (r) { return [r.player_id, r.name]; }));
    var of = function (code) { return slots.filter(function (s) { return s.period_code === code; }).map(function (s) { return s.player_id; }); };
    // A team with nothing saved for this period keeps its last starters who are still on its roster.
    var saved = of(open.code), at = periods.findIndex(function (p) { return p.code === open.code; });
    var kept = saved.length ? saved : periods.slice(0, at).reverse().map(function (p) { return of(p.code); }).find(function (x) { return x.length; }) || [];
    var starters = kept.filter(function (id) { return names.has(id); }).map(function (id) { return names.get(id); });
    while (starters.length < 4) starters.push("");
    return {
      code: open.code, ids: new Map(roster.map(function (r) { return [r.name, r.player_id]; })),
      reply: {
        ok: true,
        lineup: { defaults: starters, changes: ["", "", "", ""], eligible: roster.map(function (r) { return r.name; }), savedNote: "" },
        lock: open.locked ? { locked: true, reason: "Lineups are locked for " + open.name + "." } : { locked: false, locksAt: open.locks_at }
      }
    };
  }

  async function handle(body) {
    var action = String(body.action || "");
    if (action === "owner_session_logout") { await (await db()).auth.signOut(); return { ok: true, verified: true }; }
    if (action !== "load" && action !== "save") return { ok: false, error: "This isn't connected to the new backend yet. Use the regular site." };
    var me = await mine();
    if (!me || !me.team) return { ok: false, error: "Session expired. Sign in again." };
    if (body.team !== me.team) return { ok: false, error: "You can only set your own lineup." };
    var now = await lineup(me);
    if (action === "load") return now.reply;
    var picks = (body.starters || []).map(function (n) { return now.ids.get(n); });
    var r = await (await db()).rpc("set_lineup", { team: me.id, period: now.code, starters: picks });
    if (r.error) return { ok: false, error: r.error.message };
    var after = (await lineup(me)).reply;
    return Object.assign(after, { saved: true, msg: "Lineup saved.", confirmedAt: Date.now() });
  }

  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = String((input && input.url) || input);
    if (url.indexOf(C.lineupUrl) !== 0) return realFetch(input, init);
    var reply = !init || init.method !== "POST" ? Promise.resolve({ totals: [] }) : handle(JSON.parse(init.body)).catch(function (e) {
      return { ok: false, error: e.message || "Couldn't reach the new backend." };
    });
    return reply.then(function (r) { return new Response(JSON.stringify(r), { headers: { "content-type": "application/json" } }); });
  };

  window.FGBF_BACKEND = {
    mine: mine,
    signIn: async function () {
      var sb = await db();
      await ask(sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname + "?backend=1" } }));
    }
  };
})();
