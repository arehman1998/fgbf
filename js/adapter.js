// The only module that knows where data comes from. Returns one normalized object or throws.
window.FGBF_ADAPTER = (() => {
  const num = v => typeof v === "number" && isFinite(v);
  const ROLES = ["AR/Flex", "SMG", null]; // null = role not set in the sheet (shown as such, never guessed)
  const STATUS = ["provisional", "final"];
  const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // Gold score = the player's pro team still has a series to play. The FGBF Status slate is typed by hand and never
  // drops a match once it's played or a team is out, so recount from Breaking Point itself (live results).
  function liveSeriesLeft(d) {
    const bp = (d.bp || []).filter(m => m.periodId === d.period.id);
    if (!bp.length || !d.lineups) return;
    const mine = pro => bp.filter(m => m.t1 === pro || m.t2 === pro);
    const left = pro => {
      const ms = mine(pro); if (!ms.length) return null;                       // not in Breaking Point: keep the slate count
      const out = ms.some(m => m.w && m.w !== (m.t1 === pro ? 1 : 2) && !m.lnx);  // lost with no loser-bracket match = eliminated
      if (out) return 0;
      const open = ms.filter(m => !m.w).length;
      if (open) return open;
      return bp.some(m => !m.w && (!m.t1 || !m.t2)) ? 1 : 0;                   // alive, next opponent not set yet
    };
    const isOut = pro => mine(pro).some(m => m.w && m.w !== (m.t1 === pro ? 1 : 2) && !m.lnx);
    d.lineups.forEach(l => [...(l.starters || []), ...(l.bench || [])].forEach(p => {
      const n = p.proTeam ? left(p.proTeam) : null; if (n != null) p.seriesLeft = n;
      if (p.proTeam && isOut(p.proTeam)) p.proOut = true;   // pro team knocked out of this event (Breaking Point result)
    }));
  }


  function validate(d) {
    const errs = [];
    if (!d || typeof d !== "object") throw new Error("Feed is not an object");
    if (!d.period || !d.period.id) errs.push("period.id");
    if (!d.updatedAt || isNaN(Date.parse(d.updatedAt))) errs.push("updatedAt");
    if (!Array.isArray(d.teams) || d.teams.length !== 8) errs.push("teams (8)");
    (d.teams || []).forEach((t, i) => {
      if (!t.id || !t.owner) errs.push(`teams[${i}].id/owner`);
      if (!t.record || !num(t.record.w) || !num(t.record.l)) errs.push(`teams[${i}].record`);
    });
    (d.matchups || []).forEach((m, i) => {
      if (!STATUS.includes(m.status)) errs.push(`matchups[${i}].status`);
      if (!m.home?.teamId || !m.away?.teamId) errs.push(`matchups[${i}].teamId`);
      [m.home?.total, m.away?.total].forEach(t => { if (t != null && !num(t)) errs.push(`matchups[${i}].total`); });
    });
    (d.lineups || []).forEach((l, i) => [...(l.starters || []), ...(l.bench || [])].forEach((p, j) => {
      if (!ROLES.includes(p.role ?? null)) errs.push(`lineups[${i}].player[${j}].role`);
      if (p.score != null && !num(p.score)) errs.push(`lineups[${i}].player[${j}].score`);
    }));
    return errs;
  }

  // Give up after a while so a slow or stuck feed falls back instead of leaving the page on "Loading…".
  // An outside signal (the page aborting a request left hanging while the phone was asleep) also stops it.
  async function getJson(url, ms = 60000, outer) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    const stop = () => ctl.abort();
    if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener("abort", stop); }
    let res;
    try { res = await fetch(url, { cache: "no-store", signal: ctl.signal }); }
    catch (e) { throw new Error(outer && outer.aborted ? "Cancelled" : e.name === "AbortError" ? "Feed took longer than " + ms / 1000 + " s" : "Feed unreachable"); }
    finally { clearTimeout(t); if (outer) outer.removeEventListener("abort", stop); }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }
  const withParam = (url, k, v) => url + (url.includes("?") ? "&" : "?") + k + "=" + v;

  // Bracket series in the static list start as TBD; once the sheet's slate (FGBF Status) names the teams for that
  // Breaking Point match, use them.
  const fillTeams = slate => s => { if (s.home && s.away) return s;
    const m = slate.find(x => x.breakingPointMatch && x.breakingPointMatch === s.breakingPointMatch && x.home && x.away);
    return m ? { ...s, home: m.home, away: m.away, homeLogo: `logos/pro/${slug(m.home)}.png`, awayLogo: `logos/pro/${slug(m.away)}.png` } : s; };
  // Live feed + site-side static data → the same shape the snapshot has.
  function merge(d, st) {
    const colors = st.teamColors || {}, dates = (st.periods || {})[d.period.id] || {};
    const period = { ...d.period, start: d.period.start || dates.start, end: d.period.end || dates.end };
    const setup = d.setupPeriods || [];
    let nextPeriod = setup.some(p => p.id === d.period.id) ? upcomingPeriod(setup, d.bp || [], d.period, Date.now()) : d.nextPeriod || null;
    if (nextPeriod && st.nextPeriod && st.nextPeriod.id === nextPeriod.id) nextPeriod = { ...st.nextPeriod, ...nextPeriod };
    const active = new Set([d.period.id, nextPeriod && nextPeriod.id]);
    // Exact times come from the static list (Breaking Point). Series the sheet confirms that aren't in it yet show their date only.
    const known = new Set((st.proSchedule || []).map(s => s.breakingPointMatch).filter(Boolean));
    const extra = (d.slate || []).filter(s => !s.breakingPointMatch || !known.has(s.breakingPointMatch)).map(s => ({
      periodId: s.periodId, date: s.date, start: null, round: "", home: s.home, away: s.away,
      homeLogo: s.home ? `logos/pro/${slug(s.home)}.png` : null, awayLogo: s.away ? `logos/pro/${slug(s.away)}.png` : null,
      breakingPointMatch: s.breakingPointMatch }));
    const listed = new Set([...known, ...extra.map(s => s.breakingPointMatch)].map(String));
    const logo = n => n ? `logos/pro/${slug(n)}.png` : null;
    const fromBp = (d.bp || []).filter(m => !m.w && m.start && active.has(m.periodId) && !listed.has(String(m.id))).map(m => ({
      periodId: m.periodId, start: m.start, round: m.round || "", home: m.t1 || null, away: m.t2 || null,
      homeLogo: logo(m.t1), awayLogo: logo(m.t2), breakingPointMatch: String(m.id) }));
    return { ...d, period, nextPeriod, source: "",
      teams: d.teams.map(t => ({ ...t, color: t.color || colors[t.id] })),
      proSchedule: [...(st.proSchedule || []).map(fillTeams([...(d.bp || []).filter(m => m.t1 && m.t2).map(m => ({ breakingPointMatch: m.id, home: m.t1, away: m.t2 })), ...(d.slate || [])])), ...extra, ...fromBp] };
  }

  // Season Setup rows from the feed: [name, event id, start, end, tab, status]. Draft rows are left out.
  function seasonPeriods(rows) {
    const ymd = /^\d{4}-\d{2}-\d{2}$/;
    return (rows || []).map(r => ({ name: String(r[0] || "").trim(), ev: String(r[1] || "").trim(), start: String(r[2] || "").trim(),
      end: String(r[3] || "").trim(), id: String(r[4] || "").trim(), status: String(r[5] || "").trim() }))
      .filter(p => p.id && p.ev && ymd.test(p.start) && ymd.test(p.end) && p.status.toLowerCase() !== "draft");
  }
  function periodFor(periods, ev, when) {
    const t = new Date(when); if (isNaN(t)) return null;
    const day = t.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const same = periods.filter(p => p.ev === String(ev));
    const hit = same.find(p => p.start <= day && day <= p.end);
    return hit ? hit.id : same.length === 1 ? same[0].id : null;
  }

  // The period owners are preparing for: the active one until its first match starts, then the one after it.
  // Dates come from Season Setup; the lock is that period's first Breaking Point match. If the earliest match we know of
  // starts more than 3 days after the period does, its first match is missing from the list, so no lock time is given.
  function upcomingPeriod(periods, bp, current, now) {
    const i = periods.findIndex(p => p.id === current.id);
    if (i < 0) return null;
    const starts = p => bp.filter(m => m.periodId === p.id && m.start).map(m => Date.parse(m.start)).filter(Number.isFinite);
    const midnight = ymd => { // 12:00 a.m. ET
      const noon = new Date(ymd + "T12:00:00Z");
      const hour = Number(noon.toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }));
      return Date.parse(ymd + "T00:00:00Z") + (12 - hour) * 3600000; };
    const first = p => { const t = Math.min(...starts(p)); return t <= midnight(p.start) + 3 * 86400000 ? t : null; };
    const begun = current.locked || now >= (first(periods[i]) || midnight(periods[i].start));
    const p = periods[begun ? i + 1 : i];
    if (!p) return null;
    const lock = first(p);
    return { id: p.id, label: p.name || p.id, start: p.start, end: p.end, state: p.status, ...(lock ? { lockAt: new Date(lock).toISOString() } : {}) };
  }

  // opts.fresh: ask the feed to re-read the sheet if its kept copy is over a minute old (slower).
  // Without it the feed answers at once with the copy it already has. opts.signal cancels the request.
  // Start network I/O before the renderer and mapping scripts finish loading.
  const initial = window.FGBF_CONFIG;
  const request = (cfg, url, ms, signal) => Promise.all([
    getJson(url, ms, signal), getJson(cfg.staticUrl, 20000, signal).catch(() => ({}))
  ]);
  let early = initial && initial.feedUrl && !document.hidden ? request(initial, initial.feedUrl, 25000) : null;
  if (early) early.catch(() => {}); // load handles rejection once the renderer is ready
  async function load(cfg, opts = {}) {
    let d, bpFromFeed = false, builtAt = null, periods = [];
    if (cfg.feedUrl) {
      const url = opts.fresh ? withParam(cfg.feedUrl, "fresh", "1") : cfg.feedUrl;
      const pending = cfg === initial && !opts.fresh && early;
      if (pending) early = null;
      const [feed, st] = await (pending || request(cfg, url, opts.fresh ? 60000 : 25000, opts.signal));
      builtAt = (feed && feed.raw && feed.raw.builtAt) || null;
      // Raw feed (schema 2): the site maps the sheet ranges itself. Older feeds arrive already mapped.
      // The new backend's feed also arrives mapped, with its period rows and matches under "side".
      const side = feed && (feed.raw || feed.side);
      // Periods from Season Setup (feed), else static.json. A Breaking Point match belongs to the period whose
      // event id matches AND whose dates include the match's ET date (one event can cover several periods).
      const sp = seasonPeriods(side && side.seasonPeriods);
      periods = sp;
      const periodDates = { ...(st.periods || {}) };
      sp.forEach(p => { periodDates[p.id] = { start: p.start, end: p.end }; });
      d = feed && feed.raw && window.FGBF_TOFEED ? window.FGBF_TOFEED({ ...feed.raw, periods: periodDates }) : feed;
      // Breaking Point matches: from the feed when it carries them, else the copy in static.json.
      bpFromFeed = !!(Array.isArray(side?.bp) && side.bp.length);
      const bpRaw = bpFromFeed ? side.bp : (st.bp || []);
      const evp = st.eventPeriods || {};
      if (d) {
        const withPeriod = m => ({ ...m, periodId: (sp.length ? periodFor(sp, m.ev, m.start) : evp[String(m.ev)]) || null });
        d.bp = bpRaw.map(withPeriod);
        d.setupPeriods = sp;
        // Retain finished archive matches when they age out of the feed's recent results window.
        d.eventResults = [...new Map([...(st.bp || []).map(withPeriod), ...d.bp].filter(m => m.w)
          .map(m => [String(m.id), { ...m, periodId: m.periodId || evp[String(m.ev)] || null }])).values()];
      }
      if (d) d.periodNames = Object.fromEntries(sp.filter(p => p.name).map(p => [p.id, p.name]));
      // Pro roster news: Breaking Point transfers (feed, else the copy in static.json) + the optional Player Status tab.
      if (d) { d.transfers = feed && feed.raw && Array.isArray(feed.raw.transfers) ? feed.raw.transfers : (st.transfers || []);
               d.playerStatus = (feed && feed.raw && feed.raw.playerStatus) || []; }
      if (d) liveSeriesLeft(d);
      // Draft board: from the feed once Code.gs sends it, else the copy in static.json (same raw rows).
      if (d && window.FGBF_DRAFT) d.draft = window.FGBF_DRAFT(feed && feed.raw && Array.isArray(feed.raw.draft) && feed.raw.draft.length ? feed.raw.draft : st.draft);
      const errs = validate(d);
      if (errs.length) { const e = new Error("Missing fields: " + errs.join(", ")); e.updatedAt = d && d.updatedAt; throw e; }
      d = merge(d, st);
    } else {
      const [snapshot, st] = await Promise.all([
        getJson(cfg.snapshotUrl), cfg.staticUrl ? getJson(cfg.staticUrl, 20000, opts.signal).catch(() => ({})) : {}
      ]);
      d = snapshot;
      // Staging and offline snapshots must also expose the archived draft.
      // Preserve a draft already embedded in a snapshot; static data is fallback.
      if (d && !d.draft?.picks?.length && window.FGBF_DRAFT) d.draft = window.FGBF_DRAFT(st?.draft);
      const errs = validate(d);
      if (errs.length) { const e = new Error("Missing fields: " + errs.join(", ")); e.updatedAt = d && d.updatedAt; throw e; }
    }
    return {
      live: !!cfg.feedUrl, bpFromFeed, builtAt,
      season: d.season, period: d.period, nextPeriod: d.nextPeriod || null, updatedAt: d.updatedAt, source: d.source || "",
      teams: d.teams.slice(), // keep Standings 2.0 order
      matchups: d.matchups || [], lineups: d.lineups || [],
      periodNames: d.periodNames || {}, proSchedule: d.proSchedule || [], schedule: d.schedule || [], stats: d.stats || [], breakdown: d.breakdown || {}, results: d.results || [], weeks: d.weeks || [], bp: d.bp || [], transactions: d.transactions || null,
      teamRev: d.teamRev || 0, draft: d.draft || null, trades: d.trades || null, tradeInbox: d.tradeInbox || {}, lineupSaved: d.lineupSaved || null, amPlayers: d.amPlayers || null, waivers: d.waivers || null, newAm: d.newAm || [], periods, transfers: d.transfers || [], playerStatus: d.playerStatus || [],
      eventResults: d.eventResults || d.bp || [],
      estimates: d.estimates && d.estimates.v ? d.estimates : null,
      grades: d.grades && d.grades.v ? d.grades : null,
      allPlay: d.allPlay && d.allPlay.v ? d.allPlay : null
    };
  }
  return { load };
})();
