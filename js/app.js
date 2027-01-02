{
  const C = window.FGBF_CONFIG;
  // The backend preview keeps its saved copies apart, so its scores and looks can never open on the live site.
  const ENV = C.backend ? "-backend-" + C.backend.site : "";
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pts = n => (typeof n === "number" ? n.toFixed(2) : "—");
  // FGBF 2027 → List2.0 C2:I165. Keep the Sheet's rule order and raw score cutoffs.
  const pointBands = [172, 110, 100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 25];
  function pointValue(value) {
    if (!Number.isFinite(value)) return "—";
    const band = value >= 1000 ? "base" : pointBands.find(min => value >= min) ?? (value < 6 ? "low" : 0);
    return `<span class="point-value" data-point-band="${band}">${pts(value)}</span>`;
  }
  const ownerPoints = value => Number.isFinite(value) ? `<span class="owner-points">${pts(value)}</span>` : "—";
  const etTime = iso => new Intl.DateTimeFormat("en-US", { timeZone: C.timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " ET";
  // Date-only strings: show the calendar date as written, no time-zone shift.
  const ymd = (s, o) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", ...o }); };
  const md = s => ymd(s, { month: "short", day: "numeric" });
  const range = (a, b) => { if (!a || !b) return "dates to be confirmed"; const A = md(a), B = md(b); return A.split(" ")[0] === B.split(" ")[0] ? `${A}–${B.split(" ")[1]}` : `${A}–${B}`; };
  // Rank movement comes from the sheet's "Move" column; shown only when the feed has it.
  const moveTag = n => typeof n !== "number" ? "" : n > 0 ? `<span class="mv up" aria-label="up ${n}">▲${n}</span>`
    : n < 0 ? `<span class="mv dn" aria-label="down ${-n}">▼${-n}</span>` : `<span class="mv same" aria-label="no change">–</span>`;
  const record = r => r.t > 0 ? `${r.w}–${r.l}–${r.t}` : `${r.w}–${r.l}`;
  const crest = t => t.logo ? `<img class="crest" src="${esc(t.logo)}" alt="">` : `<span class="crest" style="background:${esc(t.color || "#555")}" aria-hidden="true">${esc(t.owner.slice(0, 2).toUpperCase())}</span>`;
  const tname = t => esc(t.name || t.ownerName || t.owner);
  const oname = t => t.name && t.ownerName ? `<span class="oname">${esc(t.ownerName)}</span>` : "";
  const stk = x => !x || !x.n ? "" : x.type === "W" ? `<span class="stk up" aria-label="won ${x.n} in a row">▲${x.n}W</span>`
    : x.type === "L" ? `<span class="stk dn" aria-label="lost ${x.n} in a row">▼${x.n}L</span>` : `<span class="stk">${x.n}T</span>`;
  const statusBadge = s => `<span class="status ${s === "final" ? "final" : "prov"}">${s === "final" ? "Final" : "Provisional"}</span>`;
  // Where the current period is, from Breaking Point match times and the sheet's own status (display only, nothing is scored here):
  // Upcoming (no pro match started), Live (matches under way or bracket still open), Provisional (all played, awaiting audit), Final.
  function periodPhase() {
    if (!D || !D.period) return "prov";
    if (D.period.status === "final") return "final";
    const pm = (D.bp || []).filter(m => m.periodId === D.period.id && m.start);
    if (!pm.length) return "prov";
    const now = Date.now();
    if (!pm.some(m => Date.parse(m.start) <= now)) return "up";
    return pm.some(m => !m.w) ? "live" : "prov";
  }
  const PHASE = { up: ["up", "Upcoming"], live: ["live", "Live"], prov: ["prov", "Provisional · awaiting audit"], final: ["final", "Final"] };
  const phaseBadge = (s, force) => { const ph = force || (s === "final" ? "final" : periodPhase()), x = PHASE[ph] || PHASE.prov; return `<span class="status ${x[0]}">${x[1]}</span>`; };
  // One word for the period, used in dropdowns and short labels: upcoming, live, provisional, final.
  const phaseWord = () => ({ up: "upcoming", live: "live", prov: "provisional", final: "final" })[periodPhase()] || "provisional";
  // Event not started yet: no score exists, so totals and player scores show "—" (never 0.00).
  const preEvent = () => D && D.period && D.period.status !== "final" && periodPhase() === "up";
  // A weekly row from Standings 2.0 counts as scored only once its event has started.
  const hasPts = w => typeof w.points === "number" && !(w.periodId === D.period.id && preEvent());
  const totalTxt = (m, s) => m && m.status !== "final" && preEvent() ? "—" : pts(s && s.total);
  const totalPoints = (m, s) => ownerPoints(m && m.status !== "final" && preEvent() ? null : s?.total);
  // One set of player states used on every page (display only: Breaking Point match times and results plus the roster-news
  // flags, never the scores). pre = event not started ("—"), up = their pro team hasn't played yet ("Upcoming"), live = their
  // series is under way ("Live"), done = finished series (the sheet's score), out = pro team knocked out ("Finished"),
  // dnq = pro team didn't qualify ("DNQ").
  const LIVE_MS = 5 * 3600e3;  // a series still unresolved 5 h after its start is stale Breaking Point data, not "live"
  function pstate(p) {
    if (!p || !D || !D.period) return { k: "done", played: true };
    if (p.flag && p.flag.kind === "dnq") return { k: "dnq", played: false };
    if (D.period.status === "final") return { k: "done", played: true };
    const pm = (D.bp || []).filter(m => m.periodId === D.period.id && m.start), now = Date.now();
    if (!pm.length || !p.proTeam) return { k: "done", played: true };          // no Breaking Point data: the sheet's score as given
    if (!pm.some(m => Date.parse(m.start) <= now)) return { k: "pre", played: false };
    const pro = p.proTeam, ms = pm.filter(m => m.t1 === pro || m.t2 === pro);
    const fin = ms.filter(m => m.w), played = fin.length > 0 || ms.some(m => !m.w && now - Date.parse(m.start) >= LIVE_MS);
    if (ms.some(m => !m.w && Date.parse(m.start) <= now && now - Date.parse(m.start) < LIVE_MS)) return { k: "live", played };
    if (p.proOut || fin.some(m => m.w !== (m.t1 === pro ? 1 : 2) && !m.lnx)) return { k: "out", played: true };
    if (played) return { k: "done", played: true };
    if (ms.length || pm.some(m => !m.w && (!m.t1 || !m.t2))) return { k: "up", played: false };
    return { k: "dnq", played: false };
  }
  // Score as shown: a number only once the player has a finished series; otherwise the state word.
  const pscoreNum = p => { const s = pstate(p); return s.played && s.k !== "dnq" && typeof p.score === "number" ? p.score : null; };
  // main = what sits where the score goes; extra = a state chip beside a real score (Live, Finished).
  function pscoreParts(p) {
    const s = pstate(p), n = pscoreNum(p);
    const chip = (c, w) => `<small class="pst ${c}">${w}</small>`;
    if (s.k === "pre") return { main: `<span class="pnone" title="Event hasn't started">—</span>`, extra: "" };
    if (s.k === "dnq") return { main: chip("dnq", "DNQ"), extra: "" };
    if (s.k === "up") return { main: chip("up", "Upcoming"), extra: "" };
    if (s.k === "live") return n != null ? { main: pointValue(n), extra: chip("live", "Live") } : { main: chip("live", "Live"), extra: "" };
    if (s.k === "out") return { main: pointValue(n), extra: chip("out", "Finished") };
    return { main: pointValue(p.score), extra: "" };
  }
  const pscoreHtml = p => { const x = pscoreParts(p); return x.main + x.extra; };
  const mono = name => esc((name || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase());
  // Scoring-tab opponent codes (e.g. HUNT) → pro team, shown as that team's logo.
  const proSlug = n => String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const oppBadge = code => { const name = (C.proCodes || {})[String(code || "").toUpperCase()];
    return name ? `<img class="pro opp" src="logos/pro/${proSlug(name)}.png" alt="${esc(name)}" title="${esc(name)}">` : esc(code || "?"); };
  const oppName = code => (C.proCodes || {})[String(code || "").toUpperCase()] || "";
  const oppFull = code => opponentLabel(code);
  // Period tab ids (min1.1) → the event name from Season Setup (Kickoff Pro-Am).
  const periodName = id => (C.periodNames || {})[id] || (D && D.periodNames && D.periodNames[id]) || (D && D.period && D.period.id === id && D.period.label) || (D && D.nextPeriod && D.nextPeriod.id === id && D.nextPeriod.label) || id;
  const proBadge = (name, logo) => logo
    ? `<img class="pro" src="${esc(logo)}" alt="" title="${esc(name)}" data-mono="${mono(name)}">`
    : `<span class="pro" title="${esc(name || "Pro team not listed")}" aria-hidden="true">${mono(name)}</span>`;
  // Resolve the actual opponent, not the player's current team. Prefer the bundled
  // CDL/AM crests; new teams may have a logo in the existing feed. Missing logos
  // retain a readable initials badge instead of borrowing another team's crest.
  const opponentName = value => oppName(value) || String(value || "").trim();
  function opponentLabel(value, suppliedLogo) {
    const name = opponentName(value) || "TBD";
    const known = Object.values(C.proCodes || {}).find(n => n.toLowerCase() === name.toLowerCase());
    const label = known || name;
    const same = n => opponentName(n).toLowerCase() === label.toLowerCase();
    let logo = known ? "logos/pro/" + proSlug(known) + ".png" : (D?.teamAssets?.[label.toLowerCase()] || suppliedLogo);
    if (!logo && D) {
      const match = (D.proSchedule || []).find(m => (same(m.home) && m.homeLogo) || (same(m.away) && m.awayLogo));
      if (match) logo = same(match.home) ? match.homeLogo : match.awayLogo;
    }
    return `<span class="oppf event-opponent">${proBadge(label,logo)}<span>${esc(label)}</span></span>`;
  }
  const roleCls = r => r === "SMG" ? "smg" : r === "AR/Flex" ? "ar" : "";
  // Waiver button and links: the site's Moves tab once it's switched on (config movesOn), else the old Google Form.
  const waiverHref = () => C.movesOn ? "#moves" : C.waiverFormUrl;
  const waiverLink = label => C.movesOn ? `<a data-waiver href="#moves">${label}</a>` : `<a data-waiver href="${esc(C.waiverFormUrl)}" target="_blank" rel="noopener">${label} ↗</a>`;

  // Pro-team logos are remote images; if one can't load, show the team's initials instead.
  document.addEventListener("error", e => {
    const img = e.target;
    if (img.tagName === "IMG" && img.classList.contains("pro")) {
      const s = document.createElement("span"); s.className = "pro"; s.title = img.title; s.textContent = img.dataset.mono || ""; img.replaceWith(s);
    }
  }, true);

  document.querySelectorAll("[data-waiver]").forEach(a => { a.href = waiverHref(); if (C.movesOn) { a.removeAttribute("target"); a.removeAttribute("rel"); } });
  $("#league").textContent = C.leagueName;
  $("#league").addEventListener("click", () => window.scrollTo(0, 0));

  let D;
  const team = id => D.teams.find(t => t.id === id);
  const matchOf = id => D.matchups.find(x => x.periodId === D.period.id && (x.home.teamId === id || x.away.teamId === id));

  // Estimates (projections, win chance, margin, power rankings, playoff odds) are worked out by the Apps Script feed
  // (feed/Estimates.gs) and only shown here. The site does no forecasting math. Estimates, never results.
  const EST = () => (D && D.estimates) || null;
  // This period's projection for a team: { proj, oppProj, win (0–1), margin, frozen }, or null.
  const estMatch = id => { const e = EST(); if (!e || e.periodId !== D.period.id) return null;
    const m = (e.matchups || []).find(x => x.home.teamId === id || x.away.teamId === id); if (!m || m.home.win == null || m.away.win == null) return null;
    const home = m.home.teamId === id, me = home ? m.home : m.away, op = home ? m.away : m.home;
    return { proj: me.proj, oppProj: op.proj, win: me.win, margin: home ? m.margin : -m.margin, frozen: m.frozen }; };
  const pct0 = w => Math.round(w * 100);
  const estTag = `<span class="esttag">Estimate</span>`;
  // "ClaudAR by 35.10" from the feed's projected margin.
  const marginText = (e, t, o) => e.margin === 0 ? "Even" : `${e.margin > 0 ? tname(t) : tname(o)} by ${pts(Math.abs(e.margin))}`;
  const projLine = (e, t, o) => !e ? "" : `<div class="projrow est">${estTag}<span>Projected <b>${ownerPoints(e.proj)}</b> – <b>${ownerPoints(e.oppProj)}</b> · ${marginText(e, t, o)}</span>
    <span class="wc"><span class="wcbar"><span style="width:${pct0(e.win)}%"></span></span><span>${tname(t)} ${pct0(e.win)}% · ${tname(o)} ${100 - pct0(e.win)}%</span></span></div>`;
  let schedWeek = {};
  document.addEventListener("click", e => { const b = e.target.closest("[data-sweek]"); if (b) { schedWeek[b.dataset.team] = Number(b.dataset.sweek); route(); } });
  function seasonView(t) {
    const ws = (D.weeks || []).filter(w => w.owner === t.id && typeof w.week === "number").sort((a, b) => a.week - b.week);
    if (!ws.length) return "";
    const cur = (ws.find(w => w.periodId === D.period.id) || {}).week;
    const sel = ws.find(w => w.week === schedWeek[t.id]) || ws.find(w => w.week === cur) || ws[0];
    const res = w => !hasPts(w) ? "" : w.status === "final" ? (w.result === "W" ? "W" : w.result === "L" ? "L" : w.result === "T" ? "T" : "") : (w.result === "W" ? "▲" : w.result === "L" ? "▼" : "");
    const rows = ws.map(w => { const o = team(w.opp); const r = res(w);
      return `<button type="button" class="wkrow" data-sweek="${w.week}" data-team="${esc(t.id)}" aria-pressed="${w === sel}">
        <span class="wkn">Wk ${w.week}</span><span class="wke">${esc(periodName(w.periodId))}</span>
        <span class="wko">${o ? crest(o) : ""}<span>${o ? tname(o) : esc(w.opp)}</span></span>
        <span class="wks">${hasPts(w) ? `<span class="rs ${w.result === "W" ? "w" : w.result === "L" ? "l" : "p"}" title="${w.status === "final" ? "Final" : "Live: provisional, can still change"}">${r}</span><span class="sc2"><b>${ownerPoints(w.points)}</b><span>${ownerPoints(w.against)}</span></span>` : `<span class="up">${w.week === cur && !preEvent() ? PHASE[periodPhase()][1].split(" ·")[0] : "Upcoming"}</span>`}</span></button>`; }).join("");
    // Detail of the chosen week.
    const o = team(sel.opp), played = hasPts(sel);
    let det = `<div class="wkdet"><div class="mhead"><h3>Week ${sel.week} · ${esc(periodName(sel.periodId))}</h3>${played ? statusBadge(sel.status) : `<span class="status up">Upcoming</span>`}</div>
      <div class="sides">${[[t, sel.points], [o, sel.against]].map(([x, v]) => x ? `<div class="side"><a class="sidelink" href="#${esc(x.id)}">${crest(x)}<span class="tn">${tname(x)}</span></a><span class="tot">${played ? ownerPoints(v) : "—"}</span></div>` : "").join('<span class="vs">VS</span>')}</div>`;
    if (played) det += `<p class="fine">${sel.status === "final" ? (sel.result === "W" ? `${tname(t)} won` : sel.result === "L" ? `${tname(t)} lost` : sel.result === "T" ? "Tie" : "") + "." : "Live, provisional totals."}</p>`;
    const se = sel.week === cur && sel.status !== "final" && o ? estMatch(t.id) : null;
    if (se) det += projLine(se, t, o) + `<p class="fine">Projection: based on each side's 4 starters' season averages${se.frozen ? ", frozen at lock" : ""}. An estimate, not a result.</p>`;
    return `<section aria-labelledby="ssh"><div class="mhead"><h2 id="ssh">Season schedule</h2><span class="sub">Tap a week</span></div>${det}</div><div class="wklist">${rows}</div></section>`;
  }

  // Opponent strip (Sleeper-style): series this period for the player's pro team.
  function playedOrb(series, result) {
    const {opp, oppLogo, score} = series;
    const label = `${result ? (result.won ? "Won " : "Lost ") + result.score + " " : ""}vs ${opp || "unknown opponent"}`;
    const title = `${label}${Number.isFinite(score) ? ` · ${pts(score)} fantasy pts` : ""}`;
    return `<span class="ob done${result ? (result.won ? " w" : " l") : ""}" role="img" aria-label="${esc(label)}" title="${esc(title)}">${oppLogo ? `<img src="${esc(oppLogo)}" alt="">` : esc(opp ? mono(opp) : "?")}</span>`;
  }
  // Played = average2.0 series tagged with this period (sheet score). Upcoming = Breaking Point times + the sheet's
  // confirmed slate (FGBF Status). "?" = the team is in a bracket whose later rounds aren't set yet.
  function oppStrip(p) {
    const pro = p.proTeam; if (!pro) return "";
    const st = (D.stats || []).find(x => x.player.toLowerCase() === String(p.player).toLowerCase());
    const played = ((st && st.series) || []).filter(x => x.periodId === D.period.id);
    const now = Date.now(), todayEt = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const fut = x => x.start ? Date.parse(x.start) > now : !!x.date && x.date >= todayEt;
    const per = (D.proSchedule || []).filter(x => x.periodId === D.period.id);
    const mine = per.filter(x => x.home === pro || x.away === pro);
    const up = mine.filter(fut).map(x => { const o = x.home === pro ? x.away : x.home, ol = x.home === pro ? x.awayLogo : x.homeLogo; return { opp: o, logo: ol, start: x.start, date: x.date }; }).filter(x => x.opp);   // no "?" orb for a bracket slot with no opponent yet
    // Series results from Breaking Point: the k-th series vs an opponent this period = the k-th finished BP match between them.
    const bp = (D.bp || []).filter(m => m.periodId === D.period.id).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const done = bp.filter(m => m.w && (m.t1 === pro || m.t2 === pro));
    const seen = {};
    const resOf = x => { const k = seen[x.opp] = (seen[x.opp] || 0) + 1;
      const m = done.filter(m => m.t1 === x.opp || m.t2 === x.opp)[k - 1]; if (!m) return null;
      const me = m.t1 === pro ? 1 : 2; return { won: m.w === me, score: me === 1 ? `${m.s1}–${m.s2}` : `${m.s2}–${m.s1}` }; };
    const out = done.some(m => m.w !== (m.t1 === pro ? 1 : 2) && !m.lnx);  // lost a series with no next match = eliminated
    const tbd = !out && mine.length > 0 && per.some(x => fut(x) && (!x.home || !x.away));
    if (!played.length && !up.length) return "";   // a lone "TBD" says nothing: keep pre-week cards short
    const when = x => x.start ? new Date(x.start).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " ET" : x.date || "";
    const b = [...played.map(x => playedOrb(x, resOf(x))),
      ...up.map(x => `<span class="ob next" title="vs ${esc(x.opp)} · ${esc(when(x))}">${x.logo ? `<img src="${esc(x.logo)}" alt="vs ${esc(x.opp)}, upcoming">` : "?"}</span>`),
      ...(tbd ? [`<span class="ob tbd" title="Bracket opponent not set yet">TBD</span>`] : [])];
    return `<span class="ostrip" aria-label="Series this period">${b.join("")}</span>`;
  }
  // One half of a Sleeper-style paired row. side "r" mirrors the layout for the opponent.
  function pcell(p, bench, side) {
    if (!p) return `<div class="pc empty ${side}"></div>`;
    const r = roleCls(p.role), nm = String(p.player || "");
    return `<div class="pc ${side}${bench ? " bench" : ""}${p.flag ? " flagged" : ""}" data-player="${esc(nm)}" tabindex="0" role="button" aria-label="${esc(nm)}${p.flag ? ", " + esc(p.flag.label) : ""}: how they scored">${portrait(p)}${flagTag(p.flag)}
      <span class="nm ${r}${nm.length >= 9 ? " long xl" : nm.length >= 7 ? " long" : ""}">${esc(nm)}</span><span class="sc${p.seriesLeft > 0 && pscoreNum(p) != null ? " on" : ""}">${pscoreParts(p).main}</span>
      ${pscoreParts(p).extra ? `<span class="tgw">${roleBadge(p, p.role || "No role")}${pscoreParts(p).extra}</span>` : `${roleBadge(p, p.role || "No role")}`}${typeof p.avg === "number" ? `<span class="proj">proj ${pointValue(p.avg)}</span>` : `<span class="proj"></span>`}${oppStrip(p)}</div>`;
  }
  // Roster-news tag: "Benched", "Dropped", … with the full reason on hover and in the player sheet.
  const FLAGWORD = { benched: "Benched", dropped: "Dropped", sub: "Sub", moved: "Moved", dnq: "Didn't qualify", elim: "Knocked out" };
  const flagTag = (f, long) => !f ? "" : `<span class="ptag ${esc(f.kind)}" title="${esc(f.label)} · ${esc(f.source)}${f.date ? ", " + esc(f.date) : ""}">⚠ ${esc(long ? f.label : FLAGWORD[f.kind] || "Out")}</span>`;
  const pairs = (a, b, bench) => { const n = Math.max(a.length, b.length); let h = "";
    for (let i = 0; i < n; i++) h += `<div class="prow">${pcell(a[i], bench, "l")}${pcell(b[i], bench, "r")}</div>`;
    return h; };

  // Head-to-head: every Standings 2.0 week between these two owners. Record counts only weeks the sheet marks Final.
  function h2hView(t, o) {
    const ws = (D.weeks || []).filter(w => w.owner === t.id && w.opp === o.id && typeof w.week === "number").sort((a, b) => a.week - b.week);
    if (!ws.length) return "";
    const fin = ws.filter(w => w.status === "final" && w.result), W = fin.filter(w => w.result === "W").length, L = fin.filter(w => w.result === "L").length, T = fin.filter(w => w.result === "T").length;
    const played = ws.filter(hasPts), next = ws.filter(w => !hasPts(w));
    const row = w => { const live = w.status !== "final"; const r = w.result === "W" ? "w" : w.result === "L" ? "l" : "p";
      return `<li><span class="hwk">Wk ${w.week}</span><span class="hev">${esc(periodName(w.periodId))}</span><span class="hhs"><span class="rs ${r}">${live ? (w.result === "W" ? "▲" : w.result === "L" ? "▼" : "") : esc(w.result)}</span><b>${ownerPoints(w.points)}</b>–${ownerPoints(w.against)}${live ? ` <span class="sub">live</span>` : ""}</span></li>`; };
    return `<section class="h2h" aria-labelledby="h2h"><div class="mhead"><h2 id="h2h">Head-to-head</h2><span class="sub">vs ${tname(o)}</span></div>
      <p class="h2hrec"><b>${W}–${L}${T ? "–" + T : ""}</b> <span class="sub">${fin.length ? "this season, final results only" : "no final results yet this season"}</span></p>
      ${played.length ? `<ul class="h2hl">${played.map(row).join("")}</ul>` : ""}
      ${next.length ? `<p class="fine">Still to play: ${next.map(w => `Wk ${w.week} (${esc(periodName(w.periodId))})`).join(", ")}.</p>` : ""}</section>`;
  }

  // Start/sit helper: a suggestion only. Ranks the roster by season average ("proj", the sheet's forecast input) and
  // sets aside players whose pro team has no series this event. No role rules are applied (none are defined).
  function sitInfo(name) {
    const k = String(canonName(name) || "").toLowerCase();
    const st = (D.stats || []).find(x => x.player.toLowerCase() === k);
    let lp = null; for (const l of D.lineups) { const q = [...l.starters, ...(l.bench || [])].find(p => p.player.toLowerCase() === k); if (q) { lp = q; break; } }
    const avg = lp && typeof lp.avg === "number" ? lp.avg : st && typeof st.avg === "number" ? st.avg : null;
    const playedNow = st ? (st.series || []).filter(x => x.periodId === D.period.id).length : 0;
    const left = lp && typeof lp.seriesLeft === "number" ? lp.seriesLeft : null;
    const games = left == null ? null : left + playedNow;  // null = unknown
    const flag = lp && lp.flag && lp.flag.kind !== "moved" ? lp.flag : null;  // benched/dropped: treat like "no series"
    return { name, avg, left, games: flag ? 0 : games, flag, role: lp ? lp.role : st ? st.role : null };
  }
  function startSit(names, current, title, fold) {
    const all = names.map(sitInfo);
    const ok = all.filter(p => p.games !== 0).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
    const best = [...ok, ...all.filter(p => p.games === 0)].slice(0, 4).map(p => p.name);
    const lc = x => String(x).toLowerCase(), cur = current.map(lc), bl = best.map(lc);
    const outs = current.filter(n => !bl.includes(lc(n))), ins = best.filter(n => !cur.includes(lc(n)));
    const tagFor = p => p.flag ? `<span class="ss no">${esc((FLAGWORD[p.flag.kind] || "out").toLowerCase())}</span>` : p.games === 0 ? `<span class="ss no">no series</span>` : p.left > 0 ? `<span class="ss go">${p.left} left</span>` : "";
    const li = p => { const r = roleCls(p.role); return `<li class="${bl.includes(lc(p.name)) ? "in" : "out"}"><span class="nm ${r}">${playerName(p.name)}</span>${roleBadge(p.name, p.role || "No role")}${tagFor(p)}<b>${pointValue(p.avg)}</b></li>`; };
    const sug = outs.length ? outs.map((o, i) => `Suggested swap: start <b>${playerLabel(ins[i])}</b> instead of <b>${playerLabel(o)}</b>`).join(" · ") : "Your four starters are already the best by season average.";
    const ranked = [...all].sort((a, b) => (bl.includes(lc(b.name)) - bl.includes(lc(a.name))) || ((b.avg ?? -1) - (a.avg ?? -1))).map(li).join("");
    // New look (Lineup screen): the same suggestion and list, in a dashed Estimate box with the list folded away.
    if (fold) return `<div class="fx-sect lu-hh"><h2>${title}</h2><span class="th-estb">Estimate</span></div>
      <div class="lu-help"><p class="sitmsg">${sug}</p>
      <p class="fine">A suggestion, not a rule: best 4 season averages among players whose team plays this event. Matchups, form and roles aren't weighed.</p>
      <details><summary>See all ${all.length} ranked</summary><ol class="sitl">${ranked}</ol></details></div>`;
    return `<div class="sitbox"><h3>${title}</h3>
      <p class="sitmsg">${outs.length ? outs.map((o, i) => `Suggested swap: start <b>${playerLabel(ins[i])}</b> instead of <b>${playerLabel(o)}</b>`).join(" · ") : "Your four starters are already the best by season average."}</p>
      <ol class="sitl">${[...all].sort((a, b) => (bl.includes(lc(b.name)) - bl.includes(lc(a.name))) || ((b.avg ?? -1) - (a.avg ?? -1))).map(li).join("")}</ol>
      <p class="fine">A suggestion, not a rule: best 4 season averages among players whose team plays this event. Matchups, form and roles aren't weighed.</p></div>`;
  }

  // Lineup warnings (2026-12-14): starters who may not score this event (benched, dropped, sub, out, didn't qualify, knocked
  // out), with the best unflagged bench player by season average as a suggested swap. Labels only: the sheet's lineup is
  // official and nothing here moves a player. "Moved" (traded to another pro team) still plays, so it isn't a warning.
  const hurt = n => { const f = flagOfName(n); return f && f.kind !== "moved" ? f : null; };
  function lineupWarn(starters, bench, where) {
    const bad = starters.filter(hurt); if (!bad.length) return "";
    const subs = bench.filter(n => !hurt(n)).map(sitInfo).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
    const locked = D.period.locked && !(D.period.lockAt && Date.parse(D.period.lockAt) > Date.now());
    const li = (n, i) => { const f = hurt(n), sub = subs[i];
      return `<li><b>${playerLabel(n)}</b> ${flagTag(f, true)}${sub ? ` <span class="sub">→ bench option: <b>${playerLabel(sub.name)}</b>${sub.avg != null ? ` (${pointValue(sub.avg)} avg)` : ""}</span>` : ""}</li>`; };
    return `<section class="newsbox luwarn" aria-labelledby="lw-${where}"><h2 id="lw-${where}">⚠ ${bad.length} starter${bad.length > 1 ? "s" : ""} may not score</h2><ul>${bad.map(li).join("")}</ul>
      <p class="fine">${locked ? "Rosters are locked. If a flagged starter plays no maps, the league's auto-sub rule applies." : where === "form" ? "Swap them in your picks below before the lock, or keep them if you know better." : `<a href="#lineup">Swap them before the lock ›</a>`} Flags come from Breaking Point and the commissioner's Player Status tab.</p></section>`;
  }

  // Share card: a 1200×675 PNG of the matchup (good for Discord), drawn on a canvas from what's on screen.
  const loadImg = src => new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  async function shareCard(id) {
    const t = team(id), m = matchOf(id); if (!t || !m) return;
    const mine = m.home.teamId === id ? m.home : m.away, theirs = m.home.teamId === id ? m.away : m.home, o = team(theirs.teamId);
    const W = 1200, H = 675, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
    await (document.fonts && document.fonts.ready);
    const holiday = document.body.classList.contains("xmas");
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, holiday ? "#192e24" : "#142c39"); bg.addColorStop(1, holiday ? "#432330" : "#192c48"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = holiday ? "#edcb83" : "#6ce5bc"; g.fillRect(0, 0, W, 8);
    const font = (w, sz, fam) => `${w} ${sz}px ${fam === "b" ? '"Barlow Condensed",Inter,sans-serif' : "Inter,sans-serif"}`;
    g.textBaseline = "alphabetic"; g.fillStyle = "#a9b5c3"; g.font = font(600, 26); g.textAlign = "left";
    g.fillText(`${C.leagueName} · ${D.period.label}`, 48, 62);
    g.textAlign = "right"; g.fillStyle = m.status === "final" ? "#7ee0a5" : "#ffc857"; g.fillText(m.status === "final" ? "FINAL" : ({ up: "UPCOMING", live: "LIVE", prov: "PROVISIONAL" })[periodPhase()] || "PROVISIONAL", W - 48, 62);
    const crestAt = async (x, cx, cy) => { const img = await loadImg(x.logo); g.save(); g.beginPath(); g.arc(cx, cy, 70, 0, Math.PI * 2); g.closePath(); g.clip();
      if (img) { const s = Math.max(140 / img.width, 140 / img.height); g.drawImage(img, cx - img.width * s / 2, cy - img.height * s / 2, img.width * s, img.height * s); }
      else { g.fillStyle = x.color || "#555"; g.fillRect(cx - 70, cy - 70, 140, 140); g.fillStyle = "#fff"; g.font = font(700, 48); g.textAlign = "center"; g.fillText(x.owner.slice(0, 2).toUpperCase(), cx, cy + 17); }
      g.restore(); };
    const side = async (x, s, cx, align, won) => {
      await crestAt(x, cx, 190);
      g.textAlign = "center"; g.fillStyle = "#fff"; g.font = font(700, 44, "b"); g.fillText(x.name || x.ownerName || x.owner, cx, 310);
      g.fillStyle = "#a9b5c3"; g.font = font(500, 22); g.fillText(`${x.name && x.ownerName ? x.ownerName + " · " : ""}${record(x.record)}`, cx, 342);
      g.fillStyle = "#fff"; g.font = font(700, 110, "b"); g.fillText(totalTxt(m, s), cx, 455);
      if (won) { g.fillStyle = "#a3f6d7"; g.font = font(700, 20); g.fillText(m.status === "final" ? "WINNER" : "LEADING", cx, 483); }
    };
    const lead = m.status === "final" ? m.winnerTeamId : preEvent() ? null : m.leaderTeamId;
    await side(t, mine, 300, "l", lead === t.id); await side(o, theirs, 900, "r", lead === o.id);
    g.fillStyle = "#8494a8"; g.font = font(700, 40, "b"); g.textAlign = "center"; g.fillText("VS", 600, 230);
    // Top 2 starters each side.
    const tops = x => { const l = D.lineups.find(l => l.teamId === x.id && l.periodId === D.period.id); return l ? l.starters.filter(p => pscoreNum(p) != null).sort((a, b) => b.score - a.score).slice(0, 2) : []; };
    g.font = font(600, 24);
    tops(t).forEach((p, i) => { g.textAlign = "center"; g.fillStyle = "#c9d3de"; g.fillText(`${p.player}  ${pts(p.score)}`, 300, 510 + i * 34); });
    tops(o).forEach((p, i) => { g.textAlign = "center"; g.fillStyle = "#c9d3de"; g.fillText(`${p.player}  ${pts(p.score)}`, 900, 510 + i * 34); });
    g.fillStyle = "#2b3a4f"; g.fillRect(48, 600, W - 96, 2);
    g.fillStyle = "#8494a8"; g.font = font(500, 20); g.textAlign = "left"; g.fillText(m.status === "final" ? "Final result" : preEvent() ? "Not started yet" : "Live totals, not a result", 48, 640);
    g.textAlign = "right"; g.fillText(location.host + location.pathname.replace(/index\.html$/, ""), W - 48, 640);
    const blob = await new Promise(r => cv.toBlob(r, "image/png")); if (!blob) return;
    const file = new File([blob], `fgbf-${t.id}-vs-${o.id}.png`, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: `${tname(t)} vs ${tname(o)}` }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-share]"); if (b) shareCard(b.dataset.share); });

  function matchupTabs(id, all, scores = "scores") {
    return `<nav class="subtabs" aria-label="Matchup views">
      <a href="#${esc(id)}" ${all ? "" : 'aria-current="page"'}>Matchup</a>
      <a href="#${esc(scores)}" ${all ? 'aria-current="page"' : ""}>All scores</a></nav>`;
  }

  // The sheet controls publication, including tiebreaks. Show one unfinished period.
  function scoreWeeks() {
    const groups = new Map();
    for (const w of D.weeks || []) {
      if (!w.periodId || !team(w.owner)) continue;
      if (!groups.has(w.periodId)) groups.set(w.periodId, {id:w.periodId, week:w.week, rows:[]});
      groups.get(w.periodId).rows.push(w);
    }
    const current = D.period.id;
    if (!groups.has(current)) {
      const rows = [];
      for (const m of D.matchups.filter(m => m.periodId === current)) {
        for (const [a,b] of [[m.home,m.away],[m.away,m.home]]) {
          rows.push({owner:a.teamId, opp:b.teamId, points:a.total, against:b.total, status:m.status,
            result:m.tie ? "T" : m.winnerTeamId ? (m.winnerTeamId === a.teamId ? "W" : "L") : null});
        }
      }
      groups.set(current, {id:current, rows});
    }
    const list = [...groups.values()].sort((a,b) => a.week - b.week);
    for (const g of list) g.final = g.rows.length ? g.rows.every(r => r.status === "final") : D.period.status === "final";
    const active = groups.get(current);
    const open = active.final ? list.slice(list.indexOf(active)+1).find(g => !g.final) : active;
    return [open, ...list.filter(g => g.final).reverse()].filter(Boolean);
  }

  function weeklyGames(group, me) {
    const seen = new Set(), games = [];
    for (const row of group.rows) {
      if (!team(row.owner) || !team(row.opp)) continue;
      const key = [row.owner,row.opp].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      if (row.owner === me || row.opp === me) games.unshift(group.rows.find(r => r.owner === me && r.opp === row.owner) || row);
      else games.push(row);
    }
    return games;
  }
  const allMatchups = (group, me) => weeklyGames(group, me).map(row => matchupBoard(group,row,true)).join("");

  // PC "All scores" (mockup B, picked 2026-12-24): all four matchups open on one screen, starters only. Finished values only.
  function scoreGrid(g, me) {
    const phase = matchupPhase(g), up = phase === "up", now = g.id === D.period.id && !g.final;
    let preview = false;
    const cell = (p, id, right) => {
      if (!p) return `<span class="d-pl${right ? " d-r" : ""}"></span>`;
      const {base, st, score} = matchupPlayerInfo(g, p);
      const avg = Number.isFinite(st?.avg) ? pointValue(st.avg) : "—";
      const value = up ? avg : now ? pscoreHtml(base) : pointValue(score);
      return `<button type="button" class="d-pl${right ? " d-r" : ""}" data-player="${esc(base.player)}" data-match-period="${esc(g.id)}" data-match-owner="${esc(id)}">${portrait(base)}<span class="d-who"><b class="nm ${roleCls(base.role)}">${esc(base.player)}</b>${roleBadge(base, base.role || "Role not set")}</span><strong>${value}</strong></button>`;
    };
    const tiles = weeklyGames(g, me).map(row => {
      const a = team(row.owner), b = team(row.opp), other = g.rows.find(r => r.owner === b.id && r.opp === a.id);
      const left = matchupLineup(g, a.id), right = matchupLineup(g, b.id);
      preview = preview || !!(left?.preview || right?.preview);
      const l = left?.starters || [], r = right?.starters || [];
      const est = now ? estMatch(a.id) : null;
      const pa = up ? null : row.points, pb = up ? null : other?.points ?? row.against;
      const winner = g.final && row.result === "W" ? a : g.final && row.result === "L" ? b : null;
      const close = winner && Number.isFinite(pa) && Number.isFinite(pb) && pa.toFixed(2) === pb.toFixed(2);
      const result = winner ? `${tname(winner)} won${close ? " · decided on unrounded score" : ""}` : g.final && row.result === "T" ? "Tie" : "";
      return `<section class="d-tile"><div class="d-head">${crest(a)}<h3>${tname(a)}</h3><b class="d-tot">${ownerPoints(pa)}</b>${phaseBadge(g.final ? "final" : "provisional", phase)}<b class="d-tot">${ownerPoints(pb)}</b><h3>${tname(b)}</h3>${crest(b)}</div>
        ${l.length || r.length ? Array.from({length: Math.max(l.length, r.length)}, (_, i) => `<div class="d-line">${cell(l[i], a.id)}${cell(r[i], b.id, true)}</div>`).join("") : '<p class="empty">Lineups have not been published for this period.</p>'}
        <div class="d-foot"><span>${est ? `Win estimate ${pct0(est.win)}–${pct0(1 - est.win)}%` : result}</span><a href="#${esc(matchupRoute(g, a.id))}">Full matchup and bench ›</a></div></section>`;
    }).join("");
    if (!tiles) return "";
    return `<div class="d-only d-scores"><h2>Game day · ${esc(periodName(g.id))}</h2><p class="d-sub">${up ? "All matchups on one screen · season averages until play starts" : "All matchups on one screen · starters only"}${preview ? " · current roster preview, future starters are not locked" : ""}</p><div class="d-grid">${tiles}</div>${proGrid(g)}</div>`;
  }

  function scoresView(key) {
    const weeks = matchupPeriods(), me = myTeam();
    const link = g => g.id === D.period.id ? "scores" : "scores/" + encodeURIComponent(g.id);
    const selected = weeks.find(g => link(g) === key) || weeks.find(g => g.id === D.period.id);
    const current = selected.id === D.period.id;
    const upcoming = matchupPhase(selected) === "up";
    const label = g => PHASE[matchupPhase(g)][1];
    const rowsOwner = selected.rows.find(r => r.owner === me)?.owner || selected.rows[0]?.owner;
    // Same period bar as the Matchup page: arrows either side, dates underneath.
    $("#picker").innerHTML = matchupTabs(matchupRoute(selected, rowsOwner || me || D.teams[0].id), true, link(selected)) + periodSelector(weeks, selected, link);
    const rows = selected.rows.slice();
    if (!upcoming) rows.sort((a,b) => (b.points ?? -Infinity) - (a.points ?? -Infinity));
    const body = rows.map(r => {
      const t = team(r.owner), opp = team(r.opp);
      if (!t) return "";
      const rank = upcoming || r.points == null ? "" : rows.findIndex(x => x.points === r.points)+1;
      const result = selected.final && ["W","L","T"].includes(r.result) ? r.result : "";
      const name = `${crest(t)}<span>${tname(t)}</span>`;
      return `<tr class="${r.owner === me ? "mine" : ""}">
        <td>${rank}</td><td><a class="tcell" href="#${esc(matchupRoute(selected,t.id))}">${name}</a></td>
        <td class="num"><b>${upcoming ? "—" : ownerPoints(r.points)}</b></td>
        <td>${opp ? tname(opp) : "TBD"}<small>${upcoming ? "" : ownerPoints(r.against)}</small></td>
        <td data-result="${result}">${result || "—"}</td></tr>`;
    }).join("");
    return `${scoreGrid(selected, me)}<div class="d-hide"><section aria-labelledby="weekly-heading"><div class="mhead"><h2 id="weekly-heading">${esc(periodName(selected.id))}</h2><span class="sub">${label(selected)}</span></div>
      ${body ? `<table class="weekly-board" aria-label="All team scores"><thead><tr><th>#</th><th>Team</th><th class="num">Points</th><th>Opp.</th><th aria-label="Result">W/L</th></tr></thead><tbody>${body}</tbody></table>` : '<p class="empty">Pairings haven’t been posted yet.</p>'}
      ${!current ? '<a class="sub" href="#scores">Back to current week</a>' : ""}</section>${allMatchups(selected,me)}</div>`;
  }

  const pastRoute = (g, id) => "match/" + encodeURIComponent(g.id) + "/" + id;
  function matchupWeeks(id, selected) {
    const choices = scoreWeeks().filter(g => g.final || g.id === D.period.id).map(g => {
      const target = g.id === D.period.id ? id : pastRoute(g, g.rows.some(r => r.owner === id) ? id : g.rows[0]?.owner);
      return [target, esc(`${g.week != null ? "W" + g.week + " · " : ""}${periodName(g.id)} · ${g.final ? "Final" : preEvent() ? "Upcoming" : "Current"}`)];
    });
    return routeMenu("Week", choices, selected);
  }

  function pastMatchup(key) {
    const group = scoreWeeks().find(g => g.final && key.startsWith(pastRoute(g,"")));
    if (!group) return scoresView("scores");
    const row = group.rows.find(r => pastRoute(group,r.owner) === key);
    if (!row || !team(row.opp)) return scoresView("scores/" + encodeURIComponent(group.id));
    const a = team(row.owner);
    const options = group.rows.filter(r => team(r.opp)).map(r =>
      [pastRoute(group,r.owner), tname(team(r.owner)) + " vs " + tname(team(r.opp))]);
    $("#picker").innerHTML = matchupTabs(key,false,"scores/" + encodeURIComponent(group.id)) +
      matchupWeeks(a.id,key) + routeMenu("Matchup",options,key);
    return matchupBoard(group,row,false);
  }

  // FGBF 2027 min1.1 predates the archive. R1:Z12 holds the final four
  // starters. The last two are the Kickoff bench, scored from B2:L23.
  const kickoff2027 = {
    tan: [["Shotzzy",63.56212121212121],["Cellium",82.28912280701753],["CleanX",85.86217391304348],["Snoopy",59.614393939393935],["Nejra",74.31025641025641],["Craze",81.58166666666666]],
    lij: [["Decieves",85.25882352941176],["O4",89.64183006535947],["Super",74.81287878787879],["Sib",64.88912280701754],["Teej",67.58568306010929],["Flames",63.56]],
    roho: [["Mercules",80.90454545454546],["Abezy",79.0990909090909],["Drazah",73.75895424836601],["Envoy",74.31227272727273],["Owake",50.32564102564102],["Gwinn",80.41000000000001]],
    ar: [["Simp",85.54761904761905],["Ethan",83.19434782608695],["Kremp",63.63859649122807],["Reeal",78.96060606060607],["Iconz",85.67471264367816],["Skyz",57.13974358974359]],
    shah: [["Renkor",80.18231884057971],["Kips",63.014347826086954],["Alluka",73.84666666666666],["Estreal",72.15701754385965],["Nastie",67.79210526315791],["Swooty",55.71458333333334]],
    chin: [["Hydra",97.51333333333334],["Lurqxx",96.52843137254902],["Huke",75.18636363636364],["Abe",63.59009107468123],["Cammy",77.50882352941177],["KB",42.175]],
    ilya: [["Scrap",92.00904761904762],["Dashy",76.02575757575757],["Pred",62.502941176470586],["DK",66.83977272727273],["Manny",33.1],["Nemi",67.326875]],
    huq: [["Abuzah",79.12967320261437],["Ghosty",74.75590909090909],["Kismet",89.35824561403508],["Neptune",86.7921052631579],["Mince",63.98708333333333],["Vik",57.223124999999996]],
  };
  function archivedMatchup(group) {
    const live = D.grades?.weeks?.find(w => w.periodId === group.id)?.matchup;
    if (D.season !== 2027 || group.id !== "min1.1") return live;
    const teams = {...live?.teams};
    for (const r of group.rows) {
      const values = kickoff2027[r.owner];
      if (!Array.isArray(values)) continue;
      const players = values.map(([player,score]) => ({player,score}));
      const starters = players.slice(0,4);
      if (pts(starters.reduce((n,p) => n+p.score,0)) !== pts(r.points)) continue;
      const saved = teams[r.owner];
      teams[r.owner] = {
        starters: saved?.starters?.length === 4 ? saved.starters : starters,
        bench: saved?.bench?.length === 2 ? saved.bench : players.slice(4),
        draftBench: r.owner === "chin" && !saved?.bench?.length
      };
    }
    return {...live, teams};
  }

  function matchupBoard(group,row,compact) {
    const a = team(row.owner), b = team(row.opp);
    const other = group.rows.find(r => r.owner === b.id && r.opp === a.id);
    const current = group.id === D.period.id;
    const upcoming = matchupPhase(group) === "up";
    const snapshot = group.final && archivedMatchup(group);
    const live = id => current && D.lineups?.find(l => l.periodId === group.id && l.teamId === id);
    const useLive = current && !snapshot;
    const title = compact ? tname(a) + " vs " + tname(b) : esc(periodName(group.id)) + " matchup";
    const left = useLive ? live(a.id) : snapshot?.teams?.[a.id], right = useLive ? live(b.id) : snapshot?.teams?.[b.id];
    const half = (t,score,result,side) => `<div class="mh ${side}">
      <div class="mhtop">${crest(t)}<span class="lead">${result === "W" ? "Winner" : result === "T" ? "Tie" : ""}</span></div>
      <div class="wbar" aria-hidden="true"><span style="width:${result === "W" ? 100 : 0}%"></span></div>
      <span class="mtot">${upcoming ? "—" : ownerPoints(score)}</span><span class="tn">${tname(t)}</span>
      <span class="rec">${esc(t.ownerName || t.owner || "")}</span></div>`;
    const cards = part => {
      const l = left?.[part] || [], r = right?.[part] || [];
      if (useLive) return l.length || r.length ? `<div class="pgrid">${pairs(l,r,part === "bench")}</div>` : '<p class="empty">Lineup unavailable.</p>';
      const cell = (p,side) => {
        if (!p) return `<div class="pc empty ${side}">Unavailable</div>`;
        const name = canonName(p.player), role = roleOf(name);
        return `<div class="pc ${side}${part === "bench" ? " bench" : ""}" style="cursor:default">${portrait({player:name})}
          <span class="nm ${roleCls(role)}${name.length >= 9 ? " long xl" : name.length >= 7 ? " long" : ""}">${esc(name)}</span>
          <span class="sc">${pointValue(p.score)}</span>${roleBadge(name,role || "—")}<span class="proj">Final</span></div>`;
      };
      if (!l.length && !r.length) return '<p class="empty">Historical lineup unavailable.</p>';
      return '<div class="pgrid">' + Array.from({length:Math.max(l.length,r.length)},(_,i) =>
        `<div class="prow">${cell(l[i],"l")}${cell(r[i],"r")}</div>`).join("") + '</div>';
    };
    const board = `<section class="board sl"><div class="mhead"><h2>${title}</h2>${phaseBadge(group.final ? "final" : "provisional", matchupPhase(group))}</div>
      <div class="mhs">${half(a,row.points,group.final && row.result,"l")}<span class="vs">VS</span>${half(b,other?.points ?? row.against,group.final && other?.result,"r")}</div></section>`;
    if (!current && !group.final) return board;
    const players = `<div class="mhead"><h2>Starters</h2>${group.final ? '<span class="sub">Final event averages</span>' : ""}</div>${cards("starters")}
      <h3 class="bhd">Bench <span class="sub">doesn’t count toward the total</span></h3>${cards("bench")}
      ${useLive ? "" : `<p class="fine">${snapshot ? "Final averages come from this event. Roles and logos reflect current player profiles." : "The final player scores haven’t reached the feed yet."}
      ${left?.draftBench || right?.draftBench ? "Chin’s sixth pick was KB per the draft. Kickoff bench spot unconfirmed." : ""}
      ${snapshot?.rebuilt ? "Bench assignments reconstructed from transaction history." : ""}</p>`}`;
    return board + (compact ? `<details class="fold-players"><summary>Starters and bench</summary><section>${players}</section></details>` : h2hView(a,b) + `<section>${players}</section>`);
  }

  // Matchup navigation uses the whole published fantasy schedule (including future, unscored weeks).
  function matchupPeriods() {
    const byId = new Map();
    const ensure = id => {
      if (!byId.has(id)) byId.set(id, {id, rows:[]});
      return byId.get(id);
    };
    for (const p of [...(D.periods || []), D.nextPeriod, D.period].filter(Boolean)) {
      if (p.id) {const g = ensure(p.id); g.start = p.start || g.start; g.end = p.end || g.end;}
    }
    for (const w of D.weeks || []) {
      if (!w.periodId || !team(w.owner)) continue;
      const g = ensure(w.periodId);
      if (Number.isFinite(w.week)) g.week = w.week;
      g.rows.push(w);
    }
    const active = ensure(D.period.id);
    if (!active.rows.every(r => r.status === "final") || !active.rows.length) {
      const live = (D.matchups || []).filter(m => m.periodId === active.id);
      if (live.length) {
        const rows = new Map(active.rows.map(r => [r.owner,r]));
        for (const m of live) for (const [a,b] of [[m.home,m.away],[m.away,m.home]]) {
          const r = rows.get(a.teamId);
          rows.set(a.teamId, {...r, owner:a.teamId, opp:b.teamId, points:a.total, against:b.total, status:m.status,
            result:m.tie ? "T" : m.winnerTeamId ? (m.winnerTeamId === a.teamId ? "W" : "L") : null});
        }
        active.rows = [...rows.values()];
      }
    }
    const list = [...byId.values()].sort((a,b) => {
      if (Number.isFinite(a.week) && Number.isFinite(b.week) && a.week !== b.week) return a.week-b.week;
      if (a.start && b.start && a.start !== b.start) return a.start.localeCompare(b.start);
      return 0;
    });
    const activeIndex = list.indexOf(active);
    list.forEach((g,i) => {g.future = i > activeIndex;});
    for (const g of list) {
      g.final = g.rows.length > 0 && g.rows.every(r => r.status === "final");
      if (g.id === D.period.id && D.period.status === "final") g.final = true;
    }
    return list;
  }
  const matchupRoute = (g,id) => "match/" + encodeURIComponent(g.id) + "/" + encodeURIComponent(id);
  function matchupSelection(key) {
    const groups = matchupPeriods(), current = groups.find(g => g.id === D.period.id);
    const [,period,owner] = key.split("/");
    const g = key.startsWith("match/") ? groups.find(x => encodeURIComponent(x.id) === period) || current : current;
    const chosen = D.teams.find(t => encodeURIComponent(t.id) === owner)?.id;
    const focus = chosen || (team(key) ? key : myTeam()) || D.teams[0].id;
    const row = g.rows.find(x => x.owner === focus && team(x.opp));
    // A reciprocal row might be absent on an incomplete future schedule.
    const reverse = g.rows.find(x => x.opp === focus && team(x.owner));
    const flipped = r => ({owner:r.opp,opp:r.owner,points:r.against,against:r.points,status:r.status,
      result:r.result === "W" ? "L" : r.result === "L" ? "W" : r.result});
    const pairings = [], seen = new Set();
    const add = r => {
      if (!r || !team(r.owner) || !team(r.opp) || r.owner === r.opp) return;
      const key = [r.owner,r.opp].sort().join("|");
      if (!seen.has(key)) {seen.add(key); pairings.push(r);}
    };
    // Stable carousel order: my matchup first, then the other pairings in league order.
    const mine = myTeam();
    const first = g.rows.find(r => r.owner === mine && team(r.opp));
    const firstReverse = g.rows.find(r => r.opp === mine && team(r.owner));
    add(first || (firstReverse && flipped(firstReverse)));
    for (const t of D.teams) add(g.rows.find(r => r.owner === t.id && team(r.opp)));
    const selected = row || (reverse && flipped(reverse));
    const index = selected ? pairings.findIndex(r => [r.owner,r.opp].includes(selected.owner) && [r.owner,r.opp].includes(selected.opp)) : -1;
    return {groups,g,focus,selected,pairings,index};
  }
  function matchupPhase(g) {
    if (g.final) return "final";
    if (g.id !== D.period.id) return g.future ? "up" : "prov";
    // A known future start is upcoming even if the pro schedule has not been posted.
    if (g.start && g.start > new Date().toLocaleDateString("en-CA",{timeZone:C.timeZone})) return "up";
    return periodPhase();
  }
  function matchupLineup(g, id) {
    if (g.final) {
      const snapshot = archivedMatchup(g)?.teams?.[id];
      if (snapshot) return snapshot;
    }
    const exact = D.lineups.find(l => l.periodId === g.id && l.teamId === id);
    if (exact) return exact;
    if (g.future && !g.final) {
      const current = D.lineups.find(l => l.periodId === D.period.id && l.teamId === id);
      if (current) return {...current, preview:true};
    }
    return null;
  }
  function matchupPlayerInfo(g, p) {
    const name = canonName(p.player), key = name.toLowerCase();
    const st = (D.stats || []).find(s => canonName(s.player).toLowerCase() === key);
    const cdl = window.FGBF_CDL;
    const club = cdl.eventTeam(key, p.proTeam || playerTeamInfo(name)?.name, g.final ? g.end : null, D.transfers, canonName);
    const base = {...p, player:name, role:p.role || st?.role || roleOf(name),
      proTeam:club, proTeamLogo:club ? "logos/pro/" + proSlug(club) + ".png" : null};
    const bd = eventStats(g)[key], series = eventSeries(st,g), phase = matchupPhase(g);
    return {base, st, bd, series, phase, score:phase === "up" ? null : g.id === D.period.id && !g.final ? pscoreNum(base) : p.score ?? bd?.score ?? null};
  }
  function matchupOrbs(g, info) {
    const {base,bd,series,phase} = info, cdl = window.FGBF_CDL;
    const key = cdl.teamKey(base.proTeam);
    const played = phase === "up" ? [] : cdl.playerSeries(series,bd,base.proTeam,cdl.resultsFor(D,g.id),oppName);
    const orbs = played.map(({series,result}) => playedOrb({...series,oppLogo:series.opp ? (D?.teamAssets?.[series.opp.toLowerCase()] || "logos/pro/" + proSlug(series.opp) + ".png") : null},result));
    if (!g.final && key) {
      const bp = (D.bp || []).filter(m => m.periodId === g.id);
      const done = new Set(bp.filter(m => m.w).map(m => String(m.id)));
      const upcoming = new Map();
      const add = (a,b,start,date,id) => {
        const aKey = cdl.teamKey(a), bKey = cdl.teamKey(b);
        if (aKey !== key && bKey !== key) return;
        const opp = aKey === key ? b : a;
        if (!opp || done.has(String(id))) return;
        const now = Date.now();
        if (start && Date.parse(start) <= now && phase !== "up") return;
        if (!start && date && date < new Date().toLocaleDateString("en-CA",{timeZone:C.timeZone}) && phase !== "up") return;
        if (!start && !date) return;
        const k = id ? String(id) : cdl.teamKey(opp) + "|" + (start || date);
        upcoming.set(k,{opp,start,date});
      };
      for (const s of D.proSchedule || []) if (s.periodId === g.id) add(s.home,s.away,s.start,s.date,s.breakingPointMatch);
      for (const m of bp) if (!m.w) add(m.t1,m.t2,m.start,null,m.id);
      for (const s of upcoming.values()) {
        const label = "Upcoming vs " + s.opp + (s.start ? " · " + etTime(s.start) : s.date ? " · " + md(s.date) : "");
        orbs.push(`<span class="ob next" role="img" aria-label="${esc(label)}" title="${esc(label)}"><img src="logos/pro/${esc(proSlug(s.opp))}.png" alt=""></span>`);
      }
    }
    return orbs.length ? `<span class="ostrip mp-orbs" role="group" aria-label="Series this period">${orbs.join("")}</span>` : '<span class="mp-no-series">No series posted</span>';
  }
  // Game day (display only, from Breaking Point match times and results; no scores are read or compared here).
  function starterProgress(starters) {
    let live = 0, left = 0, done = 0;
    for (const p of starters) {
      const k = pstate(p).k;
      if (k === "live") live++; else if (k === "pre" || k === "up" || (k === "done" && p.seriesLeft > 0)) left++; else done++;
    }
    return `<small class="mp-remaining">${[live ? `<b class="gd-n">${live} playing</b>` : "", `${left} to play`, done ? `${done} done` : ""].filter(Boolean).map(x => `<span class="nw">${x}</span>`).join(" · ")}</small>`;
  }
  // The pro series being played now with a starter from this matchup in it, else the next one.
  function gameDayCard(sides) {
    const now = Date.now();
    const starters = sides.flatMap(s => (s.lineup?.starters || []).filter(p => p.proTeam).map(p => ({ ...p, teamId: s.id })));
    const games = (D.bp || []).filter(m => m.periodId === D.period.id && m.start && !m.w && starters.some(p => p.proTeam === m.t1 || p.proTeam === m.t2))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const live = games.filter(m => Date.parse(m.start) <= now && now - Date.parse(m.start) < LIVE_MS);
    const next = games.find(m => Date.parse(m.start) > now && Date.parse(m.start) - now < 864e5);   // within a day
    const shown = live.length ? live : next ? [next] : [];
    if (!shown.length) return "";
    const logo = n => proBadge(n || "TBD", n ? D.teamAssets?.[n.toLowerCase()] || `logos/pro/${proSlug(n)}.png` : null);
    const row = m => `<li><p class="gd-match">${logo(m.t1)}<span>${esc(m.t1 || "TBD")}</span><b>${live.length && m.s1 != null && m.s2 != null ? esc(m.s1) + "–" + esc(m.s2) : "vs"}</b><span>${esc(m.t2 || "TBD")}</span>${logo(m.t2)}</p>
      <div class="gd-sides">${sides.map(s => `<p>${starters.filter(p => p.teamId === s.id && (p.proTeam === m.t1 || p.proTeam === m.t2)).map(p => `<span class="gd-p"><span class="nm ${roleCls(p.role)}">${esc(p.player)}</span> ${roleBadge(p, p.role || "No role")}</span>`).join("") || '<span class="gd-none">No starters</span>'}</p>`).join("")}</div></li>`;
    return `<section class="gd-card${live.length ? " on" : ""}" aria-labelledby="gdh"><h2 id="gdh">${live.length ? "Playing now" : "Next series"}<small>${live.length ? "Series score, not fantasy points" : esc(etFull(next.start))}</small></h2><ul>${shown.map(row).join("")}</ul></section>`;
  }
  // Tap-to-swap on the matchup screen (your own side only). Same private picks, save and lock as the Set lineup page:
  // LU holds them, the data-lupick handler swaps them and the server checks the lock and the picks again on save.
  function swapState(a, mayEdit) {
    if (!mayEdit || !C.lineupUrl) return null;
    const mine = owner?.ready && owner.team === a.id, d = mine ? LU.data : null;
    return { mine, d, on: !!(LU.swap && mine), locked: !!d?.lock?.locked, ready: !!(LU.swap && d && !d.lock?.locked) };
  }
  function swapSides(left) {
    const known = [...(left?.starters || []), ...(left?.bench || [])];
    const obj = n => known.find(p => canonName(p.player).toLowerCase() === String(canonName(n)).toLowerCase()) || (n ? { player: n, flag: flagOfName(n) } : null);
    return { starters: LU.picks.map(obj), bench: LU.data.lineup.eligible.filter(n => !LU.picks.includes(n)).map(obj),
      keys: { starters: LU.picks.map((_, i) => "s:" + i), bench: LU.data.lineup.eligible.filter(n => !LU.picks.includes(n)).map(n => "b:" + n) } };
  }
  function swapBar(st) {
    if (!st) return "";
    const msg = LU.msg ? `<p class="lumsg ${LU.busy ? "wait" : LU.err ? "err" : "ok"}" role="status">${esc(LU.msg)}</p>` : "";
    const L = st.d?.lineup, saved = L ? L.defaults.map((x, i) => L.changes[i] || x) : [];
    const pending = L && L.changes.some(Boolean) && saved.join("|") !== L.defaults.join("|")
      ? `<p class="fine">Saved change, starts at the next lock unless the commissioner overrides it: <b>${saved.map(esc).join(", ")}</b></p>` : "";
    if (!st.on) return `<div class="mp-swapbar"><button type="button" class="mp-swapgo" data-swap="start">⇄ Swap players</button>${msg}${pending}</div>`;
    if (!st.d) return `<div class="mp-swapbar on"><p class="fine">${LU.busy ? "Loading your lineup…" : "Your lineup didn’t load."}</p>${msg}
      <div class="mp-swapact"><button type="button" data-swap="start"${LU.busy ? " disabled" : ""}>Try again</button><button type="button" data-swap="cancel">Cancel</button></div></div>`;
    if (st.locked) return `<div class="mp-swapbar on"><p class="lumsg lockd">🔒 ${esc((st.d.lock.reason || "Lineups are locked.").replace(/LOCKED\s*·\s*/i, ""))}</p>
      ${pending}<div class="mp-swapact"><button type="button" data-swap="cancel">Close</button></div></div>`;
    const bad = LU.picks.some(p => !L.eligible.includes(p)) || new Set(LU.picks).size !== LU.picks.length;
    return `<div class="mp-swapbar on"><p class="fine">Tap a starter, then the bench player to swap in.${st.d.lock?.locksAt ? ` Open until ${etTime(st.d.lock.locksAt)}.` : ""}</p>
      <div class="mp-swapact"><button type="button" class="mp-swapsave" data-swap="save"${!LU.dirty || bad || LU.busy ? " disabled" : ""}>Save lineup</button><button type="button" data-swap="cancel"${LU.busy ? " disabled" : ""}>Cancel</button></div>${msg}${pending}</div>`;
  }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-swap]"); if (!b || b.disabled) return;
    const what = b.dataset.swap;
    if (what === "save") return lineupCall({ action: "save", starters: LU.picks, period: LU.data?.period });
    LU.sel = ""; LU.msg = ""; LU.err = false; LU.swap = what === "start";
    if (what === "cancel") {
      if (LU.data) LU.picks = LU.data.lineup.defaults.map((x, i) => LU.data.lineup.changes[i] || x);
      LU.dirty = false;
    } else if (!owner) { loginReturn = location.hash.slice(1) || "matchup"; location.hash = "signin"; return; }
    else if (owner.ready && !LU.data) { loadOwnerTab("lineup", owner); }
    route();
  });
  function matchupCard(g, p, id, bench, swapKey) {
    if (!p) return '<div class="mp-card mp-empty">Lineup unavailable</div>';
    const info = matchupPlayerInfo(g,p), {base,phase,score,st} = info;
    const active = g.id === D.period.id && !g.final && phase !== "up";
    const scoreHtml = active ? pscoreHtml(base) : pointValue(score);
    const up = phase === "up", avg = Number.isFinite(st?.avg) ? pointValue(st.avg) : null;
    const act = swapKey ? `data-lupick="${esc(swapKey)}" aria-pressed="${LU.sel === swapKey}"${LU.busy ? " disabled" : ""} aria-label="${bench ? "Bench" : "Starter"} ${esc(base.player)}, tap to swap"`
      : `data-player="${esc(base.player)}" data-match-period="${esc(g.id)}" data-match-owner="${esc(id)}" aria-label="${esc(base.player)} · ${esc(periodName(g.id))} stats"`;
    // New look, phones: one line with the player's next pro match (the PC layout shows the three-day strip instead).
    let when = "";
    if (NEWLOOK && up && g.id === D.period.id && !g.final) {
      const m = proMatches(base, g.id).find(x => Date.parse(x.start) > Date.now() - 36e5);
      when = `<span class="mp-when">${m ? `${ymd(etDate(m.start), { weekday: "short" })} ${etClock(m.start)}` : "No match posted yet"}</span>`;
    }
    return `<button type="button" class="mp-card${bench ? " mp-bench" : ""}${swapKey ? " mp-swap" : ""}${up ? " mp-up" : ""}" ${act}>
      ${portrait(base)}<span class="mp-player-meta"><strong class="nm ${roleCls(base.role)}">${esc(base.player)}</strong>${roleBadge(base,base.role || "—")}</span>
      <span class="mp-player-numbers"><strong class="sc">${up ? avg ?? "—" : scoreHtml}</strong><small>${up ? "avg" : avg ? "avg " + avg : "event pts"}</small></span>
      ${g.id === D.period.id && !g.final && base.flag ? flagTag(base.flag) : ""}
      ${up ? "" : `<span class="mp-player-series">${matchupOrbs(g,info)}</span>`}
      ${up && g.id === D.period.id && !g.final ? `<span class="d-days d-only">${dayStrip(base)}</span>` : ""}${when}
    </button>`;
  }
  function matchupPairs(g,left,right,a,b,part) {
    const l = left?.[part] || [], r = right?.[part] || [];
    if (!l.length && !r.length) return '<p class="empty">Lineups have not been published for this period.</p>';
    return `<div class="mp-pairs">${Array.from({length:Math.max(l.length,r.length)},(_,i) =>
      matchupCard(g,l[i],a,part==="bench",left?.keys?.[part][i]) + matchupCard(g,r[i],b,part==="bench")).join("")}</div>`;
  }
  function matchupArrow(target,label,dir,cls="") {
    return target ? `<a class="mp-arrow ${cls}" href="#${esc(target)}" aria-label="${esc(label)}" title="${esc(label)}">${dir}</a>` : `<span class="mp-arrow disabled ${cls}" aria-hidden="true">${dir}</span>`;
  }
  // Both Matchup and Event use the same chronological selector, hit targets,
  // date caption and boundary behavior; only their destination routes differ.
  function periodSelector(groups,g,routeFor) {
    const i = groups.indexOf(g), prev = groups[i-1], next = groups[i+1];
    const week = x => x.week != null ? "Week " + x.week + " · " : "";
    return `<div class="mp-period">${matchupArrow(prev && routeFor(prev),"Previous period","‹")}
      <label class="mp-period-choice"><select data-route aria-label="Scoring period">${groups.map(x => `<option value="${esc(routeFor(x))}"${x === g ? " selected" : ""}>${esc(week(x)+periodName(x.id))}</option>`).join("")}</select><small>${esc(range(g.start,g.end))}</small></label>
      ${matchupArrow(next && routeFor(next),"Next period","›")}</div>`;
  }
  // Desktop only (css/desktop.css): every matchup of the period across the top. Same finished values as the scoreboard.
  function matchupStrip(g, pairings, index, phase) {
    return `<nav class="d-strip d-only" aria-label="All matchups">${pairings.map((r, i) => {
      const a = team(r.owner), b = team(r.opp), other = g.rows.find(x => x.owner === b.id && x.opp === a.id);
      const est = g.id === D.period.id && !g.final ? estMatch(a.id) : null;
      const line = (t, score) => `<span class="d-team">${crest(t)}<span>${tname(t)}</span><b>${ownerPoints(phase === "up" ? null : score)}</b></span>`;
      return `<a href="#${esc(matchupRoute(g, r.owner))}"${i === index ? ' aria-current="page"' : ""}>${line(a, r.points)}${line(b, other?.points ?? r.against)}<span class="d-meta">${phaseBadge(g.final ? "final" : "provisional", phase)}${est ? `<small>est. ${pct0(est.win)}–${pct0(1 - est.win)}%</small>` : ""}</span></a>`;
    }).join("")}</nav>`;
  }
  function teamView(key) {
    if (key === "scores" || key.startsWith("scores/")) return scoresView(key);
    $("#picker").innerHTML = "";
    const {groups,g,focus,selected:row,pairings,index} = matchupSelection(key);
    const phase = matchupPhase(g);
    const periodNav = periodSelector(groups,g,x=>matchupRoute(x,focus));
    if (g.final && g.id !== D.period.id) loadEventArchive(g);
    const pairLink = i => pairings[i] && matchupRoute(g,pairings[i].owner);
    const prior = pairLink(index-1), after = pairLink(index+1);
    const controls = pairings.length ? `<div class="mp-carousel-nav">${matchupArrow(prior,"Previous matchup","‹")}
      <div class="mp-dots" aria-label="League matchups">${pairings.map((r,i) => `<a href="#${esc(pairLink(i))}" aria-label="${esc(team(r.owner).name || team(r.owner).owner)} versus ${esc(team(r.opp).name || team(r.opp).owner)}" ${i===index?'aria-current="page"':""}><span class="mp-dot-crests">${crest(team(r.owner))}${crest(team(r.opp))}</span></a>`).join("")}</div>
      ${matchupArrow(after,"Next matchup","›")}</div>` : "";
    const heading = `<h2 class="sr">Matchup</h2>${periodNav}`;
    const allScores = `<a class="mp-secondary" href="#${esc(g.id === D.period.id ? "scores" : "scores/"+encodeURIComponent(g.id))}">All scores ›</a>`;
    if (!row) return `<section class="mp-shell">${heading}<p class="empty">No matchup posted for ${team(focus) ? tname(team(focus)) : "this team"} in this period.</p>${controls}<div class="mp-owner-action">${allScores}</div></section>`;
    const a = team(row.owner), b = team(row.opp), other = g.rows.find(r => r.owner === b.id && r.opp === a.id);
    const left = matchupLineup(g,a.id), right = matchupLineup(g,b.id);
    const est = g.id === D.period.id && !g.final ? estMatch(a.id) : null;
    const estOther = est ? estMatch(b.id) : null;
    const half = (t,score,result,e,l) => {
      const winner = g.final && result === "W", tie = g.final && result === "T";
      return `<div class="mp-side${winner ? " mp-winner" : g.final && result === "L" ? " mp-defeated" : ""}">
        <div class="mp-identity">${crest(t)}<div class="mp-team-details"><strong class="mp-team-name">${tname(t)}</strong>
        <span class="mp-record">${record(t.record)}${t.standing ? " · #"+esc(t.standing) : ""}${t.id === myTeam() ? ' <small class="mp-you">You</small>' : ""}</span></div></div>
        <b class="mtot">${ownerPoints(phase === "up" ? null : score)}</b>
        ${winner ? '<span class="mp-result">Winner</span>' : tie ? '<span class="mp-result">Tie</span>' : g.final && result==="L" ? '<span class="mp-result mp-loss">Loss</span>' : ""}
        ${e ? `<span class="mp-projection">${pct0(e.win)}% win estimate</span><span class="mp-project-score">Proj ${ownerPoints(e.proj)}</span>` : ""}
        ${g.id === D.period.id && !g.final && l && phase !== "up" ? starterProgress(l.starters) : ""}
      </div>`;
    };
    const rResult = other?.result || (row.result === "W" ? "L" : row.result === "L" ? "W" : row.result);
    const forecast = est && estOther ? `<div class="mp-winbar" role="img" aria-label="${tname(a)} ${pct0(est.win)} percent estimated win chance"><span style="width:${pct0(est.win)}%"></span></div>` : "";
    const archive = eventArchives.get(g.id);
    const current = g.id === D.period.id && !g.final;
    const mayEdit = current && a.id === myTeam() && !(D.period.locked && !(Date.parse(curLockAt()) > Date.now()));
    const cta = mayEdit ? `<a class="mp-cta" href="#lineup">Set my lineup${Date.parse(D.period.lockAt) > Date.now() ? `<small>locks ${etFull(D.period.lockAt)}</small>` : ""}</a>`
      : g.id !== D.period.id ? `<a class="mp-cta" href="#matchup">Go to ${esc(periodName(D.period.id))}</a>` : "";
    const swap = swapState(a, mayEdit), shownLeft = swap?.ready ? swapSides(left) : left;
    return `<section class="mp-shell">${heading}${matchupStrip(g, pairings, index, phase)}
      <div class="mp-scoreboard" data-match-swipe data-prev="${esc(prior || "")}" data-next="${esc(after || "")}">
        <div class="mp-sides">${half(a,row.points,row.result,est,left)}<span class="mp-mid">${phaseBadge(g.final ? "final" : "provisional",phase)}${est ? "<small>Estimate</small>" : ""}</span>${half(b,other?.points ?? row.against,rResult,estOther,right)}</div>${forecast}
        ${controls}
      </div>
      ${g.id === D.period.id && !g.final ? gameDayCard([{ id: a.id, lineup: left }, { id: b.id, lineup: right }]) : ""}
      <div class="mp-lineups"><h2 class="sr">Starters</h2>
        ${left?.preview || right?.preview ? '<p class="mp-preview">Current roster preview · future starters are not locked.</p>' : ""}
        ${swapBar(swap)}
        ${phase === "up" ? '<p class="mp-note">Card numbers are season averages until games start.</p>' : ""}
        ${matchupPairs(g,shownLeft,right,a.id,b.id,"starters")}
        <h3>Bench <span class="sub">Not counted in team total</span></h3>
        ${matchupPairs(g,shownLeft,right,a.id,b.id,"bench")}
        ${cta}
        <div class="mp-owner-action">${myTeam() && focus !== myTeam() ? `<a href="#${esc(matchupRoute(g,myTeam()))}">My matchup</a>` : !myTeam() ? '<a href="#myteam">Choose my team</a>' : ""}${allScores}${C.discordUrl ? `<a href="${esc(C.discordUrl)}" target="_blank" rel="noopener">Discord</a>` : ""}</div>
        ${phase === "up" ? "" : '<p class="mp-legend"><span><i class="mp-ring w"></i> Win</span><span><i class="mp-ring l"></i> Loss</span><span><i class="mp-ring up"></i> Upcoming</span><span><i class="mp-ring neutral"></i> Unverified</span></p>'}
        ${g.final && g.id !== D.period.id && !archive?.data ? `<p class="fine">${archive?.failed ? "Archived map stats are currently unavailable." : "Loading archived map stats…"}</p>` : ""}
        ${left?.draftBench || right?.draftBench ? '<p class="fine">Chin’s sixth pick was KB per the draft. Kickoff bench spot unconfirmed.</p>' : ""}
      </div>
      <details class="mp-extra"><summary>Head-to-head &amp; season schedule</summary>${h2hView(a,b)}${seasonView(a)}</details>
      ${g.id === D.period.id && left && !g.final && (a.id === myTeam() || !myTeam()) ? `<details class="mp-extra"><summary>Lineup analysis</summary>${lineupWarn(left.starters.map(p=>p.player),(left.bench || []).map(p=>p.player),"team")}${startSit([...left.starters,...(left.bench || [])].map(p=>p.player),left.starters.map(p=>p.player),"Start/sit helper")}</details>` : ""}
      ${g.id === D.period.id ? `<button type="button" class="sharebtn" data-share="${esc(a.id)}">Share matchup card</button>` : ""}
    </section>`;
  }
  // Swipe the score header; preserve normal vertical page scrolling and keyboard/button access.
  let matchupTouch = null;
  document.addEventListener("touchstart", e => {
    const hit = e.target.closest("[data-match-swipe], .mp-dots"), el = hit && !hit.classList?.contains("mp-dots") ? hit : null;   // the picture row scrolls on its own
    matchupTouch = el && e.touches.length === 1 ? {el,x:e.touches[0].clientX,y:e.touches[0].clientY} : null;
  }, {passive:true});
  document.addEventListener("touchcancel", () => {matchupTouch = null;}, {passive:true});
  document.addEventListener("touchend", e => {
    if (!matchupTouch) return;
    const touch = matchupTouch; matchupTouch = null;
    if (!e.changedTouches.length || !touch.el.isConnected) return;
    const dx = e.changedTouches[0].clientX-touch.x, dy = e.changedTouches[0].clientY-touch.y;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)*1.5) return;
    const target = dx < 0 ? touch.el.dataset.next : touch.el.dataset.prev;
    if (target) location.hash = target;
  }, {passive:true});

  // Matchup cards open the same native player sheet, scoped to the period rather than today's lineup.
  let matchupPlayerContext = null;
  function matchupPlayerSheet(name, g, id) {
    const lineup = matchupLineup(g,id);
    const nameKey = canonName(name).toLowerCase();
    const p = [...(lineup?.starters || []),...(lineup?.bench || [])].find(x => canonName(x.player).toLowerCase() === nameKey);
    if (!p) return '<header class="ph"><h2>Player unavailable</h2><button class="x" data-close aria-label="Close">✕</button></header>';
    const info = matchupPlayerInfo(g,p), {base,st,bd,series,phase,score} = info;
    const benched = lineup.bench?.includes(p);
    const archived = eventArchives.get(g.id);
    const graph = series.length ? formGraph({...st,series}, "Selected period") : phase === "up" ? formGraph(st) : "";
    return `<header class="ph pd-header">${portrait(base)}<div><h2 class="nm ${roleCls(base.role)}">${esc(base.player)}</h2><p class="meta">${roleBadge(base,base.role || "Role not set")}<span>${esc(base.proTeam || "")}</span><span>${team(id) ? tname(team(id)) : ""}${benched ? " · bench" : ""}</span></p></div>
      <button type="button" class="x" data-close aria-label="Close">✕</button></header>
      <div class="pact">${starBtn(base.player)}<button type="button" class="pbtn" data-cmp="${esc(base.player)}">⇄ Compare</button>${pageBtn(base.player)}</div>
      <div class="ptot pd-score"><span>${esc(periodName(g.id))} score</span><b>${pointValue(score)}</b>${phaseBadge(g.final ? "final" : "provisional",phase)}</div>
      ${dashboardWeek(g,st,phase==="up"?null:bd,phase==="up"?[]:series,score)}${matchupOrbs(g,info)}${graph}
      ${benched ? '<p class="fine">Bench: this score does not count toward the team total.</p>' : ""}
      ${phase === "up" ? '<p class="empty">This period has not started. Stats will appear after play begins.</p>' :
        bd?.modes?.length ? '<h3 class="pm">Series and map stats</h3>' + eventSeriesMaps(bd,series) :
        `<p class="empty">${g.final && g.id !== D.period.id && !archived?.failed && !archived?.data ? "Loading archived map stats…" : "Map stats are not available for this player and period yet."}</p>${eventSeriesMaps(null,series)}`}
      ${dashboardSeason(base.player)}
      ${phase!=="up"&&bd?.modes?.length?breakdownView(bd,score):""}
      ${g.final && archived?.failed ? '<button type="button" class="pbtn" data-match-retry>Retry archived stats</button>' : ""}`;
  }
  function refreshMatchupPlayer() {
    if (!matchupPlayerContext || !dlg.open) return;
    const {name,period,id} = matchupPlayerContext;
    const g = matchupPeriods().find(x => x.id === period);
    if (!g) return;
    const y = dlg.querySelector(".pbody")?.scrollTop || 0;
    dlg.innerHTML = `<div class="pbody">${matchupPlayerSheet(name,g,id)}</div>`;
    dlg.querySelector(".pbody").scrollTop = y;
  }
  document.addEventListener("click", e => {
    if (!e.target.closest("[data-match-retry]") || !matchupPlayerContext) return;
    const g = matchupPeriods().find(x => x.id === matchupPlayerContext.period);
    if (g?.final) {eventArchives.delete(g.id); loadEventArchive(g); refreshMatchupPlayer();}
  });


  // Every team's live roster on one page, opponents side by side (like the sheet's Lineup Center).
  function rostersView() {
    $("#picker").innerHTML = "";
    const ms = D.matchups.filter(m => m.periodId === D.period.id);
    const me = myTeam(), mm = me ? ms.filter(m => m.home.teamId === me || m.away.teamId === me) : [];
    const order = [...(me ? [me] : []), ...mm.flatMap(m => [m.home.teamId, m.away.teamId]), ...ms.flatMap(m => [m.home.teamId, m.away.teamId]), ...D.teams.map(t => t.id)].filter((id, i, a) => a.indexOf(id) === i && team(id));
    const row = (p, bench) => { const r = roleCls(p.role);
      return `<tr class="${bench ? "bench" : ""}" data-player="${esc(p.player)}" tabindex="0" role="button"><td class="lg">${portrait(p)}</td>
        <td><span class="nm ${r}">${esc(p.player)}</span> ${roleBadge(p, p.role || "Role not set")}${p.flag ? " " + flagTag(p.flag) : ""}</td>
        <td class="num avg">${pointValue(p.avg)}</td><td class="num live${p.seriesLeft > 0 && pscoreNum(p) != null ? " on" : ""}">${pscoreHtml(p)}</td></tr>`; };
    const card = id => {
      const t = team(id), lu = D.lineups.find(l => l.teamId === id && l.periodId === D.period.id);
      const m = ms.find(x => x.home.teamId === id || x.away.teamId === id);
      const mine = m && (m.home.teamId === id ? m.home : m.away), theirs = m && (m.home.teamId === id ? m.away : m.home);
      const opp = theirs && team(theirs.teamId);
      const flag = m ? (m.status === "final" ? (m.winnerTeamId === id ? "Winner" : "") : (!preEvent() && m.leaderTeamId === id ? "Leading" : "")) : "";
      return `<article class="rcard${id === me ? " mine" : ""}" aria-labelledby="rc-${esc(id)}">
        <header class="rhead"><a class="tcell" href="#${esc(id)}">${crest(t)}<span><span id="rc-${esc(id)}" class="rname">${tname(t)}</span>${oname(t)}
          <span class="rrec">Record ${record(t.record)}</span></span></a>
          <span class="rtot"><span class="big">${totalPoints(m, mine)}</span>${flag ? `<span class="lead">${flag}</span>` : ""}</span></header>
        ${opp ? `<p class="ropp">vs <a href="#${esc(opp.id)}">${tname(opp)}</a> <b>${totalPoints(m, theirs)}</b></p>` : ""}
        ${lu ? `<table class="rt"><thead><tr><th class="lg"><span class="vh">Pro team</span></th><th>Starters</th><th class="num">Season</th><th class="num">Score</th></tr></thead>
          <tbody>${lu.starters.map(p => row(p)).join("")}</tbody>
          <tbody class="bgrp"><tr><th colspan="4">Bench <span class="sub">not counted</span></th></tr>${(lu.bench || []).map(p => row(p, true)).join("")}</tbody></table>`
          : `<p class="empty">Lineup not available yet.</p>`}
      </article>`; };
    return `<section class="rosters" aria-labelledby="ro"><div class="mhead"><h2 id="ro">Rosters</h2>${phaseBadge(D.period.status)}</div>
      <p class="fine top">${esc(D.period.label)} · ${preEvent() ? `starts ${D.period.start ? esc(md(D.period.start)) : "soon"}; scores show once each player's pro team plays.` : `<span class="gold">Gold scores</span> still have a series to play.`}</p>${AVG_NOTE}
      <div class="rgrid">${order.map(card).join("")}</div></section>`;
  }

  // Season averages from the sheet's average2.0 tab. Sorting and filtering only reorder what the sheet gives.
  let statSort = "avg", statTeam = "", statAvail = "", statKind = "", statWeek = "", statQuery = "", statGroup = "score";
  // Latest series points (average2.0 order = oldest → newest).
  // Last 5: mean of the sheet's per-series points for the player's most recent 5 series (fewer if they have played fewer).
  // A display aggregate only; nothing official is scored here.
  const last5 = p => (p.series || []).filter(x => x.periodId && typeof x.score === "number").slice(-5);
  const last5Avg = p => { const s = last5(p); return s.length ? s.reduce((t, x) => t + x.score, 0) / s.length : null; };
  let filtersOpen = matchMedia("(min-width:900px)").matches;
  document.addEventListener("toggle", e => {
    if (e.target.id === "stats-filters" && e.target.isConnected) filtersOpen = e.target.open;
  }, true);
  // Use the same published scoring-period values as Event. The arithmetic mean
  // of individual series is a separate display statistic, not an official score.
  function statsPeriodValues(g) {
    const values = new Map();
    if (!g || matchupPhase(g) === "up") return values;
    const put = (name, score) => { if (Number.isFinite(score)) values.set(canonName(name).toLowerCase(), score); };
    for (const p of Object.values(eventStats(g))) put(p.player, p.score);
    const active = g.id === D.period.id;
    const rosters = active ? D.lineups.filter(l => l.periodId === g.id) : Object.values(g.final && archivedMatchup(g)?.teams || {});
    for (const l of rosters) for (const p of [...l.starters, ...(l.bench || [])]) {
      if (!values.has(canonName(p.player).toLowerCase())) put(p.player, active ? pscoreNum(p) : p.score);
    }
    return values;
  }
  function statsView() {
    $("#picker").innerHTML = "";
    const owner = name => { const l = D.lineups.find(l => [...l.starters, ...(l.bench || [])].some(p => p.player.toLowerCase() === name.toLowerCase()));
      return l ? team(l.teamId) : null; };
    const teamsList = [...new Set(D.stats.map(p => p.proTeam).filter(Boolean))].sort();
    const logoOf = n => (D.stats.find(p => p.proTeam === n && p.proTeamLogo) || {}).proTeamLogo;
    // Week picker: retain all series for the selected scoring period, including
    // prior events. Load historical official scores through the shared Event cache.
    const wkList = []; (D.weeks || []).forEach(w => { if (typeof w.week === "number" && !wkList.some(x => x.week === w.week)) wkList.push({ week: w.week, periodId: w.periodId }); });
    wkList.sort((a, b) => a.week - b.week);
    const wk = wkList.find(w => String(w.week) === String(statWeek)) || null;
    const g = wk && matchupPeriods().find(p => p.id === wk.periodId);
    if (g?.final && g.id !== D.period.id) loadEventArchive(g);
    const wkScores = statsPeriodValues(g);
    const wkScore = p => wkScores.get(canonName(p.player).toLowerCase()) ?? null;
    const showPeriod = g && matchupPhase(g) !== "up";
    const wkSer = p => showPeriod ? eventSeries(p,g) : [];
    const wkAvg = p => { const series = wkSer(p); return series.length ? series.reduce((sum,x)=>sum+x.score,0)/series.length : null; };
    const val = p => wk ? wkScore(p) : p.avg;
    const desc = (a,b) => a == null ? b == null ? 0 : 1 : b == null ? -1 : b-a;
    const by = { avg: (a,b) => desc(val(a),val(b)) || (wk ? desc(wkAvg(a),wkAvg(b)) : 0) || a.player.localeCompare(b.player),
      win: (a,b) => desc(a.win,b.win), loss: (a,b) => desc(a.loss,b.loss), last5: (a,b) => desc(last5Avg(a),last5Avg(b)) };
    // Available = on none of the 8 rosters in Lineup Center (can be claimed on waivers).
    const list = D.stats.filter(p => (!statTeam || p.proTeam === statTeam) && (!statAvail || (statAvail === "watch" ? isWatched(p.player) : (statAvail === "fa") === !owner(p.player))) && (!statKind || (statKind === "am") === isAm(p.player))).sort(by[statSort]);
    const renderRow = (p, i) => { const r = roleCls(p.role), o = owner(p.player);
      const ser = (p.series || []).filter(x => x.periodId);  // columns without a period tag are sheet helpers, not series
      return `<button type="button" class="srow" data-player="${esc(p.player)}"${g ? ` data-stat-period="${esc(g.id)}"` : ""}>
        <span class="sn">${i + 1}</span>${portrait(p)}
        <span class="who"><span class="nm ${r}">${esc(p.player)}${isWatched(p.player) ? ` <span class="wstar" aria-label="on your watchlist">★</span>` : ""}</span>
          <span class="meta">${roleBadge(p, p.role || "Role not set")}${o ? `<span class="own">${crest(o)}${tname(o)}</span>` : `<span class="fa">${availLabel(p.player)}</span>`}</span>
          ${!wk && statSort === "last5" ? `<span class="l5">${ser.length ? ser.slice(-5).map((x, j, a) => `<span class="${j === a.length - 1 ? "nw" : ""}${typeof p.avg === "number" ? (x.score >= p.avg ? " hi" : " lo") : ""}" title="vs ${esc(x.opp || "")} · ${esc(periodName(x.periodId))}">${pointValue(x.score)}</span>`).join("") : `<span class="sub">no series yet</span>`}</span>` : ""}
          ${wk && wkSer(p).length ? `<span class="wser">${wkSer(p).map(x => `<span>${x.oppLogo ? `<img class="pro opp" src="${esc(x.oppLogo)}" alt="vs ${esc(x.opp)}" title="vs ${esc(x.opp)}">` : "vs " + esc(x.opp || "?")}${pointValue(x.score)}</span>`).join("")}</span>` : ""}</span>
        ${wk ? `<span class="savg stat-period-score"><b class="${wkScore(p) == null ? "dim" : ""}">${pointValue(wkScore(p))}</b><span>Period pts</span>${wkAvg(p) != null ? `<span class="stat-series-avg">Series avg <strong>${pointValue(wkAvg(p))}</strong></span>` : ""}</span>`
          : statSort === "last5" ? `<span class="savg"><b>${pointValue(last5Avg(p))}</b><span>${last5(p).length && last5(p).length < 5 ? "avg of " + last5(p).length : "L5 avg"}</span></span>` : `<span class="savg"><b>${pointValue(p.avg)}</b><span>avg</span></span>`}</button>`; };
    let rows;
    if (statGroup === "team") {
      refreshEventStandings();
      const cdl = window.FGBF_CDL, standings = cdl.standings(D.season), byTeam = new Map();
      for (const p of list) {
        const name = playerTeamInfo(p.player)?.name || p.proTeam || "";
        if (!byTeam.has(name)) byTeam.set(name, []);
        byTeam.get(name).push(p);
      }
      rows = [...byTeam].sort(([a],[b])=>cdl.compareTeams(a,b,standings)).map(([name,players]) => {
        const standing = standings.get(cdl.teamKey(name));
        const logo = name ? proBadge(name,playerTeamInfo(players[0].player)?.logo || players[0].proTeamLogo) : "";
        return `<h3 class="stats-team-heading">${logo}<span>${esc(name || "Team unlisted")}</span>${standing ? `<small>${standing.points} CDL pts</small>` : ""}</h3>${players.map(renderRow).join("")}`;
      }).join("");
    } else rows = list.map(renderRow).join("");
    const archive = g && eventArchives.get(g.id);
    return `<section aria-labelledby="stt"><div class="mhead"><h2 id="stt">Stats</h2><span class="sub">${wk ? "Week " + esc(wk.week) : "Season averages"}</span></div>
      <details class="score-help"><summary>ⓘ About player stats</summary>
      <p class="fine top">Each player's average fantasy points per series this season. It updates after each day's matches. Tap a player for splits, every series and how they scored this period.</p>${AVG_NOTE}</details>
      <details id="stats-filters"${filtersOpen ? " open" : ""}><summary>Filters &amp; sort <span>${[statTeam, ({fa:"Available",ros:"Rostered",watch:"Watchlist"})[statAvail], ({pro:"Pro",am:"AM"})[statKind], ({avg:wk ? "Week " + wk.week : "Avg",win:"Win",loss:"Loss",last5:"Last 5"})[statSort]].filter(Boolean).map(esc).join(" · ")}</span></summary>
      <div class="sctl"><label class="wsel">Week <select id="st-week"><option value="">Season average</option>${wkList.map(w =>
          `<option value="${w.week}"${String(w.week) === String(statWeek) ? " selected" : ""}>Wk ${w.week} · ${esc(periodName(w.periodId))}${w.periodId === D.period.id ? ` (${phaseWord()})` : ""}</option>`).join("")}</select></label>
        <details class="tpick"><summary>${statTeam ? proBadge(statTeam, logoOf(statTeam)) + `<span>${esc(statTeam)}</span>` : `<span class="pro all" aria-hidden="true">ALL</span><span>All pro teams</span>`}<span class="car" aria-hidden="true">▾</span></summary>
          <div class="tgrid"><button type="button" data-steam="" aria-pressed="${!statTeam}"><span class="pro all" aria-hidden="true">ALL</span><span>All teams</span></button>${teamsList.map(t =>
            `<button type="button" data-steam="${esc(t)}" aria-pressed="${t === statTeam}">${proBadge(t, logoOf(t))}<span>${esc(t)}</span></button>`).join("")}</div></details>
        <div class="seg" role="group" aria-label="Availability">${[["", "All"], ["fa", "Available"], ["ros", "Rostered"], ["watch", "★"]].map(([k, l]) =>
          `<button type="button" data-savail="${k}" aria-pressed="${k === statAvail}"${k === "watch" ? ' aria-label="Watchlist" title="Your watchlist"' : ""}>${l}</button>`).join("")}</div>
        <div class="seg" role="group" aria-label="Pro or AM">${[["", "All"], ["pro", "Pro"], ["am", "AM"]].map(([k, l]) =>
          `<button type="button" data-skind="${k}" aria-pressed="${k === statKind}">${l}</button>`).join("")}</div>
        <div class="seg" role="group" aria-label="Sort by">${[["avg", wk ? "Wk " + wk.week : "Avg"], ["win", "Win"], ["loss", "Loss"], ["last5", "Last 5"]].map(([k, l]) =>
          `<button type="button" data-sort="${k}" aria-pressed="${k === statSort}">${l}</button>`).join("")}</div></div></details>
      <div class="stsearch"><input type="search" data-stat-search aria-label="Find a player" placeholder="Find a player" value="${esc(statQuery)}"></div>
      <div class="event-sort stats-group-toggle" role="group" aria-label="Group player scores"><button type="button" data-stat-group="score" aria-pressed="${statGroup === "score"}">Score</button><button type="button" data-stat-group="team" aria-pressed="${statGroup === "team"}">Team</button></div>
      <p class="fine scount">${!wk && statSort === "last5" ? "Sorted by average points over each player's last 5 series (fewer if they've played fewer). " : ""}${wk ? `Week ${wk.week} · ${esc(periodName(wk.periodId))}: ${g && !showPeriod ? "Not started yet. " : "Period points and individual series average. "}` : ""}${list.length} player${list.length === 1 ? "" : "s"}${statAvail === "fa" ? " not on any roster" : statAvail === "watch" ? " on your watchlist (this device only)" : ""}</p>
      ${g?.final && g.id !== D.period.id && !archive?.data ? `<p class="fine">${archive?.failed ? "Archived official scores are unavailable for some players; available series averages are shown." : "Loading official period scores…"}</p>` : ""}${statAvail === "fa" ? phaseLine() : ""}
      ${list.length ? `<div class="slist">${rows}</div>` : `<p class="empty">${statAvail === "watch" && !watchList().length ? "Your watchlist is empty. Open a player and tap ☆ Watch; the list stays on this device only." : D.stats.length ? "No players match these filters." : "No stats yet."}</p>`}</section>`;
  }
  function filterStats() {
    const q = statQuery.trim().toLowerCase(), box = document.querySelector("#view .slist"); if (!box) return;
    let head = null, seen = false;
    for (const el of box.children) {
      if (el.tagName === "H3") { if (head) head.hidden = !seen; head = el; seen = false; continue; }
      el.hidden = !!q && !String(el.dataset.player || "").toLowerCase().includes(q); if (!el.hidden) seen = true;
    }
    if (head) head.hidden = !seen;
  }
  document.addEventListener("input", e => { if (e.target.matches("[data-stat-search]")) { statQuery = e.target.value; filterStats(); } });
  document.addEventListener("change", e => { if (e.target.id === "st-week") { statWeek = e.target.value; route(); } });
  document.addEventListener("click", e => { const b = e.target.closest("[data-steam]"); if (b) { statTeam = b.dataset.steam; route(); } });
  document.addEventListener("click", e => { const k = e.target.closest("[data-skind]"); if (k) { statKind = k.dataset.skind; route(); } });
  document.addEventListener("click", e => { const b = e.target.closest("[data-savail]"); if (b) { statAvail = b.dataset.savail; route(); } });
  document.addEventListener("click", e => { const b = e.target.closest("[data-sort]"); if (b) { statSort = b.dataset.sort; route(); } });

  document.addEventListener("click", e => { const b = e.target.closest("[data-stat-group]"); if (b) { statGroup = b.dataset.statGroup; route(); $(`[data-stat-group="${statGroup}"]`)?.focus({preventScroll:true}); } });

  // ---- Players: shared lookups (finished values from the feed; nothing is scored here) ----
  const lc = v => String(v || "").toLowerCase();
  const statOf = n => (D.stats || []).find(p => lc(p.player) === lc(n));
  const liveOf = n => { for (const l of D.lineups.filter(l => l.periodId === D.period.id)) { const q = [...l.starters, ...(l.bench || [])].find(p => lc(p.player) === lc(n)); if (q) return q; } return null; };
  const ownerOf = n => { const l = D.lineups.find(l => [...l.starters, ...(l.bench || [])].some(p => lc(p.player) === lc(n))); return l ? team(l.teamId) : null; };
  // This period's score: the sheet's live player score (Lineup Center), or for unrostered players the scoring tab's mode
  // averages, which the sheet adds up the same way (same rule as the Stats tab's live week).
  const periodScore = n => { const q = liveOf(n); if (q) return pscoreNum(q); if (preEvent()) return null;
    const b = (D.breakdown || {})[lc(n)]; return b && b.modes && b.modes.length ? b.modes.reduce((t, m) => t + (m.avg || 0), 0) : null; };
  // Kills ÷ deaths over this period's map rows (the same count the player sheet shows).
  const periodKd = n => { const b = (D.breakdown || {})[lc(n)]; if (!b || !b.modes) return null;
    const ms = b.modes.flatMap(m => m.maps); if (!ms.length) return null;
    const k = ms.reduce((a, x) => a + (x[1] || 0), 0), d = ms.reduce((a, x) => a + (x[2] || 0), 0); return d ? k / d : k || null; };
  const allPlayers = () => { const m = new Map(); (D.stats || []).forEach(p => m.set(lc(p.player), p));
    D.lineups.forEach(l => [...l.starters, ...(l.bench || [])].forEach(p => { if (!m.has(lc(p.player))) m.set(lc(p.player), p); }));
    return [...m.values()].sort((a, b) => a.player.localeCompare(b.player)); };
  const whereIs = n => { const o = ownerOf(n); return o ? `<span class="own">${crest(o)}${tname(o)}</span>` : `<span class="fa">${availLabel(n)}</span>`; };

  // ---- Watchlist: players an owner likes, kept on this device only (localStorage). Nothing is sent anywhere. ----
  const WKEY = "fgbf-watch";
  const watchList = () => { try { const a = JSON.parse(localStorage.getItem(WKEY) || "[]"); return Array.isArray(a) ? a.filter(x => typeof x === "string") : []; } catch (e) { return []; } };
  const isWatched = n => watchList().some(x => lc(x) === lc(n));
  const toggleWatch = n => { try { const a = watchList(), on = a.some(x => lc(x) === lc(n));
    localStorage.setItem(WKEY, JSON.stringify(on ? a.filter(x => lc(x) !== lc(n)) : [...a, n].slice(-40))); } catch (e) {} };
  const starBtn = n => { const on = isWatched(n);
    return `<button type="button" class="pbtn star" data-watch="${esc(n)}" aria-pressed="${on}">${on ? "★ Watching" : "☆ Watch"}</button>`; };
  document.addEventListener("click", e => { const b = e.target.closest("[data-watch]"); if (!b) return;
    e.preventDefault(); toggleWatch(b.dataset.watch);
    document.querySelectorAll("#pd [data-watch]").forEach(x => { if (lc(x.dataset.watch) === lc(b.dataset.watch)) x.outerHTML = starBtn(x.dataset.watch); });
    if (D) route(); });
  // Watchlist rows (Home and Compare): season avg, last-5 avg, this period's score, and whether someone has picked them up.
  function watchRows(me) {
    const w = watchList(); if (!w.length) return "";
    return `<ul class="wlist">${w.map(n => { const p = statOf(n) || liveOf(n) || { player: n }, r = roleCls(p.role), o = ownerOf(n), l5 = p.series ? last5Avg(p) : null;
      return `<li class="${o && o.id === me ? "mine" : ""}"><button type="button" class="wmain" data-player="${esc(p.player)}">${portrait(p)}
        <span class="who"><span class="nm ${r}">${esc(p.player)}</span><span class="meta">${roleBadge(p, p.role || "Role not set")}${whereIs(n)}</span></span>
        <span class="wnums"><span><b>${pointValue(p.avg)}</b> avg</span><span><b>${pointValue(l5)}</b> L5</span></span></button>
        <span class="wact"><a class="pbtn" href="#compare/${encodeURIComponent(p.player)}" aria-label="Compare ${esc(p.player)}">⇄</a><button type="button" class="pbtn star" data-watch="${esc(n)}" aria-pressed="true" aria-label="Remove ${esc(p.player)} from watchlist">★</button></span></li>`; }).join("")}</ul>`;
  }
  function watchSection(me) {
    const w = watchList();
    const taken = w.filter(n => ownerOf(n) && ownerOf(n).id !== me);
    return `<section aria-labelledby="hwatch"><div class="mhead"><h2 id="hwatch">★ Watchlist</h2><a class="sub" href="#stats">Find players ›</a></div>
      ${w.length ? watchRows(me) + (taken.length ? `<p class="fine">${taken.map(n => `<b>${playerLabel(n)}</b>`).join(", ")} ${taken.length > 1 ? "are" : "is"} on another roster now.</p>` : "")
        : `<p class="fine top">Tap ☆ Watch on any player to keep an eye on them here. Your list stays on this device only.</p>`}</section>`;
  }

  // ---- Game log: every series the sheet has for this player, grouped by event, newest first. ----
  // Points are the sheet's per-series points (average2.0). Date, round and the pro series score come from Breaking Point:
  // the k-th series against an opponent in an event = the k-th finished Breaking Point match between those two teams.
  // Map lines (K/D/Obj) exist only for the current period's scoring tab.
  const glDay = iso => new Date(iso).toLocaleDateString("en-US", { timeZone: C.timeZone, weekday: "short", month: "short", day: "numeric" });
  const finishedMatches = (periodId, pro) => (D.bp || []).filter(m => m.periodId === periodId && m.w && (m.t1 === pro || m.t2 === pro)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const mapTable = maps => { const n = v => v ?? "—"; return `<table class="maps"><thead><tr><th>Mode</th><th class="num">K</th><th class="num">D</th><th class="num">Obj</th><th class="num">Pts</th></tr></thead><tbody>${maps.map(r =>
    `<tr><td>${esc(modeName(r[0]))}${r[9] ? `<span class="event-map-name">${esc(r[9])}</span>` : ""}</td><td class="num">${n(r[2])}</td><td class="num">${n(r[3])}</td><td class="num">${n(r[4])}</td><td class="num">${pointValue(r[5])}</td></tr>`).join("")}</tbody></table>`; };
  // The sheet's series grouped by period, newest first, each with its Breaking Point match when one is found.
  function logGroups(p, bd) {
    const pro = p.proTeam, groups = [];
    (p.series || []).filter(x => x.periodId && typeof x.score === "number")
      .forEach((x, i) => { let g = groups.find(g => g.id === x.periodId); if (!g) groups.push(g = { id: x.periodId, rows: [] }); g.rows.push({ ...x, i }); });
    return groups.reverse().map(g => {
      const bp = finishedMatches(g.id, pro), seen = {};
      const found = g.rows.map(x => { const k = seen[x.opp] = (seen[x.opp] || 0) + 1; return { x, m: bp.filter(m => m.t1 === x.opp || m.t2 === x.opp)[k - 1] || null }; });
      // Map lines for this period, when the player met this opponent once (the scoring tab can't split two series vs one team).
      const maps = x => { if (g.id !== D.period.id || !bd || g.rows.filter(y => y.opp === x.opp).length > 1) return [];
        return bd.modes.flatMap(m => m.maps.filter(r => oppName(r[0]) === x.opp).map(r => [m.mode, ...r])); };
      return { id: g.id, rows: found.reverse().map(({ x, m }) => { const me = m ? (m.t1 === pro ? 1 : 2) : 0;
        return { x, m, won: m && m.w === me, result: m ? (me === 1 ? m.s1 + "–" + m.s2 : m.s2 + "–" + m.s1) : "",
          when: m && m.start ? `${glDay(m.start)}, ${etClock(m.start)}` : `Series ${x.i + 1}`, maps: maps(x) }; }) };
    });
  }
  function gameLog(p, bd) {
    const ser = (p.series || []).filter(x => x.periodId && typeof x.score === "number");
    if (!ser.length) return `<h3 class="pm">Game log</h3><p class="empty">No series on record yet.</p>`;
    const pinfo = id => (D.periods || []).find(x => x.id === id) || (D.period.id === id ? D.period : D.nextPeriod && D.nextPeriod.id === id ? D.nextPeriod : null);
    const body = logGroups(p, bd).map(g => {
      const pi = pinfo(g.id), avg = p.avg;
      const rows = g.rows.map(({ x, m, won, result, when, maps: mp }) => {
        const res = m ? `<span class="gres ${won ? "w" : "l"}">${won ? "W" : "L"} ${result}</span>` : "";
        const line = `${proBadge(x.opp, x.oppLogo)}<span class="go"><span>vs ${esc(x.opp || "?")}</span><span class="sub">${res}${esc(when)}${m && m.round ? " · " + esc(m.round) : ""}</span></span>
          <b class="${typeof avg === "number" ? (x.score >= avg ? "hi" : "lo") : ""}">${pointValue(x.score)}</b>`;
        return mp.length ? `<li><details><summary class="glr">${line}<span class="car" aria-hidden="true">▾</span></summary>
          ${mapTable(mp)}</details></li>`
          : `<li><div class="glr">${line}<span class="car"></span></div></li>`;
      }).join("");
      return `<h4 class="gev">${esc(periodName(g.id))}<span class="sub">${pi && pi.start ? esc(range(pi.start, pi.end)) + " · " : ""}${g.rows.length} series${g.id === D.period.id ? " · " + (D.period.status === "final" ? "Final" : "Provisional") : ""}</span></h4><ul class="glog">${rows}</ul>`;
    }).join("");
    return `<h3 class="pm">Game log <span class="sub">newest first</span></h3>${body}
      <p class="fine">Points per series${typeof p.avg === "number" ? "; green = at or above season avg" : ""}. Date, round and pro series score from Breaking Point. Tap a series with ▾ for its maps.</p>`;
  }

  // ---- Player page (#player/<name>): news, averages and game log in one place. Display only, league-facing feed fields. ----
  // News = what the feed already carries about the player: the commissioner's Player Status note, Breaking Point pro roster
  // moves, and this league's adds, drops and processed trades. Nothing is written or inferred here.
  const playerHref = n => "#player/" + encodeURIComponent(n);
  const pageBtn = n => `<a class="pbtn" data-ppage href="${esc(playerHref(n))}">Player page ›</a>`;
  function playerNews(name, pro) {
    const k = lc(canonName(name)), is = n => lc(canonName(n)) === k, items = [];
    const day = v => /^\d{4}-\d{2}-\d{2}/.test(v || "") ? md(String(v).slice(0, 10)) : v || "";
    (D.playerStatus || []).filter(r => r && r[1] && is(r[0])).forEach(r => items.push({ date: r[3], src: "Commissioner", text: String(r[1]).trim() + (r[2] ? ": " + String(r[2]).trim() : "") }));
    const tag = (C.bpTags || {})[k] || k;
    (D.transfers || []).filter(x => lc(x.tag) === tag || is(x.tag)).forEach(x => {
      const role = lc(x.roleTo), to = x.to || x.from || "their team";
      const text = role === "player" ? (x.to ? "Joined " + x.to : "Listed as a player") : role === "benched" ? "Benched by " + to
        : role === "substitute" ? "Substitute" + (x.to ? " at " + x.to : "") : (x.from ? "Left " + x.from : "Released") + (x.roleTo ? " (" + lc(x.roleTo) + ")" : "");
      items.push({ date: x.date, src: "Breaking Point", text });
    });
    const who = id => { const t = team(id); return t ? (t.name || t.ownerName || t.owner) : id; };
    (D.transactions || []).forEach(x => {
      if (x.added && is(x.added)) items.push({ date: x.date, src: "FGBF", text: `Added by ${who(x.teamId)}${x.type ? " (" + x.type + ")" : ""}` });
      if (x.dropped && is(x.dropped)) items.push({ date: x.date, src: "FGBF", text: `Dropped by ${who(x.teamId)}${x.type ? " (" + x.type + ")" : ""}` });
    });
    (D.trades || []).filter(x => x.status === "Processed").forEach(x => {
      const got = x.give.some(is) ? [x.from, x.to] : x.get.some(is) ? [x.to, x.from] : null;
      if (got) items.push({ date: x.ends || x.accepted, src: "FGBF", text: `Traded from ${who(got[0])} to ${who(got[1])}` });
    });
    const when = i => Date.parse(String(i.date || "").replace(/ ET$/, "")) || 0;
    items.sort((a, b) => when(b) - when(a));
    return `<section aria-labelledby="ppn"><h3 class="pm" id="ppn">News</h3>${items.length
      ? `<ul class="pnews">${items.map(i => `<li><b>${esc(i.text)}</b><span class="sub">${esc(i.src)}${i.date ? " · " + esc(i.src === "FGBF" ? txDate(i.date) : day(i.date)) : ""}</span></li>`).join("")}</ul>`
      : `<p class="empty">No roster news for this player.</p>`}</section>`;
  }
  function playerPage(k) {
    $("#picker").innerHTML = "";
    let raw = k.slice(7); try { raw = decodeURIComponent(raw); } catch (e) {}
    const name = canonName(raw), key = lc(name), find = list => list.find(p => lc(canonName(p.player)) === key);
    const st = find(D.stats || []), lp = find(D.lineups.filter(l => l.periodId === D.period.id).flatMap(l => [...l.starters, ...(l.bench || [])]));
    const base = lp || st || find(allPlayers());
    const back = `<p class="pp-back"><a href="#stats">‹ All players</a></p>`;
    if (!base) return `${back}<section><h2>Player not found</h2><p class="empty">The feed has no player named ${esc(raw)}.</p></section>`;
    const pro = base.proTeam || playerTeamInfo(base.player)?.name || "", role = base.role || st?.role || roleOf(base.player);
    const flag = lp?.flag || (window.FGBF_FLAG ? FGBF_FLAG(base.player, pro || null, D.transfers, D.playerStatus, C.bpTags) : null);
    const benched = D.lineups.some(l => l.periodId === D.period.id && (l.bench || []).some(p => lc(canonName(p.player)) === key));
    const score = periodScore(base.player);
    const bd = preEvent() ? null : (D.breakdown || {})[key];
    const splits = st ? [["Win", st.win], ["Loss", st.loss], ["S1", st.s1], ["S2", st.s2], ["S3", st.s3], ["S4+", st.s4], ["Online", st.online], ["LAN", st.lan]].filter(x => x[1] != null) : [];
    if (NEWLOOK) return playerNew({ back, base, st, lp, pro, role, flag, benched, score, bd, splits });
    return `${back}<article class="ppage">
      <header class="ph pd-header">${portrait(base)}<div><h2 class="nm ${roleCls(role)}">${esc(base.player)}</h2>
        <p class="meta">${roleBadge(base, role || "Role not set")}<span>${esc(pro)}</span>${whereIs(base.player)}${benched ? "<span>bench</span>" : ""}</p></div></header>
      <div class="pact">${starBtn(base.player)}<button type="button" class="pbtn" data-cmp="${esc(base.player)}">⇄ Compare</button></div>
      ${flag ? `<p class="pflag">${flagTag(flag, true)} <span class="sub">${esc(flag.source)}${flag.date ? ", " + esc(flag.date) : ""}</span></p>` : ""}
      <div class="ptot pd-score"><span>${esc(periodName(D.period.id))} score</span><b>${pointValue(score)}</b>${phaseBadge(D.period.status === "final" ? "final" : "provisional", periodPhase())}</div>
      ${benched ? '<p class="fine">Bench: this score does not count toward the team total.</p>' : ""}
      ${playerNews(base.player, pro)}
      <section aria-labelledby="ppa"><h3 class="pm" id="ppa">Averages</h3>
        ${dashboardSeason(base.player)}
        ${splits.length ? `<h3 class="pm">Splits</h3><div class="kvs">${splits.map(([l, v]) => `<span class="kv"><span>${l}</span><b>${pointValue(v)}</b></span>`).join("")}</div>` : ""}${AVG_NOTE}</section>
      <section>${gameLog(st || base, bd)}</section></article>`;
  }

  // New look (?look=new): the same values as the page above, laid out as the approved mockup. Display only.
  function playerNew({ back, base, st, lp, pro, role, flag, benched, score, bd, splits }) {
    const name = base.player, o = ownerOf(name), info = playerTeamInfo(name);
    const now = Date.now(), next = proMatches(name, D.period.id).find(m => Date.parse(m.start) > now);
    const ser = (st?.series || []).filter(x => x.periodId && Number.isFinite(x.score));
    const ss = window.FGBF_PLAYER_DASHBOARD.seriesSummary(st?.series);
    const played = (D.stats || []).filter(p => p.series?.some(r => r.periodId && Number.isFinite(r.score)));
    const rank = ss.count ? window.FGBF_PLAYER_DASHBOARD.rank(st?.avg, played.map(p => p.avg)) : null;
    const cell = (l, v) => `<div><dt>${l}</dt><dd>${v}</dd></div>`;
    const ids = [...new Set(ser.map(x => x.periodId))];
    const over = ss.count ? `${ss.count} series${ids.length === 1 ? " · " + esc(periodName(ids[0])) : ""}` : "";
    const labels = { Win: "In wins", Loss: "In losses" };
    return `${back}<article class="ppage pn">
      <header class="pn-hero">${portrait(base)}<div class="pn-id"><h2 class="nm ${roleCls(role)}">${esc(name)}</h2>
          <p>${roleCls(role) ? `<span class="tag ${roleCls(role)}">${esc(role)}</span>` : `<span class="tag">${esc(role || "Role not set")}</span>`}${pro ? `${proLogo(name)}<span>${esc(pro)}</span>` : ""}</p>
          <p>${o ? `${crest(o)}<span>On ${tname(o)}${benched ? " · bench" : ""}</span>` : `<span>${availLabel(name)}</span>`}</p></div>
          <div class="pn-acts">${starBtn(name)}<button type="button" class="pbtn" data-cmp="${esc(name)}">⇄ Compare</button></div></header>
        <div class="pn-side">
          <div class="pn-now"><div><b>${esc(periodName(D.period.id))}</b>${next ? `<span>Next match ${esc(glDay(next.start))}, ${esc(etClock(next.start))}</span>` : ""}</div>
            <strong>${pointValue(score)}</strong>${phaseBadge(D.period.status === "final" ? "final" : "provisional", periodPhase())}</div>
          ${flag ? `<p class="pflag">${flagTag(flag, true)} <span class="sub">${esc(flag.source)}${flag.date ? ", " + esc(flag.date) : ""}</span></p>` : ""}
          ${benched ? '<p class="fine">Bench: this score does not count toward the team total.</p>' : ""}
        </div>
      <div class="pn-news">${playerNews(name, pro)}</div>
      <div class="pn-head"><h3>Season</h3><span>${over}</span></div>
      ${ss.count ? `<div class="pn-card">
        <dl class="pn-stats">${cell("Avg per series", pointValue(st?.avg))}${cell("Last 5 avg", pointValue(ss.last5))}${cell(rank ? "Rank of " + rank.count : "Fantasy rank", rank ? "#" + rank.position : "—")}${cell("Best series", pointValue(ss.best?.score))}</dl>
        ${seriesBars(st, ser)}
      </div>` : '<p class="empty">No series on record yet.</p>'}
      ${splits.length ? `<div class="pn-splits">${splits.map(([l, v]) => `<span>${labels[l] || l} <b>${pointValue(v)}</b></span>`).join("")}</div>` : ""}
      <section class="pn-maps" data-season-player="${esc(name)}" data-season-look="new">${seasonMapsNew(name)}</section>
      ${AVG_NOTE}
      <section class="pn-log">${gameLogNew(st || base, bd)}</section></article>`;
  }
  // The last eight series as bars, each with its sheet score; the dashed line is the sheet's season average.
  function seriesBars(st, ser) {
    const pro = st.proTeam, dates = new Map();
    const seen = {};
    ser.forEach((x, i) => {
      const k = x.periodId + "|" + x.opp, n = seen[k] = (seen[k] || 0) + 1;
      const m = finishedMatches(x.periodId, pro).filter(m => m.t1 === x.opp || m.t2 === x.opp)[n - 1];
      dates.set(i, m?.start ? md(etDate(m.start)) : "S" + (i + 1));
    });
    const from = Math.max(0, ser.length - 8), shown = ser.slice(from), avg = Number.isFinite(st.avg) ? st.avg : null;
    const top = Math.max(...shown.map(x => x.score), avg ?? 0) || 1, best = Math.max(...shown.map(x => x.score));
    const pct = v => (Math.max(0, v) / top * 100).toFixed(1) + "%";
    return `<figure class="pn-chart"><figcaption>${from ? "Last 8 series" : "Points per series"}${avg != null ? " · dashed line is season average" : ""}</figcaption>
      <div class="pn-plot" role="img" aria-label="${esc("Fantasy points by series: " + shown.map(x => pts(x.score)).join(", ") + (avg != null ? ". Season average " + pts(avg) : ""))}">
        ${avg != null ? `<i class="pn-avg" style="--h:${pct(avg)}"></i>` : ""}
        ${shown.map(x => `<span class="pn-bar${x.score === best ? " best" : ""}" style="--h:${pct(x.score)}"><b>${pts(x.score)}</b><i></i></span>`).join("")}
      </div><div class="pn-dates" aria-hidden="true">${shown.map((x, i) => `<span>${esc(dates.get(from + i))}</span>`).join("")}</div></figure>`;
  }
  // Kills, deaths, K/D and the per-mode cards show up by themselves once map stats exist; until then, one sentence.
  function seasonMapsNew(name) {
    const { entries, missing, waiting, totals, card } = seasonData(name), all = totals.overall;
    if (!all.maps) return `<p class="pn-note">${waiting.length ? "Loading map stats…" : "Kills, deaths and per-mode numbers appear once map stats are in."}</p>`;
    return `<div class="pn-card"><dl class="pn-stats">${[["K/D", dashNumber(all.kd)], ["Kills", all.paired ? all.kills : "—"], ["Deaths", all.paired ? all.deaths : "—"], ["Maps", all.maps]].map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join("")}</dl></div>
      <div class="pd-mode-grid">${totals.modes.map(card).join("")}</div>
      ${waiting.length ? '<p class="pn-note">Loading more map stats… totals are partial.</p>' : missing.length ? `<p class="pn-note">Map totals cover ${entries.length} of ${entries.length + missing.length} periods.</p>` : ""}`;
  }
  function gameLogNew(p, bd) {
    const groups = logGroups(p, bd), head = badge => `<div class="pn-head"><h3>Game log</h3>${badge}</div>`;
    if (!groups.length) return head("") + '<p class="empty">No series on record yet.</p>';
    const badgeOf = id => matchupPeriods().find(g => g.id === id)?.final ? phaseBadge("final", "final") : id === D.period.id ? phaseBadge("provisional") : "";
    const avg = p.avg;
    return head(groups.length === 1 ? badgeOf(groups[0].id) : "") + groups.map(g => `${groups.length === 1 ? "" : `<h4 class="pn-ev"><span>${esc(periodName(g.id))}</span>${badgeOf(g.id)}</h4>`}<ul class="pn-rows">${g.rows.map(({ x, m, won, result, when, maps }) => {
      const up = typeof avg === "number" ? x.score >= avg : null;
      const line = `${m ? `<span class="pn-orb ${won ? "w" : "l"}" role="img" aria-label="Series ${won ? "win" : "loss"}">${won ? "W" : "L"}</span>` : '<span class="pn-orb none"></span>'}${proBadge(x.opp, x.oppLogo)}
        <span class="pn-go"><b>vs ${esc(x.opp || "?")}</b><small>${m ? `<strong>${won ? "Won" : "Lost"} ${result}</strong> · ` : ""}${esc(when)}${m && m.round ? `<span class="pn-round"> · ${esc(m.round)}</span>` : ""}</small></span>
        <span class="pn-pts"><b>${pointValue(x.score)}</b>${up == null ? "" : `<small>${up ? "▲ above avg" : "▼ below avg"}</small>`}</span>`;
      return maps.length ? `<li><details><summary>${line}</summary>${mapTable(maps)}</details></li>` : `<li><div>${line}</div></li>`;
    }).join("")}</ul>`).join("");
  }

  // ---- Compare: two players side by side, before a pickup or trade. Display only; higher number highlighted. ----
  let cmpA = "", cmpB = "";
  function compareView(k) {
    $("#picker").innerHTML = "";
    const parts = k.split("/").slice(1).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
    if (parts.length) { cmpA = parts[0] || ""; cmpB = parts[1] || ""; }
    const list = allPlayers(), find = n => list.find(p => lc(p.player) === lc(n));
    const a = find(cmpA), b = find(cmpB), w = watchList().map(find).filter(Boolean);
    const opts = sel => `<option value="">Pick a player…</option>${w.length ? `<optgroup label="★ Watchlist">${w.map(p => `<option value="${esc(p.player)}">${esc(p.player)}</option>`).join("")}</optgroup>` : ""}
      <optgroup label="All players">${list.map(p => `<option value="${esc(p.player)}"${sel && lc(sel.player) === lc(p.player) ? " selected" : ""}>${esc(p.player)}${p.proTeam ? " · " + esc(p.proTeam) : ""}</option>`).join("")}</optgroup>`;
    const head = (p, side) => !p ? `<div class="chd empty">Pick a player</div>` : (() => { const r = roleCls(p.role);
      return `<div class="chd ${side}"><button type="button" class="plink" data-player="${esc(p.player)}">${portrait(p)}<span class="nm ${r}">${esc(p.player)}</span></button>
        ${roleBadge(p, p.role || "Role not set")}${whereIs(p.player)}${starBtn(p.player)}</div>`; })();
    let h = `<section aria-labelledby="cmpt"><div class="mhead"><h2 id="cmpt">Compare players</h2><span class="sub">Before a pickup or trade</span></div>
      <div class="cpick"><label><span>Player A</span><select id="cmp-a">${opts(a)}</select></label>
        <button type="button" class="pbtn" id="cmp-swap" aria-label="Swap players"${a || b ? "" : " disabled"}>⇄</button>
        <label><span>Player B</span><select id="cmp-b">${opts(b)}</select></label></div>`;
    if (!a || !b) return h + `<p class="fine top">Pick two players to see their season numbers, recent form and this period side by side. Tip: open any player and tap ⇄ Compare.</p>
      ${w.length ? `<h3 class="pm">From your watchlist</h3>${watchRows(myTeam())}` : ""}</section>`;
    const sa = statOf(a.player) || {}, sb = statOf(b.player) || {};
    const sers = s => (s.series || []).filter(x => x.periodId && typeof x.score === "number");
    const pn = esc(periodName(D.period.id));
    const rows = [
      ["Season avg", s => s.avg], ["Last 5 avg", s => s.series ? last5Avg(s) : null], ["Series played", s => sers(s).length || null, "int"],
      ["Avg in pro wins", s => s.win], ["Avg in pro losses", s => s.loss], ["S1", s => s.s1], ["S2", s => s.s2], ["S3", s => s.s3], ["S4+", s => s.s4],
      ["Online", s => s.online], ["LAN", s => s.lan],
      [`${pn} score`, (s, p) => periodScore(p.player)], [`${pn} K/D`, (s, p) => periodKd(p.player), "ratio"]];
    const fmt = (v, t) => v == null ? "—" : t === "int" ? String(v) : t === "ratio" ? pts(v) : pointValue(v);
    const body = rows.map(([label, f, t]) => { const va = f(sa, a), vb = f(sb, b);
      const ba = va != null && vb != null && va > vb, bb = va != null && vb != null && vb > va;
      if (va == null && vb == null) return "";
      return `<tr><td class="num${ba ? " better" : ""}">${fmt(va, t)}</td><th scope="row">${label}</th><td class="num${bb ? " better" : ""}">${fmt(vb, t)}</td></tr>`; }).join("");
    const ra = sers(sa), rb = sers(sb);
    const last = (r) => r.slice(-5).reverse().map(x => `<li>${proBadge(x.opp, x.oppLogo)}<span>vs ${esc(x.opp || "?")}</span><b>${pointValue(x.score)}</b></li>`).join("") || `<li class="sub">No series yet</li>`;
    h += `<div class="chead">${head(a, "a")}<span class="cvs">vs</span>${head(b, "b")}</div>
      <table class="cmp"><thead><tr><th class="num" scope="col"><span class="ckey a"></span>${playerLabel(a.player)}</th><th scope="col"><span class="sr">Stat</span></th><th class="num" scope="col"><span class="ckey b"></span>${playerLabel(b.player)}</th></tr></thead><tbody>${body}</tbody></table>
      <p class="fine">Season splits cover every series this season; this period covers the current event only. The higher of each pair is highlighted ▲; nothing here changes a score.</p>
      ${ra.length > 1 || rb.length > 1 ? `<h3 class="pm">Points per series</h3><div class="trend">${spark2(ra.map(x => x.score), rb.map(x => x.score), a.player, b.player)}</div>` : ""}
      <h3 class="pm">Last 5 series <span class="sub">newest first</span></h3><div class="clast"><ul class="chipsx">${last(ra)}</ul><ul class="chipsx">${last(rb)}</ul></div></section>`;
    return h;
  }
  // Two players' per-series points on one chart (series 1, 2, 3… from their first). Display only.
  function spark2(va, vb, na, nb) {
    const w = 320, h = 110, pad = 8, all = [...va, ...vb], lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1, n = Math.max(va.length, vb.length);
    const X = i => pad + i * (w - 2 * pad) / Math.max(1, n - 1), Y = y => h - pad - (y - lo) * (h - 2 * pad) / span;
    const line = (v, c) => v.length ? `<polyline points="${v.map((y, i) => `${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}" class="ln ${c}"/>${v.map((y, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="3" class="dot ${c}"><title>${y.toFixed(2)}</title></circle>`).join("")}` : "";
    return `<svg class="spark cmp2" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(na)}: ${va.map(x => x.toFixed(1)).join(", ")}. ${esc(nb)}: ${vb.map(x => x.toFixed(1)).join(", ")}.">${line(va, "a")}${line(vb, "b")}</svg>
      <p class="ckeys"><span><span class="ckey a"></span>${esc(na)}</span><span><span class="ckey b"></span>${esc(nb)} (dashed)</span><span class="sub">oldest → newest</span></p>`;
  }
  const cmpGo = () => { location.hash = "compare" + (cmpA || cmpB ? "/" + encodeURIComponent(cmpA) + (cmpB ? "/" + encodeURIComponent(cmpB) : "") : ""); };
  document.addEventListener("change", e => { if (e.target.id === "cmp-a") { cmpA = e.target.value; cmpGo(); } if (e.target.id === "cmp-b") { cmpB = e.target.value; cmpGo(); } });
  document.addEventListener("click", e => {
    if (e.target.closest("#cmp-swap")) { [cmpA, cmpB] = [cmpB, cmpA]; cmpGo(); return; }
    const b = e.target.closest("[data-cmp]"); if (!b) return;
    const n = b.dataset.cmp;
    if (lc(cmpA) !== lc(n)) { cmpB = cmpA ? cmpA : lc(cmpB) !== lc(n) ? cmpB : ""; cmpA = n; }
    if (dlg) dlg.close ? dlg.close() : dlg.removeAttribute("open");
    cmpGo();
  });

  // Where a player's points came from (Astra review, 2026-12-14): one row per mode with the sheet's mode score, opening to
  // the sheet's kills, deaths, objective stat, maps or rounds, and the scoring tab's formula written out with those numbers.
  // Every number, including each "= result", is the sheet's own value; the formula text (config.js scoring) only explains it.
  const ruleOf = m => (C.scoring || {})[String(m || "").toUpperCase()] || null;
  const fx = v => String(Number(v));
  const nv = v => v ?? "—";
  function calcText(r, k, d, o, n, unit) {
    if (!r || k == null || d == null) return "";
    const obj = o == null ? "" : r.o === 0.1 ? ` + ${o} ÷ 10` : ` + ${fx(r.o)} × ${o}`;
    const sum = `${fx(r.k)} × ${k} − ${r.d === 1 ? d : fx(r.d) + " × " + d}${obj}`;
    return n == null || (n === 1 && unit === "map") ? sum : `(${sum}) ÷ ${n} ${unit}${n === 1 ? "" : "s"}`;
  }
  function breakdownView(bd, score) {
    const add = (maps, c) => maps.reduce((a, x) => a + (x[c] || 0), 0);
    const all = bd.modes.flatMap(m => m.maps);
    const kd = ms => { const k = add(ms, 1), d = add(ms, 2); return d ? (k / d).toFixed(2) : k ? k.toFixed(2) : "—"; };
    const rows = bd.modes.map(m => {
      const r = ruleOf(m.mode), per = r ? r.per : "map", name = modeName(m.mode);
      const K = m.k ?? add(m.maps, 1), Dd = m.d ?? add(m.maps, 2), O = m.obj ?? add(m.maps, 3);
      const calc = calcText(r, K, Dd, O, m.n, per === "round" ? "team round" : "team map");
      const snd = per === "round";
      const mapRows = m.maps.map(x => { const c = calcText(r, x[1], x[2], x[3], snd ? x[5] : 1, snd ? "round" : "map");
        return `<tr><td>${oppFull(x[0])}${x[8] ? `<span class="event-map-name">${esc(x[8])}</span>` : ""}</td><td class="num">${nv(x[1])}</td><td class="num">${nv(x[2])}</td><td class="num">${nv(x[3])}</td>${snd ? `<td class="num">${nv(x[5])}</td>` : ""}<td class="num"><b>${pointValue(x[4])}</b></td></tr>
          ${c ? `<tr class="clc"><td colspan="${snd ? 6 : 5}"><code>${esc(c)} = ${pointValue(x[4])}</code></td></tr>` : ""}`; }).join("");
      return `<details class="bdx"><summary><span class="bdn"><span>${esc(name)}</span><span class="sub">${m.maps.length} map${m.maps.length === 1 ? "" : "s"} played${m.n != null ? ` · team ${m.n} ${per}${m.n === 1 ? "" : "s"}` : ""}</span></span><b>${pointValue(m.avg)}</b><span class="car" aria-hidden="true">▾</span></summary>
        <div class="bdin"><div class="kvs"><span class="kv"><span>Kills</span><b>${nv(K)}</b></span><span class="kv"><span>Deaths</span><b>${nv(Dd)}</b></span><span class="kv"><span>${esc(r ? r.obj : "Objective")}</span><b>${nv(O)}</b></span>${m.n != null ? `<span class="kv"><span>Team ${per}s</span><b>${m.n}</b></span>` : ""}</div>
        ${calc ? `<p class="calc"><span class="sub">${esc(name)} score</span><code>${esc(calc)} = ${pointValue(m.avg)}</code></p>` : ""}
        ${m.maps.length ? `<table class="maps bdt"><thead><tr><th>Map vs</th><th class="num">K</th><th class="num">D</th><th class="num">${esc(r ? r.objShort : "Obj")}</th>${snd ? `<th class="num">Rnds</th>` : ""}<th class="num">Pts</th></tr></thead><tbody>${mapRows}</tbody></table>`
          : `<p class="empty">No ${esc(name)} maps played yet.</p>`}
        ${snd ? `<p class="fine">S&amp;D counts every round of the period together: the mode score is all S&amp;D points divided by the team's S&amp;D rounds, not an average of the map scores.</p>`
          : `<p class="fine">The mode score is the total of every ${esc(name)} map divided by the team's ${esc(name)} maps.</p>`}</div></details>`;
    }).join("");
    const parts = bd.modes.map(m => `<span>${esc(modeName(m.mode))} <b>${pointValue(m.avg)}</b></span>`).join(`<span class="op">+</span>`);
    return `<h3 class="pm">Where the points came from</h3>
      <div class="kvs kd"><span class="kv all"><span>Overall K/D</span><b>${kd(all)}</b></span>${bd.modes.map(m => `<span class="kv"><span>${esc(modeName(m.mode))}</span><b>${kd(m.maps)}</b></span>`).join("")}</div>
      <div class="bdl">${rows}</div>
      <p class="bdsum">${parts}${score != null ? `<span class="op">=</span><span>Score <b>${pointValue(score)}</b></span>` : ""}</p>
      <p class="fine">Tap a mode for kills, deaths, objectives and the formula. Every number is the league sheet's; it adds unrounded values, so a sum of the rounded numbers can be off by 0.01. <a href="#scoring" data-close>How scoring works ›</a></p>`;
  }
  // Player sheet: how a player got their points, using only values the sheet already calculated.
  const MODES = { HP: "Hardpoint", SND: "Search and Destroy", HJ: "Hijack", CTRL: "Control", CTL: "Control" };
  const modeName = m => MODES[String(m || "").toUpperCase()] || m;
  // Plain-language explainers (display only).
  const AVG_NOTE = `<details class="info"><summary>About these numbers</summary><p>This week's score is a player's fantasy points for the whole scoring week, using every map they played. Season avg is their average points per series across the season. They measure different things, so the two numbers usually won't match.</p><p>Official totals use full-precision scores, so rounded starter scores can add up a hundredth off the total.</p></details>`;
  // Longer explanations stay one tap away instead of sitting on the page.
  const howto = html => `<details class="info"><summary>How this works</summary><p>${html}</p></details>`;
  // Series chart uses only scored, tagged columns in sheet order.
  function formGraph(st, label) {
    const rows = (st?.series || []).filter(r => r.periodId && Number.isFinite(r.score));
    if (!rows.length) return "";
    const scores = rows.map(r => r.score), low = Math.min(...scores), high = Math.max(...scores);
    const dots = rows.map((r,i) => [rows.length === 1 ? 150 : 8 + i * 284 / (rows.length - 1),
      high === low ? 47 : 84 - 74 * (r.score - low) / (high - low)]);
    return `<div class="formgraph"><div class="mhead"><strong>Series performance</strong><span class="sub">${label ? esc(label) + " · " : "Last "}${rows.length} series</span></div>
      <svg viewBox="0 0 300 96" aria-hidden="true"><path d="M8 10H292 M8 47H292 M8 84H292" stroke="currentColor" opacity=".15"/>
      <polyline points="${dots.join(" ")}" fill="none" stroke="#5ee9c1" stroke-width="2.5"/>
      ${dots.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="3" data-dot="${i}"/>`).join("")}</svg>
      <input aria-label="Series number" type="range" min="1" max="${rows.length}" value="${rows.length}" ${rows.length===1?"disabled":""}>
      ${rows.map((r,i)=>`<div class="pointinfo" ${i===rows.length-1?"":"hidden"}><b>${pointValue(r.score)} pts</b> · #${i+1} · ${esc(periodName(r.periodId))}${r.opp?" vs "+opponentLabel(r.opp,r.oppLogo):""}</div>`).join("")}</div>`;
  }
  function pickPoint(el,n) {
    const box=el.closest(".formgraph"), slider=box.querySelector("input");
    slider.value=Math.max(1,Math.min(+slider.max,n));
    box.querySelectorAll(".pointinfo").forEach((p,i)=>p.hidden=i+1!==+slider.value);
    box.querySelectorAll("circle").forEach((p,i)=>p.classList.toggle("focus",i+1===+slider.value));
    slider.setAttribute("aria-valuetext",box.querySelector(".pointinfo:not([hidden])").textContent);
  }
  document.addEventListener("input",e=>{if(e.target.matches(".formgraph input")) pickPoint(e.target,e.target.value);});
  document.addEventListener("click",e=>{
    const svg=e.target.closest(".formgraph svg"); if(!svg)return;
    const rect=svg.getBoundingClientRect(), count=svg.querySelectorAll("circle").length;
    pickPoint(svg,1+Math.round(((e.clientX-rect.left)*300/rect.width-8)*(count-1)/284));
  });
  function titleBadge(t) {
    return `<span class="titles" data-titles="${esc(t.id)}"></span>`;
  }
  function fillTitles(){
    if(!HIST) return;
    document.querySelectorAll("[data-titles]").forEach(el=>{
      const years=HIST.seasons.filter(x=>ownerId(x.champion)===el.dataset.titles).map(x=>x.year);
      if(years.length){el.textContent=el.dataset.long!=null?(years.length>1?years.length+"× champion":"Champion"):" 🏆"+(years.length>1?"×"+years.length:""); el.title="Champion · "+years.join(", ");el.setAttribute("aria-label",el.title);}
    });
  }
  function personal(t){
    const weeks=(D.weeks||[]).filter(w=>w.owner===t.id && w.periodId!==D.period.id && w.status!=="final" && team(w.opp));
    const current=(D.weeks||[]).find(w=>w.periodId===D.period.id && w.owner===t.id);
    const next=weeks.filter(w=>w.week>(current?.week||0)).sort((a,b)=>a.week-b.week).slice(0,3);
    const moves=(D.transactions||[]).filter(m=>m.teamId===t.id);
    return `<section class="personal"><div class="mhead"><h2>Up next</h2><a href="#schedule">Schedule ›</a></div>
      ${next.map(w=>`<a class="upgame" href="#${esc(w.opp)}">${crest(team(w.opp))}<strong>${tname(team(w.opp))}</strong><span>${esc(periodName(w.periodId))}</span></a>`).join("")||'<p class="fine">Waiting for the next opponent.</p>'}
      <div class="mhead"><h3>Your roster moves</h3><a href="#moves">Manage ›</a></div>
      ${moves.length?txListOf(moves,3,t.id):`<p class="fine">${D.transactions?"No moves logged yet.":"Move history unavailable."}</p>`}</section>`;
  }
  function cdlRail(){
    const live=m=>D.live && D.bpFromFeed && !$(".snapshot") && !m.w && /^(live|ongoing|in[ _-]?progress|started)$/i.test(m.st);
    const games=(D.bp||[]).filter(m=>(m.t1||m.t2)&&Number.isFinite(Date.parse(m.start)));
    const byTime=(a,b)=>Date.parse(a.start)-Date.parse(b.start);
    const now=games.filter(live), upcoming=games.filter(m=>!m.w&&!live(m)&&Date.parse(m.start)>Date.now()).sort(byTime);
    const last=games.filter(m=>m.w).sort((a,b)=>byTime(b,a));
    const rows=[...now,...upcoming.slice(0,4),...last.slice(0,4)];
    if(!rows.length)return "";
    return `<div class="cdlrail" aria-label="CDL scoreboard" tabindex="0"><a href="#schedule">CDL ›</a>${rows.map(m=>{
      const score=(live(m)||m.w)&&m.s1!=null&&m.s2!=null?esc(m.s1)+"–"+esc(m.s2):"vs";
      return `<div><small class="${live(m)?"onair":""}">${live(m)?"● Live":m.w?"Final":esc(etFull(m.start))}</small>${esc(m.t1||"TBD")} <b>${score}</b> ${esc(m.t2||"TBD")}</div>`;
    }).join("")}</div>`;
  }
  // Breaking Point provides Challengers portraits and a fallback for CDL players.
  const portraits={
  "owake": "2025/Champs/BOS/Owakening_Champs.webp",
  "abuzah": "2026/m1/Abuzah.webp",
  "abe": "2026/m1/Abe.webp",
  "diamondcon": "2024/Photos/diamondcon%20(1).webp",
  "o4": "2026/m1/O4.webp",
  "renegade": "2026/Renegade_Halo.webp",
  "cleanx": "2026/m1/CleanX.webp",
  "super": "2026/m1/SupeR.webp",
  "dashy": "2026/m1/Dashy.webp",
  "drazah": "2026/m1/Drazah.webp",
  "hydra": "2026/m1/HyDra.webp",
  "simp": "2026/m1/Simp.webp",
  "shotzzy": "2026/m1/Shotzzy.webp",
  "renkor": "2026/m1/RenKoR.webp",
  "huke": "2026/m1/Huke.webp",
  "mercules": "2026/m1/Mercules.webp",
  "abezy": "2026/m1/Abezy.webp",
  "insight": "2026/m1/Insight.webp",
  "prolute": "2022/Prolute_2023.webp?t=2024-01-23T22%3A07%3A06.189Z",
  "mettalz": "2026/m1/MettalZ.webp",
  "lurqxx": "2026/m1/Lurqxx.webp",
  "ghosty": "2026/m1/Ghosty.webp",
  "sib": "2026/m1/Sib.webp",
  "skyz": "2026/m1/Skyz.webp",
  "lunarz": "2026/m1/Lunarz.webp",
  "kremp": "2026/m1/Kremp.webp",
  "nium": "2026/m2_quals/Nium.webp",
  "nejra": "2026/m2_quals/Nejra.webp",
  "spart": "2025/Major%204/SPART.webp",
  "snoopy": "2026/m1/Snoopy.webp",
  "purj": "2026/m1/Purj.webp",
  "scrap": "2026/m1/Scrap.webp",
  "prodahh": "CDC/Prodahh_CCL.webp?t=2024-12-10T06%3A12%3A27.307Z",
  "mamba": "2026/m1/Mamba.webp",
  "teej": "2026/m1/TJHaLy.webp",
  "estreal": "2026/m1/Estreal.webp",
  "wevy": "2026/m4_quals/Wevy_2026.webp",
  "reeal": "2026/m1/ReeaL.webp",
  "craze": "2026/m1/Craze.webp",
  "envoy": "2026/m1/Envoy.webp",
  "nastie": "2026/m1/Nastie.webp",
  "neptune": "2026/m1/Neptune.webp",
  "ruper": "CDC/Ruper_2023.webp?t=2024-12-10T06%3A07%3A23.045Z",
  "gwinn": "2026/m1/Gwinn.webp",
  "pred": "2026/m1/Pred.webp",
  "gio": "2025/Major%201/MIN/Gio_F_M1.webp",
  "cammy": "2026/m1/Cammy.webp",
  "kismet": "2026/m1/KiSMET.webp",
  "cellium": "2026/m1/Cellium.webp",
  "kips": "2026/KipsTor.webp",
  "dk": "2026/dk2.png",
  "ethan": "2026/ethanpf.png",
  "decieves": "2026/m1/JoeDeceives.webp",
  "vik": "2026/vikpf.png",
  "iconz": "2026/iconzpf.png",
  "flames": "2024/Photos/LAG_Flames_2024.webp"
};
  // Official roster headshot IDs from https://callofdutyleague.com/en-us/teams.
  const cdlPortraits = {
    nejra:744, owake:227, renegade:749, skyz:120,
    accuracy:66, arian:735, cammy:36, insight:264, lurqxx:734, majormaniak:33, pred:425,
    alluka:750, crowder:557, hydra:262, scrap:517, simp:37,
    abe:738, loony:583, prolute:522, spart:222, teej:97,
    abezy:94, dk:751, envoy:111, ghosty:572, nadeshot:585, shanee:338,
    estreal:582, nastie:426, neptune:266, nium:742, seany:107,
    methodzsick:730, mettalz:578, reeal:551, snoopy:577, super:539,
    dashy:98, huke:51, karma:74, mercules:732, shotzzy:42,
    o4:586, abuzah:542, brack:49, drazah:229, decieves:550, rambo:388, sender:213,
    cellium:35, exceed:217, kismet:50, kremp:576, qk4b:728, sib:268,
    cleanx:65, ethan:752, flux:737, kips:747, renkor:729,
    atura:115, mamba:736, nemi:753, vik:754, wevy:748
  };
  function portrait(p){
    const key=String(p.player || "").trim().toLowerCase();
    const alias={tjhaly:"teej",tjhaley:"teej",scrappy:"scrap",deceives:"decieves",joedeceives:"decieves",owakening:"owake",nemensions:"nemi","04":"o4"};
    const name=Object.hasOwn(alias,key)?alias[key]:key;
    const cdlId=Object.hasOwn(cdlPortraits,name)?cdlPortraits[name]:null;
    const path=Object.hasOwn(portraits,name)?portraits[name]:null;
    // The app's own small copy (logos/faces) loads first; the full-size official picture is the backup.
    const official=cdlId?`https://telescope.callofduty.com/ts/codp/content/cdl/en/headshots/${cdlId}.png`:"";
    const remote=official||(path?`https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/render/image/public/players/${path.split("?")[0]}?width=128&height=128&resize=cover`:"");
    const src=remote?`logos/faces/${name}.webp`:"", fallback=remote;
    const badge=`<span class="initials" aria-hidden="true">${esc(key.slice(0,2).toUpperCase())}</span>`;
    const image=src?`<img class="face" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="" src="${esc(src)}"${fallback?` data-face-fallback="${esc(fallback)}"`:""}>`:"";
    return `<span class="portrait">${badge}${image}</span>`;
  }
  function miniFace(n) {
    return n ? `<span class="miniFace" aria-hidden="true">${portrait({player:n})}</span>` : "";
  }
  // Rebuild once per feed so name-only cards follow roster changes and aliases.
  let crestFeed;
  const crestIndex = new Map();
  function playerTeamInfo(value) {
    if (!value || !D) return null;
    const key = n => canonName(String(n || "").trim()).toLowerCase();
    if (crestFeed !== D) {
      crestFeed = D;
      crestIndex.clear();
      const add = p => { if (p.proTeam) crestIndex.set(key(p.player), p); };
      (D.stats || []).forEach(add);
      for (const l of D.lineups || []) {
        (l.starters || []).forEach(add);
        (l.bench || []).forEach(add);
      }
    }
    const playerKey = key(value.player || value);
    const mapped = D.playerTeams?.[playerKey];
    const p = value.proTeam || value.pro ? value : crestIndex.get(playerKey) || (mapped ? {proTeam:mapped} : null);
    if (!p) return null;
    const raw = p.proTeam || p.pro;
    const name = (C.proCodes || {})[String(raw).toUpperCase()] || raw;
    if (!name || /^(?:FA|Free Agent|N\/A|Unknown|TBD|—|-)$/i.test(name)) return null;
    const logo = D.teamAssets?.[key(name)] || (name === raw && (p.proTeamLogo || p.logo)) || "logos/pro/" + proSlug(name) + ".png";
    return {name, logo};
  }
  function playerCrest(value) {
    const info = playerTeamInfo(value);
    return info ? `<span class="playerCrest" role="img" aria-label="${esc(info.name)}">${proBadge(info.name,info.logo)}</span>` : "";
  }
  function roleBadge(player, role) {
    return `<span class="playerRole">${playerCrest(player)}<span class="tag ${roleCls(role)}">${esc(role)}</span></span>`;
  }
  function playerName(n) { return miniFace(n) + esc(n); }
  function playerLabel(n) { return playerName(n) + playerCrest(n); }
  function playerList(names) { return names.map(playerLabel).join(", "); }
  document.addEventListener("load",e=>{if(e.target.matches?.(".face"))e.target.classList.add("ready");},true);
  document.addEventListener("error", e => {
    const img = e.target;
    if (!img.matches?.(".face")) return;
    const fallback = img.dataset.faceFallback;
    if (fallback) {
      delete img.dataset.faceFallback;
      img.src = fallback;
    } else {
      img.remove();
    }
  }, true);
  function bracket(){
    const rows=D.weeks||[], seeds=[1,2,3,4].map(i=>D.teams.find(t=>Number(t.standing)===i));
    const games=pattern=>{
      const seen=new Set();
      return rows.filter(w=>{
        if(!pattern.test(w.periodId)||!team(w.owner)||!team(w.opp)||seen.has(w.owner)||seen.has(w.opp))return false;
        seen.add(w.owner);seen.add(w.opp);return true;
      });
    };
    const semi=games(/^4\.3$/i), final=games(/^(m4|major ?4)$/i)[0];
    const winner=g=>g?.status==="final" ? team(g.result==="W"?g.owner:g.result==="L"?g.opp:"") : null;
    const pair=(game,a,b)=>{
      const cell=(t,score,win,placeholder)=>`<div class="${win?"advance":""}">${t?crest(t)+tname(t):placeholder}<b>${Number.isFinite(score)?ownerPoints(score):""}</b></div>`;
      const done=game?.status==="final";
      return `<div class="duel">${cell(game?team(game.owner):a,game?.points,done&&game.result==="W","Winner 1")}${cell(game?team(game.opp):b,game?.against,done&&game.result==="L","Winner 2")}${game?`<small>${done?"Final":"Scheduled · unofficial"}</small>`:""}</div>`;
    };
    if(!semi.length && seeds.some(t=>!t))return "";
    return `<section><h2>Playoff bracket</h2><p class="fine">${semi.length?"Workbook matchups · winners in green":"If the season ended today · 1 vs 4 and 2 vs 3"}</p>
      <div class="playtree"><div><h3>Semifinals</h3>${pair(semi[0],seeds[0],seeds[3])}${semi.length===1?"":pair(semi[1],seeds[1],seeds[2])}</div>
      <div><h3>🏆 Major 4</h3>${pair(final,winner(semi[0]),winner(semi[1]))}</div></div></section>`;
  }
  function scoreNodes(){
    const values=new Map();
    document.querySelectorAll("#view .mtot,#view .pc[data-player] .sc,#view .mp-card[data-player] .sc").forEach(el=>{
      const card=el.closest("[data-player]");
      const key=card?.dataset.matchPeriod ? card.dataset.matchPeriod + "/" + card.dataset.matchOwner + "/" + card.dataset.player : card?.dataset.player || el.closest(".mh")?.querySelector("a")?.hash;
      if(key)values.set(key,{el,value:el.textContent.trim()});
    });
    return values;
  }
  // Player dashboard: display-only analytics, shared by Event, Matchup and player popups.
  const dashNumber = (v, digits=2) => Number.isFinite(v) ? v.toFixed(digits) : "—";
  const dashMetric = (label, value) => `<div class="pd-metric"><span>${esc(label)}</span><strong>${value}</strong></div>`;
  const dashRank = r => r ? "#"+r.position+" <small>of "+r.count+"</small>" : "—";
  function dashboardWeek(g, st, bd, series, score) {
    const a = window.FGBF_PLAYER_DASHBOARD, sums = a.summarize([{id:g.id,breakdown:bd}]).overall;
    const ss = a.seriesSummary(series), rank = bd && score===bd.score ? a.rank(score,Object.values(eventStats(g)).map(p=>p.score)) : null;
    return `<div class="pd-week-grid">${dashMetric("Event rank",dashRank(rank))}${dashMetric("Avg / series",pointValue(ss.avg))}${dashMetric("Series played",ss.count || "—")}${dashMetric("Maps played",sums.maps || "—")}${dashMetric("Event K/D",dashNumber(sums.kd))}${dashMetric("Best series",pointValue(ss.best?.score))}</div>`;
  }
  function completedDashboardPeriods() {
    return matchupPeriods().filter(g=>g.final || (g.id === D.period.id && matchupPhase(g) !== "up"));
  }
  function seasonData(name) {
    const key = canonName(name).toLowerCase(), a = window.FGBF_PLAYER_DASHBOARD;
    const st = (D.stats || []).find(p=>canonName(p.player).toLowerCase()===key), ss=a.seriesSummary(st?.series);
    const periods = completedDashboardPeriods();
    const entries = [], missing = [], waiting = [];
    for(const g of periods) {
      const current = g.id === D.period.id, slot = eventArchives.get(g.id);
      const data = current ? D.breakdown : slot?.data;
      if (!data) { (slot?.failed || !C.feedUrl ? missing : waiting).push(g.id); continue; }
      const bd=data[key];
      if (!bd?.modes?.some(m=>m.maps?.length) && (st?.series || []).some(s=>s.periodId===g.id && Number.isFinite(s.score))) {missing.push(g.id); continue;}
      entries.push({id:g.id,breakdown:bd});
    }
    const totals = a.summarize(entries), all=totals.overall;
    const playedStats=(D.stats||[]).filter(p=>p.series?.some(r=>r.periodId&&Number.isFinite(r.score)));
    const rank=ss.count ? a.rank(st?.avg,playedStats.map(p=>p.avg)) : null;
    const fmt = v=>dashNumber(v), n=v=>Number.isFinite(v)?String(v):"—";
    const card = m=>{
      const r=ruleOf(m.mode), snd=m.mode==="SND";
      const obj = r?.obj || "Objectives";
      return `<article class="pd-mode"><div class="pd-mode-head"><h4>${esc(modeName(m.mode))}</h4><span>${n(m.maps)} maps</span></div>
        <div class="pd-mode-kd"><strong>${fmt(m.kd)}</strong><span>K/D</span></div>
        <div class="pd-mode-stats">${dashMetric("Kills",m.paired?n(m.kills):"—")}${dashMetric("Deaths",m.paired?n(m.deaths):"—")}
        ${dashMetric(snd?"Kills / round":"Kills / map",fmt(snd?m.killsPerRound:m.killsAvg))}${dashMetric(snd?"Deaths / round":"Deaths / map",fmt(snd?m.deathsPerRound:m.deathsAvg))}
        ${dashMetric(obj,m.objectiveMaps?n(m.objectives):"—")}${dashMetric(obj+" / map",fmt(m.objAvg))}${dashMetric("Mean map points",pointValue(m.pointsAvg))}${snd?dashMetric("Rounds",m.rounds?n(m.rounds):"—"):""}</div>
        ${m.paired!==m.maps || m.objectiveMaps!==m.maps || (snd&&m.roundMaps!==m.paired)?'<p class="pd-small">Some map stats missing; averages use available data.</p>':""}</article>`;
    };
    return { st, ss, periods, entries, missing, waiting, totals, rank, card };
  }
  function dashboardSeasonContents(name) {
    const { st, ss, periods, entries, missing, waiting, totals, rank, card } = seasonData(name), all = totals.overall;
    const fmt = v=>dashNumber(v), n=v=>Number.isFinite(v)?String(v):"—";
    const coverage = periods.length ? `${entries.length} of ${periods.length} played/final periods checked` : "No played periods yet";
    return `<div class="pd-section-head"><h3>Season performance</h3><span class="pd-small">${esc(coverage)}</span></div>
      <div class="pd-season-grid">${dashMetric("Season avg / series",pointValue(st?.avg))}${dashMetric("Fantasy rank",dashRank(rank))}
      ${dashMetric("Last 5 series avg",pointValue(ss.last5))}${dashMetric("Overall K/D",fmt(all.kd))}
      ${dashMetric("Kills",all.paired?n(all.kills):"—")}${dashMetric("Deaths",all.paired?n(all.deaths):"—")}
      ${dashMetric("Maps",all.maps || "—")}${dashMetric("Series",ss.count || "—")}</div>
      ${ss.count>1?`<div class="trend"><div class="mhead"><strong>Season form</strong><span class="sub">Series points · dashed = season average</span></div>${spark(st.series.filter(r=>r.periodId&&Number.isFinite(r.score)).map(r=>r.score),300,70,st.avg)}</div>`:""}
      ${ss.best?`<p class="pd-best"><span>Season best series</span><strong>${pointValue(ss.best.score)}</strong>${opponentLabel(ss.best.opp,ss.best.oppLogo)}<small>${esc(periodName(ss.best.periodId))}</small></p>`:""}
      ${waiting.length?`<p class="pd-small" role="status">Loading ${waiting.length} historical period${waiting.length===1?"":"s"}… Season map totals are partial.</p>`:""}
      ${missing.length?`<p class="pd-small">Incomplete map coverage for ${missing.length} period${missing.length===1?"":"s"}. Totals reflect available data.</p>`:""}
      ${missing.some(id=>eventArchives.get(id)?.failed)?'<button type="button" class="pbtn" data-season-retry>Retry unavailable archives</button>':""}
      <h3 class="pm">Season by game mode</h3>
      ${totals.modes.length?`<div class="pd-mode-grid">${totals.modes.map(card).join("")}</div>`:'<p class="empty">Season map statistics will appear when available.</p>'}
      ${all.paired!==all.maps?'<p class="pd-small">Overall K/D uses maps with both kills and deaths recorded.</p>':""}
      ${all.maps?'<p class="pd-small">K/D = total kills ÷ total deaths. Season averages use the workbook’s official series points. Mean map points are the arithmetic mean of recorded map points, not the official fantasy scoring formula.</p>':""}`;
  }
  function dashboardSeason(name) {
    return `<section class="pd-season" data-season-player="${esc(name)}">${dashboardSeasonContents(name)}</section>`;
  }
  function dashboardPeriodPicker(name,g) {
    const periods=matchupPeriods().filter(p=>p.final || p.id===D.period.id);
    if (!periods.some(p=>p.id===g.id)) periods.push(g);
    return `<label class="pd-period"><span>Scoring period</span><select data-dashboard-period="${esc(name)}">${periods.slice().reverse().map(p=>`<option value="${esc(p.id)}"${p.id===g.id?" selected":""}>${esc(periodName(p.id))}</option>`).join("")}</select></label>`;
  }
  function visibleSeasonPanels() {
    return [...document.querySelectorAll("[data-season-player]")].filter(el=>!el.closest("dialog") || el.closest("dialog").open);
  }
  function updateSeasonPanels() {
    visibleSeasonPanels().forEach(el=>{el.innerHTML=(el.dataset.seasonLook ? seasonMapsNew : dashboardSeasonContents)(el.dataset.seasonPlayer);});
  }
  let seasonPump = false;
  async function pumpSeasonArchives() {
    if(seasonPump || !C.feedUrl || !visibleSeasonPanels().length) return;
    seasonPump=true;
    try {
      while(visibleSeasonPanels().length) {
        if([...eventArchives.values()].some(s=>!s.data&&!s.failed)) break;
        const next=completedDashboardPeriods().slice().reverse().find(g=>g.final&&g.id!==D.period.id&&!eventArchives.has(g.id));
        if(!next) break;
        await loadEventArchive(next);
      }
    } finally { seasonPump=false; }
  }
  document.addEventListener("click",e=>{
    if(!e.target.closest("[data-season-retry]")) return;
    for(const [id,slot] of eventArchives) if(slot.failed) eventArchives.delete(id);
    updateSeasonPanels(); pumpSeasonArchives();
  });
  document.addEventListener("change",e=>{
    const el=e.target.closest("[data-dashboard-period]");
    if(!el) return;
    const g=matchupPeriods().find(p=>p.id===el.value);
    if(!g) return;
    if(el.closest("dialog")) openPlayer(el.dataset.dashboardPeriod,null,null,g.id);
    else location.hash=eventPlayerRoute(g,el.dataset.dashboardPeriod);
  });
  function playerSheet(name, period) {
    const k = canonName(name).toLowerCase();
    const g = matchupPeriods().find(p=>p.id===(period || D.period.id)) || matchupPeriods().find(p=>p.id===D.period.id);
    const active = g.id===D.period.id, phase=matchupPhase(g);
    const lu = active && D.lineups.find(l => l.periodId === D.period.id && [...l.starters, ...(l.bench || [])].some(p => canonName(p.player).toLowerCase() === k));
    const lp = lu && [...lu.starters, ...(lu.bench || [])].find(p => canonName(p.player).toLowerCase() === k);
    const benched = lu && (lu.bench || []).includes(lp);
    const st = (D.stats || []).find(p => canonName(p.player).toLowerCase() === k);
    const bd = phase==="up" ? null : eventStats(g)[k];
    const series = phase==="up" ? [] : eventSeries(st,g);
    const archived = g.final && !active ? Object.values(archivedMatchup(g)?.teams || {}).flatMap(l=>[...l.starters,...(l.bench||[])]).find(p=>canonName(p.player).toLowerCase()===k) : null;
    const score = phase==="up" ? null : bd?.score ?? (lp ? pscoreNum(lp) : archived?.score) ?? null;
    const base = lp || st || { player: name }, r=roleCls(base.role);
    let h = `<header class="ph pd-header">${portrait(base)}<div><h2 class="nm ${r}">${esc(base.player)}</h2>
      <p class="meta">${roleBadge(base, base.role || "Role not set")}<span>${esc(base.proTeam || "")}</span>${lu ? `<span>${tname(team(lu.teamId))}${benched ? " · bench" : ""}</span>` : ""}</p></div>
      <button type="button" class="x" data-close aria-label="Close">✕</button></header>
      <div class="pact">${starBtn(base.player)}<button type="button" class="pbtn" data-cmp="${esc(base.player)}">⇄ Compare</button>${pageBtn(base.player)}</div>
      ${dashboardPeriodPicker(name,g)}
      <div class="ptot pd-score"><span>${esc(periodName(g.id))} score</span><b>${score==null&&lp&&phase!=="up"?pscoreHtml(lp):pointValue(score)}</b>${phaseBadge(g.final?"final":"provisional",phase)}</div>
      ${dashboardWeek(g,st,bd,series,score)}`;
    if (benched) h += '<p class="fine top">Bench: this score does not count toward the team total.</p>';
    if (lp && lp.flag) h += `<p class="pflag">${flagTag(lp.flag,true)} <span class="sub">${esc(lp.flag.source)}${lp.flag.date ? ", " + esc(lp.flag.date) : ""}.${benched ? "" : " Still in this lineup; the owner can swap them before the next lock."}</span></p>`;
    if(series.length) h += formGraph({...st,series},"Selected period");
    h += '<h3 class="pm">Series and map stats</h3>'+eventSeriesMaps(bd,series);
    h += dashboardSeason(base.player);
    if (bd?.modes?.length) h += breakdownView(bd,score);
    else h += `<p class="empty">${phase==="up"?"This period has not started.":g.final&&!active&&!eventArchives.get(g.id)?.failed?"Loading archived map stats…":"Map-by-map stats for this period aren’t available yet."}</p>`;
    h += `<details class="pd-more"><summary>Full season game log &amp; scoring averages</summary>${gameLog(st||base,active?bd:null)}${AVG_NOTE}`;
    if (st) {const cell=(l,v)=>v==null?"":`<span class="kv"><span>${l}</span><b>${pointValue(v)}</b></span>`;
      h += `<div class="kvs">${cell("Win",st.win)}${cell("Loss",st.loss)}${cell("S1",st.s1)}${cell("S2",st.s2)}${cell("S3",st.s3)}${cell("S4+",st.s4)}${cell("Online",st.online)}${cell("LAN",st.lan)}</div>`;
    }
    return h+"</details>";
  }
  // Trend line (inline SVG) of the sheet's per-series points. Display only.
  function spark(v, w, h, avg, mini) {
    const lo = Math.min(...v, avg ?? Infinity), hi = Math.max(...v, avg ?? -Infinity), pad = mini ? 2 : 6, span = hi - lo || 1;
    const X = i => pad + i * (w - 2 * pad) / Math.max(1, v.length - 1), Y = y => h - pad - (y - lo) * (h - 2 * pad) / span;
    const pts2 = v.map((y, i) => `${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join(" "), up = v[v.length - 1] >= (avg ?? v[0]);
    return `<svg class="spark${mini ? " mini" : ""} ${up ? "up" : "dn"}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Trend: ${v.map(x => x.toFixed(1)).join(", ")}">
      ${typeof avg === "number" ? `<line x1="${pad}" x2="${w - pad}" y1="${Y(avg).toFixed(1)}" y2="${Y(avg).toFixed(1)}" class="avg"/>` : ""}
      <polyline points="${pts2}" class="ln"/>${mini ? `<circle cx="${X(v.length - 1).toFixed(1)}" cy="${Y(v[v.length - 1]).toFixed(1)}" r="2.2" class="dot"/>` : v.map((y, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="3" class="dot"><title>${y.toFixed(2)}</title></circle>`).join("")}</svg>`;
  }
  const dlg = $("#pd");
  let generalPlayerContext = null;
  function openPlayer(name, period, id, selected) {
    if (!dlg || !D) return;
    const g = period && matchupPeriods().find(x => x.id === period);
    matchupPlayerContext = g ? {name,period,id} : null;
    const chosen = selected || D.period.id;
    generalPlayerContext = g ? null : {name,period:chosen};
    const pg = matchupPeriods().find(x=>x.id===chosen);
    if (!g && pg?.final && pg.id!==D.period.id) loadEventArchive(pg);
    if (g?.final && g.id !== D.period.id) loadEventArchive(g);
    dlg.innerHTML = `<div class="pbody">${g ? matchupPlayerSheet(name,g,id) : playerSheet(name,chosen)}</div>`;
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", ""); }
    dlg.scrollTop = 0; pumpSeasonArchives();
  }
  // Following the link to the full page closes the sheet (also when the page behind it is already that player).
  document.addEventListener("click", e => { if (e.target.closest("[data-ppage]") && dlg) dlg.close ? dlg.close() : dlg.removeAttribute("open"); });
  dlg?.addEventListener("close", () => {matchupPlayerContext = null; generalPlayerContext=null;});
  document.addEventListener("click", e => {
    if (e.target.closest("[data-close]") || e.target === dlg) { dlg.close ? dlg.close() : dlg.removeAttribute("open"); return; }
    const el = e.target.closest("[data-player]");
    if (el && !e.target.closest("a")) openPlayer(el.dataset.player, el.dataset.matchPeriod, el.dataset.matchOwner,el.dataset.statPeriod);
  });
  document.addEventListener("keydown", e => {
    const el = e.target.closest && e.target.closest("[data-player]");
    if (el && (e.key === "Enter" || e.key === " ") && el.tagName !== "BUTTON") { e.preventDefault(); openPlayer(el.dataset.player, el.dataset.matchPeriod, el.dataset.matchOwner,el.dataset.statPeriod); }
  });

  // Transactions (adds/drops) logged in the workbook's Transactions tab. null = the feed doesn't carry the tab yet.
  function txList(n, me) {
    const tx = D.transactions; if (tx == null) return `<p class="empty">Transactions will show here soon.</p>`;
    if (!tx.length) return `<p class="empty">No moves logged yet.</p>`;
    return txListOf(tx, n, me);
  }
  const txDate = v => { const m = String(v || "").match(/^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d{1,2}:\d\d)(?::\d\d)?\s*([AP]M)?)?$/i);
    return !m ? v : ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m[2] - 1] + " " + Number(m[3]) + (m[4] ? ", " + m[4] + (m[5] ? " " + m[5].toUpperCase() : "") + " ET" : ""); };
  function txListOf(tx, n, me) {
    return `<ul class="txl">${tx.slice(0, n).map(x => { const t = team(x.teamId);
      return `<li class="${x.teamId === me ? "mine" : ""}">${t ? crest(t) : ""}<span class="txb"><span class="txh"><b>${t ? tname(t) : esc(x.teamId)}</b><span class="txt">${esc(x.type || "Move")}</span><span class="txd">${esc(txDate(x.date))}</span></span>
        ${x.added ? `<span class="txa">+ <span data-player="${esc(x.added)}" class="plink">${playerLabel(x.added)}</span></span>` : ""}${x.dropped ? `<span class="txr">− ${playerLabel(x.dropped)}</span>` : ""}</span></li>`; }).join("")}</ul>`;
  }

  // Playoff picture: seeds are the Standings 2.0 order; status ("In contention"/"Eliminated") and the clinch number
  // ("Clinched" or wins+5th-place losses needed) are the sheet's own columns J and V. Top 4 per the sheet's formula.
  function playoffView() {
    const me = myTeam(), ts = D.teams.slice().sort((a, b) => (a.standing || 9) - (b.standing || 9));
    if (!ts.some(t => t.playoff || t.clinch != null)) return "";
    const chip = t => t.clinch === "Clinched" ? `<span class="po cl">Clinched</span>` : /elim/i.test(t.playoff || "") ? `<span class="po el">Eliminated</span>` : `<span class="po ic">${esc(t.playoff || "In contention")}</span>`;
    const row = (t, i) => `${i === 4 ? `<li class="cut" aria-hidden="true"><span>Playoff line</span></li>` : ""}<li class="${t.id === me ? "mine" : ""}${i < 4 ? " in" : ""}"><span class="sd">${i < 4 ? i + 1 : "–"}</span>${crest(t)}<span class="pn">${tname(t)}<span class="sub">${record(t.record)}</span></span>${chip(t)}<span class="mn">${typeof t.clinch === "number" ? `<b>${t.clinch}</b><span class="sub">clinch #</span>` : ""}</span></li>`;
    return `<section aria-labelledby="poh"><div class="mhead"><h2 id="poh">Playoff picture</h2><span class="sub">top 4</span></div><ol class="pol">${ts.map(row).join("")}</ol>
      ${howto("Seeds follow the standings. The clinch number is how many of your wins plus losses by the team you need to stay ahead of it takes to lock a top-4 spot.")}</section>`;
  }

  // Power rankings and playoff odds: finished numbers from the feed (feed/Estimates.gs), redone once a week after it goes
  // Final. Each has its own League sub-tab (#power, #odds) and dashed "Estimate" box so it never reads as official standings.
  // Through the first 3 Final weeks the sample is tiny, so both carry an "Early estimate" badge (week = Final weeks so far).
  const EARLY_WEEKS = 3;
  const earlyOf = x => !x || x.week == null || x.week <= EARLY_WEEKS;
  const earlyTag = x => earlyOf(x) ? `<span class="earlytag" title="Only ${Number(x && x.week) || 0} Final week${Number(x && x.week) === 1 ? "" : "s"} so far">Early estimate</span>` : "";
  const earlyNote = x => earlyOf(x) ? `<p class="earlynote"><b>Early estimate.</b> It leans on roster strength and will move a lot until week ${EARLY_WEEKS}.</p>` : "";
  const estMissing = what => `<p class="empty">${what} show here once the league's feed script has worked them out.</p>`;
  function powerView() {
    const e = EST(); if (!e || !e.power || !(e.power.rows || []).length) return estMissing("Power rankings");
    const me = myTeam(), wk = e.power.week ? `after week ${e.power.week}` : "before week 1";
    const pr = e.power.rows.map(r => { const t = team(r.teamId); if (!t) return "";
      const bits = [r.roster != null ? `Roster ${pointValue(r.roster)}` : "", r.form != null ? `Form ${pointValue(r.form)}` : "", r.swing != null ? `Swing ±${r.swing.toFixed(1)}` : ""].filter(Boolean).join(" · ");
      return `<li class="${t.id === me ? "mine" : ""}"><span class="sd">${r.rank}</span>${crest(t)}<span class="pn">${tname(t)}<span class="sub">${bits}</span></span><span class="pmv">${moveTag(r.move)}</span></li>`; }).join("");
    return `<section class="estbox" aria-labelledby="esth"><div class="mhead"><h2 id="esth">Power rankings</h2><span class="tags">${earlyTag(e.power)}${estTag}</span></div>
      ${earlyNote(e.power)}
      <p class="fine top">Roster strength and form ${wk}, not the official <a href="#league">Standings</a>.</p>
      <ol class="pol pr">${pr}</ol>
      ${howto("<b>Roster</b> = the 4 best season averages on the roster (50%). <b>Form</b> = average weekly total over the last 3 Final weeks (35%). <b>Swing</b> = how much weekly totals move, lower is steadier (15%, from week 3). Arrows show the change since last week. Redone each week once it's Final, by the league's feed script.")}</section>`;
  }
  function oddsView() {
    const e = EST(); if (!e || !e.odds || !(e.odds.rows || []).length) return estMissing("Playoff odds");
    const me = myTeam();
    const pctTxt = o => o.official ? o.official : o.pct >= 99.95 ? ">99.9%" : o.pct > 0 && o.pct < 0.05 ? "<0.1%" : `${o.pct.toFixed(1)}%`;
    const od = e.odds.rows.map(o => { const t = team(o.teamId); if (!t) return "";
      const ch = o.change == null || Math.abs(o.change) < 0.05 ? "" : `<span class="mv ${o.change > 0 ? "up" : "dn"}">${o.change > 0 ? "▲" : "▼"}${Math.abs(o.change).toFixed(1)}</span>`;
      return `<li class="${t.id === me ? "mine" : ""}">${crest(t)}<span class="pn">${tname(t)}<span class="sub">proj. ${o.projW.toFixed(1)}–${o.projL.toFixed(1)}</span></span>
        <span class="obar" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, o.pct))}%"></span></span><span class="opct"><b>${pctTxt(o)}</b>${ch}</span></li>`; }).join("");
    return `<section class="estbox" aria-labelledby="oddh"><div class="mhead"><h2 id="oddh">Playoff odds</h2><span class="tags">${earlyTag(e.odds)}${estTag}</span></div>
      ${earlyNote(e.odds)}
      <ol class="pol odds" aria-labelledby="oddh">${od}</ol>
      ${howto(`The rest of the regular season (to week 19) played ${Number(e.odds.sims || 0).toLocaleString("en-US")} times from today's official records. Scores are simulated around each roster's strength, and the top 4 by record, then points scored, make it. “Clinched” and “Eliminated” are official. Redone each week once it's Final.`)}</section>`;
  }

  // All-play records and schedule luck: finished numbers from the feed (feed/AllPlay.gs), Final weeks only, unrounded
  // scores. Not official. Its own page under League, in a dashed "Not official" box; nothing here is worked out on the site.
  function allPlayView() {
    $("#picker").innerHTML = "";
    const a = D.allPlay, me = myTeam(), tag = `<span class="esttag">Not official</span>`;
    const intro = `<p class="fine top">How each team would have done playing <b>all 7 other teams</b> every week. Not the official <a href="#league">Standings</a>.</p>`;
    if (!a) return `<section class="estbox apbox" aria-labelledby="aph"><div class="mhead"><h2 id="aph">All-play standings</h2>${tag}</div>${intro}<p class="empty">All-play numbers will show here soon.</p></section>`;
    if (!a.rows.length) return `<section class="estbox apbox" aria-labelledby="aph"><div class="mhead"><h2 id="aph">All-play standings</h2>${tag}</div>${intro}<p class="empty">No Final weeks yet. The table fills in once week 1 is Final.</p></section>`;
    const luck = v => { const z = Math.abs(v) < 0.005; return `<span class="luck ${z ? "" : v > 0 ? "up" : "dn"}">${z ? "0.00" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(2)}</span>`; };
    const rows = a.rows.map(r => { const t = team(r.teamId); if (!t) return "";
      return `<tr class="${r.teamId === me ? "mine" : ""}"><td class="rk"><b>${r.rank}</b></td><td><a class="tcell" href="#${esc(t.id)}">${crest(t)}<span class="tinfo"><span class="tnm">${tname(t)}${titleBadge(t)}</span><span class="wl">Actual ${record(r.actual)}</span></span></a></td>
        <td class="num"><b>${record(r)}</b><span class="sub">${r.pct == null ? "" : r.pct.toFixed(1) + "%"}</span></td><td class="num">${r.expW.toFixed(2)}</td><td class="num">${luck(r.luck)}</td></tr>`; }).join("");
    const lw = a.lastWeek, wkList = lw ? lw.rows.map(r => { const t = team(r.teamId); if (!t) return "";
      return `<li class="${r.teamId === me ? "mine" : ""}">${crest(t)}<span class="pn">${tname(t)}<span class="sub">${ownerPoints(r.points)} pts</span></span><span class="opct"><b>${record(r)}</b></span></li>`; }).join("") : "";
    const span = a.weeks.length === 1 ? `week ${a.weeks[0]}` : `weeks ${a.weeks[0]}–${a.through} (${a.weeks.length} Final)`;
    return `<section class="estbox apbox" aria-labelledby="aph"><div class="mhead"><h2 id="aph">All-play standings</h2>${tag}</div>${intro}
      <p class="sub apspan">Through ${esc(span)}</p>
      <table class="stand aptab"><thead><tr><th class="rk">#</th><th>Team</th><th class="num">All-play</th><th class="num">Exp. W</th><th class="num">Luck</th></tr></thead><tbody>${rows}</tbody></table>
      ${howto("<b>All-play</b> = wins and losses against every other team's score each Final week; ties are decided on unrounded scores. <b>Exp. W</b> = the wins those scores were worth (all-play win share each week, added up). <b>Luck</b> = actual wins minus expected wins: plus means the schedule helped, minus means it hurt. Actual records come from Standings 2.0. Worked out by the league's feed script.")}
      ${lw ? `<div class="mhead odh"><h2 id="apw">Week ${esc(lw.week)} all-play</h2>${tag}</div><ol class="pol apw" aria-labelledby="apw">${wkList}</ol>` : ""}</section>`;
  }
  const powerPage = () => powerView() + allPlayView();   // one page: power rankings, then all-play
  const oddsPage = () => { $("#picker").innerHTML = ""; return oddsView() + playoffView(); };

  function leagueView() {
    $("#picker").innerHTML = "";
    const dash = v => v == null ? "—" : v;
    const me = myTeam();
    const table = `<section class="fx-stand" aria-labelledby="st"><h2 id="st" class="sr">Standings, official records</h2>
      <table class="stand"><thead><tr><th class="rk">#</th><th>Team</th><th class="num wv">WVR</th><th class="num">PF</th><th class="num">PA</th></tr></thead><tbody>${D.teams.map((t, i) =>
      `${i === 4 ? `<tr class="cutrow"><td colspan="5"><span>Playoff line · top 4</span></td></tr>` : ""}<tr class="${[t.id === me ? "mine" : "", i < 4 ? "in" : ""].filter(Boolean).join(" ")}"><td class="rk"><b>${esc(t.standing)}</b>${moveTag(t.move)}</td><td><a class="tcell" href="#${t.id === me ? "home" : "roster/" + esc(t.id)}">${crest(t)}<span class="tinfo"><span class="tnm">${tname(t)}${titleBadge(t)}</span><span class="wl"><b>${record(t.record)}</b>${stk(t.streak) ? ` · ${stk(t.streak)}` : ""}</span></span></a></td>
        <td class="num wv">${dash(t.waiver)}</td><td class="num">${ownerPoints(t.pf)}</td><td class="num">${ownerPoints(t.pa)}</td></tr>`).join("")}</tbody></table>
      <p class="fine">Official records. Ranked by record, then points scored, then head-to-head. Arrows show the change since last week.</p></section>`;
    const games = `<section aria-labelledby="mu"><div class="mhead"><h2 id="mu">${esc(D.period.label)} matchups</h2><span class="sub">${preEvent() ? "Not started" : "Team totals"}</span></div>${D.matchups.filter(m => m.periodId === D.period.id).map(m => {
      const row = s => { const x = team(s.teamId), ld = m.status === "final" ? m.winnerTeamId === x.id : !preEvent() && m.leaderTeamId === x.id;
        return `<span class="r${ld ? " ld" : ""}">${crest(x)}${tname(x)}</span><span class="s">${totalPoints(m, s)}</span>`; };
      const e = m.status !== "final" ? estMatch(m.home.teamId) : null;
      return `<a class="mini" href="#${esc(m.home.teamId)}">${row(m.home)}${row(m.away)}<span style="grid-column:1/-1">${phaseBadge(m.status)}${e ? ` <span class="estin">est. ${marginText(e, team(m.home.teamId), team(m.away.teamId))} · ${pct0(e.win)}–${100 - pct0(e.win)}%</span>` : ""}</span></a>`;
    }).join("")}</section>`;
    return table + games;   // the playoff picture and bracket live on the Playoffs page
  }

  // ---- League > Activity: every add and drop the workbook's Transactions tab logs, side by side. ----
  function activityView() {
    $("#picker").innerHTML = "";
    const tx = D.transactions;
    if (tx == null) return `<p class="empty">Transactions will show here soon.</p>`;
    if (!tx.length) return `<p class="empty">No moves logged yet.</p>`;
    const side = (name, add) => { if (!name) return `<span class="fx-side"></span>`;
      const p = statOf(name) || liveOf(name) || { player: name }, r = roleCls(p.role);
      return `<button type="button" class="fx-side" data-player="${esc(name)}">${proLogo(p)}<span class="fx-who"><small class="${add ? "add" : "drop"}">${add ? "+ ADD" : "− DROP"}</small><span class="fx-name"><span class="nm ${r}">${esc(name)}</span><span class="tag ${r}">${esc(p.role || "Role not set")}</span></span></span></button>`; };
    return `<h2 class="sr">League activity</h2><ul class="fx-acts">${tx.map(x => { const t = team(x.teamId);
      return `<li class="${x.teamId === myTeam() ? "mine" : ""}"><div class="fx-acth">${t ? crest(t) : ""}<b>${t ? tname(t) : esc(x.teamId)}</b><span class="fx-kind">${esc(x.type || "Move")}</span><span class="fx-when">${esc(txDate(x.date))}</span></div>
        <div class="fx-pair">${side(x.added, true)}${side(x.dropped, false)}</div></li>`; }).join("")}</ul>`;
  }


  // The archived 2027 draft clubs are from the original draft board, not today's rosters.
  const draftClubs2027 = {
    FV: ["Hydra","Scrap","Simp","Alluka"], TX: ["Mercules","Shotzzy","Dashy","Huke"],
    M8: ["Decieves","Abuzah","O4","Drazah"], TOR: ["Renkor","Ethan","Kips","CleanX"],
    C9NY: ["Lurqxx","Pred","Cammy"], LAT: ["Abezy","Ghosty","Envoy","DK"],
    RYD: ["Cellium","Kremp","Kismet","Sib"], MIA: ["Super","Reeal","Snoopy"],
    HOU: ["Abe","Teej"], M80: ["Neptune","Estreal","Nastie"], CAR: ["Owake","Nejra","Skyz"],
    GP: ["Manny","KB"], OMTB: ["IconZ"], HUNT: ["Mince","Swooty"],
    M8G: ["Gwinn","Flames","Craze"], VAN: ["Nemi","Vik"]
  };
  const draftClubByPlayer = new Map(Object.entries(draftClubs2027).flatMap(([code,names]) =>
    names.map(name => [name.toLowerCase(), code])));
  function draftView() {
    $("#picker").innerHTML = "";
    const d = D.draft;
    if (!d?.picks?.length || !d.owners?.length) return `<section><h2>Draft board</h2><p class="empty">The draft board isn't available yet.</p></section>`;
    const rounds = [...new Set(d.picks.map(p => p.round))].sort((a,b) => a-b);
    const byCell = new Map(d.picks.map(p => [p.round + ":" + p.slot, p]));
    const is2027 = /2027/.test(String(D.season || C.leagueName));
    const card = p => {
      if (!p) return '<span class="draft-empty">—</span>';
      const code = is2027 ? draftClubByPlayer.get(canonName(p.player).toLowerCase()) : null;
      const club = code ? C.proCodes[code] : null;
      const teamInfo = club ? {name:club,logo:"logos/pro/" + proSlug(club) + ".png"} : playerTeamInfo(p.player);
      return `<button type="button" class="draft-pick" data-player="${esc(p.player)}" aria-label="Pick ${esc(p.pick)}: ${esc(p.player)}, drafted by ${esc(p.owner)}${teamInfo ? ", " + esc(teamInfo.name) : ""}">
        <span class="draft-number">#${esc(p.pick)}</span>
        <span class="draft-avatar">${portrait(p)}${teamInfo ? `<span class="draft-club" role="img" aria-label="${esc(teamInfo.name)}">${proBadge(teamInfo.name,teamInfo.logo)}</span>` : ""}</span>
        <strong class="draft-player">${esc(p.player)}</strong>
      </button>`;
    };
    const header = d.owners.map((name,i) => {
      const ownerTeam = team(ownerId(name));
      return `<th scope="col"><span class="draft-owner">${ownerTeam ? crest(ownerTeam) : ""}<strong>${esc(name)}</strong></span><span class="draft-slot">Slot ${i+1}</span></th>`;
    }).join("");
    const rows = rounds.map(round => {
      const reverse = round % 2 === 0;
      return `<tr class="${reverse ? "draft-reverse" : "draft-forward"}"><th scope="row"><span>Round ${esc(round)}</span><span class="draft-arrow" aria-label="${reverse ? "right to left" : "left to right"}">${reverse ? "←" : "→"}</span></th>
        ${d.owners.map((_,i) => `<td>${card(byCell.get(round + ":" + (i+1)))}</td>`).join("")}</tr>`;
    }).join("");
    return `<section class="draft-section" aria-labelledby="draft-heading">
      <header class="draft-hero"><div><p class="draft-kicker">${esc(/FGBF/i.test(String(D.season)) ? D.season : "FGBF " + (D.season || "2027"))}</p><h2 id="draft-heading">Draft board</h2><p>Snake draft · ${d.owners.length} owners · ${rounds.length} rounds · ${d.picks.length} picks</p></div><a href="#history">Draft recap ↗</a></header>
      <p class="draft-help"><span>Odd rounds → &nbsp; Even rounds ←</span><span class="draft-swipe">Swipe to see all owners →</span></p>
      <div class="draft-scroll" role="region" tabindex="0" aria-label="Snake draft board, scroll horizontally for all owners"><table class="draft-board"><thead><tr><th scope="col">Round</th>${header}</tr></thead><tbody>${rows}</tbody></table></div>
      <p class="fine">Original draft picks and draft-day teams. Select a player for their profile.</p>
    </section>`;
  }

  // League history page: past seasons (data/history.json, typed from what the commissioner gives), this season's record
  // book and head-to-head (Standings 2.0 Final rows: points and Result as the sheet gives them; the site only sorts, counts
  // and subtracts them for display, and never decides a result), and the draft recap (Draft tab + average2.0 season avg).
  let HIST = null, histTeam = null;
  async function loadHistory() {
    if (HIST || !C.historyUrl) return;
    HIST = { seasons: [], records: []};
    try { const r = await fetch(C.historyUrl + "?v=" + Date.now()); if (r.ok) HIST = { ...HIST, ...(await r.json()) }; } catch (e) {}
    fillTitles();
    if (["history", "hof"].includes(document.body.dataset.view)) route();
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-rival]"); if (b) { histTeam = b.dataset.rival; route(); } });
  const ownerId = name => { const k = String(name || "").trim().toLowerCase(); return (C.draftOwners || {})[k] || k; };
  // Shared history helpers (History and Hall of Fame). Every number is a sheet value: past seasons from each year's workbook
  // (data/history.json), this season from Standings 2.0 Final rows. The site only sorts, counts, adds and subtracts them for
  // display; a game's winner is always the sheet's, never decided here.
  const hTn = id => team(ownerId(id)) ? tname(team(ownerId(id))) : esc(id), hCr = id => team(ownerId(id)) ? crest(team(ownerId(id))) : "";
  const hWho = id => `${hCr(id)}${hTn(id)}`;
  const hAward = (icon, title, w, val, sub) => `<li class="aw"><span class="ai" aria-hidden="true">${icon}</span><span class="at">${title}</span><span class="aw-who">${w}</span><b>${val}</b>${sub ? `<span class="as">${sub}</span>` : ""}</li>`;
  const hBy = (arr, f) => arr.slice().sort((x, y) => f(y) - f(x));
  const hWhen = g => `${g.cur ? "" : esc(g.season) + " · "}${g.round ? esc(g.round) : "Week " + g.week}${g.cur && g.periodId ? " · " + esc(periodName(g.periodId)) : ""}`;
  const hGame = g => g.winner ? `${hWho(g.winner)} <span class="v">beat</span> ${hWho(g.loser)}` : `${hWho(g.a)} <span class="v">tied</span> ${hWho(g.b)}`;
  function histBase() {
    const H = HIST || { seasons: [], records: [] };
    const seasons = (H.seasons || []).slice().sort((a, b) => b.year - a.year);
    const titles = {}; seasons.forEach(x => { if (x.champion) titles[ownerId(x.champion)] = (titles[ownerId(x.champion)] || 0) + 1; });
    const fr = (D.results || []).filter(r => r.status === "final" && typeof r.points === "number" && typeof r.week === "number");
    const games = [];
    seasons.forEach(x => (x.games || []).forEach(g => games.push({ season: x.year, week: g.week || null, round: g.round || null, a: g.a, b: g.b, aPts: g.aPts, bPts: g.bPts, winner: g.winner || null })));
    const seen = new Set();
    fr.forEach(r => { const k = r.week + ":" + [r.owner, r.opp].sort().join("|"); if (seen.has(k)) return; seen.add(k);
      const o = fr.find(x => x.week === r.week && x.owner === r.opp && x.opp === r.owner); if (!o) return;
      games.push({ season: D.season, week: r.week, periodId: r.periodId, a: r.owner, b: o.owner, aPts: r.points, bPts: o.points, winner: r.result === "W" ? r.owner : o.result === "W" ? o.owner : null, cur: true }); });
    games.forEach(g => { g.margin = Math.abs(g.aPts - g.bPts); g.total = g.aPts + g.bPts; g.loser = g.winner ? (g.winner === g.a ? g.b : g.a) : null; });
    const sides = games.flatMap(g => [{ g, owner: g.a, opp: g.b, points: g.aPts, against: g.bPts }, { g, owner: g.b, opp: g.a, points: g.bPts, against: g.aPts }])
      .map(s => ({ ...s, result: s.g.winner ? (ownerId(s.g.winner) === ownerId(s.owner) ? "W" : "L") : "T" }));
    const yl = [...seasons.filter(x => x.games?.length).map(x => x.year).sort(), D.season].filter(Boolean), yrs = yl.length > 1 ? yl.slice(0, -1).join(", ") + " and " + yl[yl.length - 1] : String(yl[0] || "");
    return { H, seasons, titles, fr, games, sides, yrs };
  }
  // Every win streak inside one regular season, in week order (a loss or tie ends it), longest first.
  function hStreaks(ss) {
    const runs = [];
    [...new Set(ss.map(s => s.g.season))].forEach(yr => [...new Set(ss.map(s => ownerId(s.owner)))].forEach(id => {
      const m = ss.filter(s => s.g.season === yr && !s.g.round && ownerId(s.owner) === id).sort((a, b) => a.g.week - b.g.week);
      let n = 0, from = null, to = null, owner = null;
      const close = () => { if (n) runs.push({ owner, n, from, to, yr, cur: !!m[0]?.g.cur }); n = 0; };
      m.forEach(s => { if (s.result === "W") { if (!n) from = s.g.week; n++; to = s.g.week; owner = s.owner; } else close(); }); close(); }));
    return runs.sort((a, b) => b.n - a.n || b.yr - a.yr);
  }
  const hWeeks = x => x.from === x.to ? "Week " + x.from : "Weeks " + x.from + "–" + x.to;
  function bookFor(gs, ss, cur) {
    const recs = []; if (!gs.length) return recs;
    const hi = hBy(ss, s => s.points)[0], lo = hBy(ss, s => -s.points)[0], ls = hBy(ss.filter(s => s.result === "L"), s => s.points)[0];
    recs.push(hAward("🔥", "Highest weekly score", hWho(hi.owner), ownerPoints(hi.points), hWhen(hi.g)), hAward("🧊", "Lowest weekly score", hWho(lo.owner), ownerPoints(lo.points), hWhen(lo.g)));
    if (ls) recs.push(hAward("😤", "Highest-scoring loss", hWho(ls.owner), ownerPoints(ls.points), hWhen(ls.g)));
    const cl = hBy(gs, g => -g.margin)[0], tot = hBy(gs, g => g.total)[0];
    if (cur) { const bl = hBy(gs, g => g.margin)[0]; recs.push(hAward("💥", "Biggest blowout", hGame(bl), pts(bl.margin), "margin · " + hWhen(bl))); }
    recs.push(hAward("⚔️", "Closest matchup", hGame(cl), pts(cl.margin), "margin · " + hWhen(cl) + (cl.winner && pts(cl.margin) === "0.00" ? " · decided on unrounded score" : "")),
      hAward("🎆", "Highest-scoring game", hGame(tot), ownerPoints(tot.total), "both teams · " + hWhen(tot)));
    if (cur) { const st = hStreaks(ss); if (st.length) { const lead = st.filter(x => x.n === st[0].n);
      recs.push(hAward("📈", "Longest win streak", lead.map(x => hWho(x.owner)).join(", "), `${st[0].n}W`, lead.length === 1 ? hWeeks(lead[0]) : `${lead.length} share it`)); } }
    return recs;
  }
  function historicalTeams(seasons) {
    const clubs = new Map(D.teams.map(t => [t.id,t]));
    for (const season of seasons) for (const {owner} of season.standings || []) {
      const id = ownerId(owner);
      if (!clubs.has(id)) clubs.set(id, {id, owner, name: owner});
    }
    return [...clubs.values()];
  }
  function historyView() {
    $("#picker").innerHTML = "";
    loadHistory();
    const { seasons, fr, games, sides, yrs } = histBase();
    const tn = hTn, cr = hCr, who = hWho, award = hAward, by = hBy;
    const nav = `<nav class="jump" aria-label="On this page"><a href="#hof">🏆 Hall of Fame</a><a href="#history" data-jump="hpast">Past seasons</a><a href="#history" data-jump="hrec">This season</a><a href="#history" data-jump="hriv">Rivalries</a><a href="#history" data-jump="hdr">Draft recap</a></nav>`;

    // Past seasons: each season's final standings and playoff rounds (workbook Standings tab, copied into history.json).
    const plist = x => (x.games || []).filter(g => g.round).map(g => { const w = g.winner, l = w === g.a ? g.b : g.a, wp = w === g.a ? g.aPts : g.bPts, lp = w === g.a ? g.bPts : g.aPts;
      return `<li><span class="as">${esc(g.round)}</span> ${who(w)} <span class="v">beat</span> ${who(l)} <b>${ownerPoints(wp)}–${ownerPoints(lp)}</b></li>`; }).join("");
    const past = seasons.length ? `<p class="sub">Champions, title-game lineups and all-time records are in the <a href="#hof">Hall of Fame</a>.</p>
        ${seasons.map(x => x.titleOnly ? `<details class="pastst"><summary>${esc(x.year)} · ${esc(x.source)} <span class="as">🏆 ${esc(x.champion)}</span></summary><p class="fine">${esc(x.note)}</p></details>` : `<details class="pastst"><summary>${esc(x.year)} standings and playoffs${x.champion ? ` <span class="as">🏆 ${tn(x.champion)}</span>` : ""}</summary><table class="stand"><thead><tr><th class="rk">Seed</th><th>Team</th><th class="num">W–L</th><th class="num">PF</th></tr></thead><tbody>${x.standings.slice().sort((a, b) => a.seed - b.seed).map(r =>
          `<tr${r.playoff ? ' class="in"' : ""}><td class="rk"><b>${esc(r.seed)}</b></td><td><span class="tcell">${who(r.owner)}${r.owner === x.champion ? " 🏆" : ""}</span></td><td class="num">${record({ w: r.w || 0, l: r.l || 0, t: r.t || 0 })}</td><td class="num">${ownerPoints(r.pf)}</td></tr>`).join("")}</tbody></table>
          ${plist(x) ? `<h3 class="pm">Playoffs</h3><ul class="poff">${plist(x)}</ul>` : ""}</details>`).join("")}`
      : `<p class="empty">Past seasons will show here once they're added.</p>`;

    // This season's record book (Standings 2.0 Final rows). The all-time book lives on the Hall of Fame page.
    const nowRecs = bookFor(games.filter(g => g.cur), sides.filter(s => s.g.cur), true);
    const book = nowRecs.length ? `<ul class="awards">${nowRecs.join("")}</ul>` : `<p class="empty">This season's records start once a week is marked Final.</p>`;

    // Rivalries: one team against each of the others, every game on record (regular season and playoffs).
    const clubs = historicalTeams(seasons);
    const me = clubs.some(t => t.id === histTeam) ? histTeam : myTeam() || D.teams[0].id;
    const chips = `<div class="rpick" role="group" aria-label="Pick a team">${clubs.map(t => `<button type="button" data-rival="${esc(t.id)}" aria-pressed="${t.id === me}">${crest(t)}<span>${tname(t)}</span></button>`).join("")}</div>`;
    const riv = clubs.filter(t => t.id !== me).map(t => { const m = sides.filter(s => ownerId(s.owner) === me && ownerId(s.opp) === t.id).sort((a, b) => (b.g.season - a.g.season) || ((b.g.round ? 99 : b.g.week) - (a.g.round ? 99 : a.g.week)));
      const c = (arr, k) => arr.filter(s => s.result === k).length, now = m.filter(s => s.g.cur);
      const life = { w: c(m, "W"), l: c(m, "L"), t: c(m, "T") }, cur = { w: c(now, "W"), l: c(now, "L"), t: c(now, "T") };
      const po = m.filter(s => s.g.round && /semi|final/i.test(s.g.round) && seasons.some(x => x.year === s.g.season && (x.standings || []).some(r => r.playoff && ownerId(r.owner) === me) && (x.standings || []).some(r => r.playoff && ownerId(r.owner) === t.id)));
      const next = (D.weeks || []).filter(w => w.owner === me && w.opp === t.id && w.status !== "final" && !fr.some(r => r.week === w.week && r.owner === me)).sort((a, b) => a.week - b.week)[0];
      return { t, life, cur, last: m[0], next, n: m.length, po: po.length }; });
    const rlist = `<ul class="rivals">${riv.map(x => `<li><span class="rvt">${crest(x.t)}${tname(x.t)}</span><span class="rvr"><b class="${x.life.w > x.life.l ? "up" : x.life.w < x.life.l ? "dn" : ""}">${record(x.life)}</b><span class="as">${x.n ? `lifetime${x.n && (x.cur.w + x.cur.l + x.cur.t) ? " · " + record(x.cur) + " this year" : ""}` : "no games yet"}</span></span>
        <span class="rvl">${x.last ? `Last: ${x.last.g.cur ? "" : esc(x.last.g.season) + " "}${x.last.g.round ? esc(x.last.g.round) : "Wk " + x.last.g.week} <span class="res ${x.last.result.toLowerCase()}">${x.last.result}</span> ${ownerPoints(x.last.points)}–${ownerPoints(x.last.against)}` : ""}${x.po ? ` · ${x.po} playoff meeting${x.po > 1 ? "s" : ""}` : ""}${x.next ? `${x.last ? " · " : ""}Next: Wk ${x.next.week}` : ""}</span></li>`).join("")}</ul>`;
    const hasPast = seasons.length > 0;

    // Draft recap: pick order from the Draft tab; performance = average2.0 season average (sheet value). The site ranks drafted
    // players by that average and compares it with where they were picked: positive = went later than they've played.
    const dr = D.draft;
    let draft = `<p class="empty">The draft board isn't available yet.</p>`;
    if (dr && dr.picks.length) {
      const stat = n => (D.stats || []).find(p => p.player.toLowerCase() === n.toLowerCase());
      const holder = n => { const l = D.lineups.find(l => [...l.starters, ...(l.bench || [])].some(p => p.player.toLowerCase() === n.toLowerCase())); return l ? l.teamId : null; };
      const rows = dr.picks.map(p => { const st = stat(p.player); return { ...p, teamId: ownerId(p.owner), avg: st && typeof st.avg === "number" ? st.avg : null, role: st ? st.role : null, pro: st ? st.proTeam : null, logo: st ? st.proTeamLogo : null, games: st ? (st.series || []).filter(x => x.periodId).length : 0, now: holder(p.player) }; });
      const ranked = rows.filter(r => r.avg != null).sort((a, b) => b.avg - a.avg);
      ranked.forEach((r, i) => { r.rank = i + 1; r.value = r.pick - r.rank; });
      const pl = r => `<button type="button" class="plink" data-player="${esc(r.player)}">${portrait({...r,proTeam:r.pro,proTeamLogo:r.logo})}<span class="nm ${roleCls(r.role)}">${esc(r.player)}</span></button>${roleBadge(r, r.role || "No role")}`;
      const pk = r => `R${r.round}·${r.inRound} (#${r.pick})`;
      const steals = by(ranked.filter(r => r.value > 0), r => r.value).slice(0, 3), busts = by(ranked.filter(r => r.value < 0), r => -r.value).slice(0, 3);
      const vrow = (r, icon) => award(icon, pk(r), `${pl(r)} <span class="as">${tn(r.teamId)}</span>`, pointValue(r.avg), `${r.value > 0 ? "+" : ""}${r.value} spots · ${r.rank}${["th", "st", "nd", "rd"][(r.rank % 100 - 20) % 10] || ["th", "st", "nd", "rd"][r.rank % 100] || "th"} by avg`);
      const ser = ranked.length ? Math.max(...ranked.map(r => r.games)) : 0;
      const teams = [...new Set(rows.map(r => r.teamId))];
      draft = `<p class="sub">${ser <= 2 ? "Early days: averages cover only the first event, so these will move a lot. " : ""}Snake draft pick order, with each player's season average.</p>
        ${steals.length ? `<h3 class="pm">Steals</h3><ul class="awards">${steals.map(r => vrow(r, "💎")).join("")}</ul>` : ""}
        ${busts.length ? `<h3 class="pm">Slow starts</h3><ul class="awards">${busts.map(r => vrow(r, "🐢")).join("")}</ul>` : ""}
        <h3 class="pm">By team</h3>${teams.map(id => { const mine = rows.filter(r => r.teamId === id).sort((a, b) => a.pick - b.pick), kept = mine.filter(r => r.now === id).length;
          return `<details class="dteam"${id === me ? " open" : ""}><summary>${cr(id)}${tn(id)} <span class="as">slot ${mine[0].slot} · kept ${kept} of ${mine.length}</span></summary><table class="dt"><thead><tr><th>Pick</th><th>Player</th><th class="num">Avg</th><th class="num">+/−</th></tr></thead><tbody>${mine.map(r =>
            `<tr><td class="pk">${pk(r)}</td><td>${pl(r)}${r.now !== id ? `<span class="as now">${r.now ? "now " + tn(r.now) : "not rostered"}</span>` : ""}</td><td class="num">${pointValue(r.avg)}</td><td class="num ${r.value > 0 ? "up" : r.value < 0 ? "dn" : ""}">${r.value == null ? "—" : (r.value > 0 ? "+" : "") + r.value}</td></tr>`).join("")}</tbody></table></details>`; }).join("")}
        <p class="fine">+/− = pick number minus rank by season average among the ${ranked.length} drafted players who have played. Positive means the player has outplayed where they went.</p>`;
    }

    return `<section aria-labelledby="hh"><div class="mhead"><h2 id="hh">League history</h2><span class="sub">FGBF</span></div>${nav}</section>
      <section aria-labelledby="hpast" id="hpast-s"><div class="mhead"><h2 id="hpast">Past seasons</h2><span class="sub">standings and playoffs</span></div>${past}</section>
      <section aria-labelledby="hrec" id="hrec-s"><div class="mhead"><h2 id="hrec">${esc(D.season || "This season")} record book</h2><span class="sub">Final weeks only</span></div>${book}
        <p class="fine">Final weeks only. Margin is the gap between the two team totals. All-time records are in the <a href="#hof">Hall of Fame</a>.</p></section>
      <section aria-labelledby="hriv" id="hriv-s"><div class="mhead"><h2 id="hriv">Rivalries</h2><span class="sub">head-to-head</span></div>${chips}${rlist}
        <p class="fine">${hasPast ? `Lifetime counts every game in seasons ${esc(yrs)} (playoffs and placement games included; this season, Final weeks only).` : "This season's Final results only."} Ties count only when one was officially recorded.</p></section>
      <section aria-labelledby="hdr" id="hdr-s"><div class="mhead"><h2 id="hdr">Draft recap</h2><a class="sub" href="#draft">Full draft board ›</a></div>${draft}</section>`;
  }

  // Hall of Fame: champions with their title-game lineups, all-time standings and career win %, every head-to-head, the
  // biggest wins, longest streaks, best individual weeks and the all-time record book. Same sources as History.
  function hofView() {
    $("#picker").innerHTML = "";
    loadHistory();
    const { H, seasons, titles, fr, games, sides, yrs } = histBase();
    const who = hWho;
    if (!seasons.length) return `<section aria-labelledby="hf"><div class="mhead"><h2 id="hf">Hall of Fame</h2></div><p class="empty">${HIST ? "Past seasons will show here once they're added." : "Loading league history…"}</p></section>`;
    const nav = `<nav class="jump" aria-label="On this page"><a href="#hof" data-jump="fch">Champions</a><a href="#hof" data-jump="fst">All-time standings</a><a href="#hof" data-jump="fh2h">Head-to-head</a><a href="#hof" data-jump="fbig">Biggest wins</a><a href="#hof" data-jump="fstk">Streaks</a><a href="#hof" data-jump="fpl">Best player weeks</a><a href="#hof" data-jump="frec">Record book</a></nav>`;

    // Champions + title-game lineups (the four starters in that season's final-round scoring tab).
    const lineup = (side, champ) => side ? `<div class="hl${champ ? " win" : ""}"><h4>${champ ? "🏆 " : ""}${who(side.owner)}</h4><ol>${(side.starters || []).map(p => `<li><span>${playerLabel(p.player)}</span><b>${pointValue(p.score)}</b></li>`).join("")}</ol><p class="hlt">Total <b>${ownerPoints(side.total)}</b></p></div>` : "";
    const tl = Object.entries(titles).sort((a, b) => b[1] - a[1]);
    const champs = `<ul class="hofch">${seasons.map(x => { const t = x.titleGame;
      return `<li><h3><span class="yr">${esc(x.year)}</span> <span class="ch">${who(x.champion)}</span>${titles[ownerId(x.champion)] > 1 ? ` <span class="as">${titles[ownerId(x.champion)]}× champ</span>` : ""}</h3>
        <p class="as">${x.titleOnly ? esc(x.source) : ""}${x.runnerUp ? `Beat ${who(x.runnerUp)}` : ""}${t ? ` in the ${esc(t.round)}${t.event ? " (" + esc(t.event) + ")" : ""}` : ""}${x.third ? ` · 3rd ${who(x.third)}` : ""}${x.prize && x.prize["1st"] ? ` · Prize ${esc(x.prize["1st"])}` : ""}</p>
        ${t ? `<div class="hlg">${lineup(t.champion, true)}${lineup(t.runnerUp, false)}</div>` : `<p class="empty">${esc(x.note || "No title-game lineup is available.")}</p>`}</li>`; }).join("")}</ul>
      ${tl.length ? `<p class="sub hoft">Most titles: ${tl.filter(x => x[1] === tl[0][1]).map(x => who(x[0])).join(", ")} (${tl[0][1]})</p>` : ""}`;

    // All-time standings: each season's final regular-season W–L (the sheets' own totals) plus this season's official record.
    const rows = {};
    const add = (name, r, done) => { const id = ownerId(name), o = rows[id] || (rows[id] = { id, name, w: 0, l: 0, t: 0, n: 0, po: 0, best: null });
      o.w += r.w || 0; o.l += r.l || 0; o.t += r.t || 0; if ((r.w || 0) + (r.l || 0) + (r.t || 0)) o.n++; if (done && r.playoff) o.po++; };
    seasons.forEach(x => (x.standings || []).forEach(r => add(r.owner, r, true)));
    D.teams.forEach(t => add(t.id, t.record || {}, false));
    const pct = o => { const g = o.w + o.l + o.t; return g ? (o.w + o.t / 2) / g : 0; };
    const all = Object.values(rows).filter(o => o.w + o.l + o.t).sort((a, b) => pct(b) - pct(a) || b.w - a.w);
    const stand = `<div class="tscroll"><table class="stand hofst"><thead><tr><th class="rk">#</th><th>Team</th><th class="num">W–L</th><th class="num">Win %</th><th class="num" title="Titles">🏆</th><th class="num" title="Playoff appearances">PO</th></tr></thead><tbody>${all.map((o, i) =>
      `<tr${o.id === myTeam() ? ' class="mine"' : ""}><td class="rk"><b>${i + 1}</b></td><td><span class="tcell">${who(o.name)}${team(o.id) ? "" : ' <span class="as">former</span>'}</span><span class="as">${o.n} season${o.n === 1 ? "" : "s"}</span></td><td class="num">${record(o)}</td><td class="num"><b>${(pct(o) * 100).toFixed(1)}%</b></td><td class="num">${titles[o.id] || "—"}</td><td class="num">${o.po || "—"}</td></tr>`).join("")}</tbody></table></div>`;

    // Head-to-head grid: read across, row team's record against the column team (every game on record).
    const pastTeams = historicalTeams(seasons);
    const ids = pastTeams.map(t => t.id);
    const cell = (a, b) => { const m = sides.filter(s => ownerId(s.owner) === a && ownerId(s.opp) === b), c = k => m.filter(s => s.result === k).length; return { w: c("W"), l: c("L"), t: c("T"), n: m.length }; };
    const short = id => esc(pastTeams.find(t => t.id === id)?.owner || id);
    const grid = `<div class="tscroll"><table class="h2h"><caption class="sr">Lifetime head-to-head records, row team against column team</caption><thead><tr><th scope="col"><span class="sr">Team</span></th>${ids.map(id => `<th scope="col">${short(id)}</th>`).join("")}</tr></thead><tbody>${ids.map(a =>
      `<tr${a === myTeam() ? ' class="mine"' : ""}><th scope="row">${hCr(a)}<span>${short(a)}</span></th>${ids.map(b => { if (a === b) return `<td class="self" aria-label="same team">—</td>`; const r = cell(a, b);
        return `<td class="${r.w > r.l ? "up" : r.w < r.l ? "dn" : ""}" aria-label="${short(a)} against ${short(b)}: ${r.n ? record(r) : "no games"}">${r.n ? record(r) : "·"}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;

    // Biggest wins (margin between the two sheet totals), longest streaks, best individual weeks.
    const big = hBy(games.filter(g => g.winner), g => g.margin).slice(0, 5);
    const bigs = `<ol class="hofl">${big.map(g => { const wp = g.winner === g.a ? g.aPts : g.bPts, lp = g.winner === g.a ? g.bPts : g.aPts;
      return `<li><span class="hw">${hGame(g)}</span><b>+${pts(g.margin)}</b><span class="as">${ownerPoints(wp)}–${ownerPoints(lp)} · ${hWhen(g)}</span></li>`; }).join("")}</ol>`;
    const st = hStreaks(sides).slice(0, 5);
    const stks = `<ol class="hofl">${st.map(x => `<li><span class="hw">${who(x.owner)}</span><b>${x.n}W</b><span class="as">${x.cur ? "This season" : esc(x.yr)} · ${hWeeks(x)}</span></li>`).join("")}</ol>`;
    const pw = seasons.flatMap(x => (x.topWeeks || []).map(p => ({ ...p, yr: x.year }))).sort((a, b) => b.score - a.score).slice(0, 10);
    const pws = pw.length ? `<ol class="hofl">${pw.map(p => `<li><span class="hw"><span class="nm">${playerLabel(p.player)}</span> <span class="v">for</span> ${who(p.owner)}</span><b>${pointValue(p.score)}</b><span class="as">${esc(p.yr)} · ${p.round ? esc(p.round) : "Week " + esc(p.week)}</span></li>`).join("")}</ol>`
      : `<p class="empty">No player weeks recorded yet.</p>`;

    // All-time record book (the single records that aren't lists above).
    const recs = bookFor(games, sides, false);
    const seasonRows = seasons.flatMap(x => (x.standings || []).map(r => ({ ...r, yr: x.year })));
    if (seasonRows.length) { const mw = hBy(seasonRows, r => r.w + r.pf / 1e6)[0], mp = hBy(seasonRows, r => r.pf)[0];
      recs.push(hAward("🥇", "Most wins in a season", who(mw.owner), `${mw.w}–${mw.l}`, `${mw.yr} regular season`), hAward("💰", "Most points in a season", who(mp.owner), ownerPoints(mp.pf), `${mp.yr} regular season`)); }
    const extra = (H.records || []).map(r => hAward("📜", esc(r.label), r.owner ? who(r.owner) : "", esc(r.value), [r.season, r.week ? "Week " + r.week : "", r.note].filter(Boolean).map(esc).join(" · ")));

    return `<section aria-labelledby="hf" class="hofhead"><div class="mhead"><h2 id="hf">🏆 Hall of Fame</h2><span class="sub">${seasons.length} championship seasons</span></div>${nav}</section>
      <section aria-labelledby="fch" id="fch-s"><div class="mhead"><h2 id="fch">Champions</h2><span class="sub">title-game lineups</span></div>${champs}
        <p class="fine">The 2020 title counts toward championships only. Game records cover ${esc(yrs)}. Past seasons didn't record player roles, so names aren't colour-coded here.</p></section>
      <section aria-labelledby="fst" id="fst-s"><div class="mhead"><h2 id="fst">All-time standings</h2><span class="sub">regular season</span></div>${stand}
        <p class="fine">Each past season's final W–L, plus this season's official record. Win % counts a tie as half a win. PO = playoff appearances (past seasons).</p></section>
      <section aria-labelledby="fh2h" id="fh2h-s"><div class="mhead"><h2 id="fh2h">Head-to-head</h2><span class="sub">read across</span></div>${grid}
        <p class="fine">Each row is that team's lifetime record against the column team: every game on record, playoffs and placement games included (this season, Final weeks only). Pick a team under History › <a href="#history">Rivalries</a> for the details.</p></section>
      <section aria-labelledby="fbig" id="fbig-s"><div class="mhead"><h2 id="fbig">Biggest wins</h2><span class="sub">by margin</span></div>${bigs}</section>
      <section aria-labelledby="fstk" id="fstk-s"><div class="mhead"><h2 id="fstk">Longest win streaks</h2><span class="sub">one season</span></div>${stks}</section>
      <section aria-labelledby="fpl" id="fpl-s"><div class="mhead"><h2 id="fpl">Best player weeks</h2><span class="sub">starters</span></div>${pws}
        <p class="fine">A starter's score for one week, regular season and playoffs. Past seasons only.</p></section>
      <section aria-labelledby="frec" id="frec-s"><div class="mhead"><h2 id="frec">Record book</h2><span class="sub">all-time</span></div><ul class="awards">${[...recs, ...extra].join("")}</ul>
        <p class="fine">Past seasons from each year's final standings; ${esc(D.season || "this season")} counts Final weeks only.</p></section>`;
  }
  document.addEventListener("click", e => { const a = e.target.closest("[data-jump]"); if (!a) return; e.preventDefault(); const el = document.getElementById(a.dataset.jump + "-s"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); });

  // Weekly manager grades (feed/Grades.gs): finished values from Final weeks only, for fun. The site only displays them,
  // in their own box apart from the standings; nothing here is a result.
  function gradesView(pid, fin) {
    const G = D.grades, me = myTeam(), tn = id => team(id) ? tname(team(id)) : esc(id), cr = id => team(id) ? crest(team(id)) : "";
    const head = `<div class="mhead gh"><h3 class="pm" id="mgh">Manager grades</h3><span class="funtag">For fun</span></div>`;
    if (!fin) return `<section class="gradebox" aria-labelledby="mgh">${head}<p class="fine top">Grades appear once this week is marked Final.</p></section>`;
    const w = G && (G.weeks || []).find(x => x.periodId === pid);
    if (!w) return `<section class="gradebox" aria-labelledby="mgh">${head}<p class="fine top">This week's grades aren't available yet.</p></section>`;
    const signed = v => (v > 0 ? "+" : v < 0 ? "−" : "") + pts(Math.abs(v));
    const lcls = l => "g" + l.charAt(0).toLowerCase();
    const moveTxt = (lbl, x) => !x || !x.moves.length ? "" : `<span class="gm">${lbl} ${signed(x.net)}: ${x.moves.map(m => `${playerList(m.add) || "—"} for ${playerList(m.drop) || "—"}`).join("; ")}</span>`;
    const rows = w.teams.map(t => `<li class="${t.teamId === me ? "mine" : ""}"><span class="glet ${lcls(t.letter)}">${esc(t.letter)}</span>${cr(t.teamId)}<span class="pn">${tn(t.teamId)}
        <span class="sub">${t.eff == null ? "—" : t.eff.toFixed(1) + "%"} efficient · ${pointValue(t.left)} left on bench${t.missed.length ? ` · sat ${t.missed.map(playerLabel).join(", ")}` : ""}</span>${moveTxt("Pickups", t.waiver)}${moveTxt("Trades", t.trade)}</span><span class="gsc">${t.score.toFixed(1)}</span></li>`).join("");
    const season = (G.season || []).length && (G.weeks || []).length > 1 ? `<h3 class="pm">Season grades</h3><ol class="pol grades">${G.season.map(s => `<li class="${s.teamId === me ? "mine" : ""}"><span class="glet ${lcls(s.letter)}">${esc(s.letter)}</span>${cr(s.teamId)}<span class="pn">${tn(s.teamId)}<span class="sub">${s.weeks} week${s.weeks === 1 ? "" : "s"} · ${pointValue(s.left)} left on bench</span></span><span class="gsc">${s.score.toFixed(1)}</span></li>`).join("")}</ol>` : "";
    const m = G.method || {};
    return `<section class="gradebox" aria-labelledby="mgh">${head}
      <p class="fine top">How well each manager used their roster this week. Not part of the standings or any result.</p>
      <ol class="pol grades">${rows}</ol>${season}
      <p class="fine">Best lineup = the 4 highest scorers on the roster that week (at most one AM). Grade starts at 100, minus ${m.bench === 0.5 ? "half" : m.bench + "×"} the points left on the bench and ${m.missed} per best-lineup player who sat, plus pickup and trade net points ÷ ${m.moveDiv} (each capped at ±${m.moveCap}). Pickups compare the added player's score with the dropped player's that week. Worked out by the league's feed script once the week is Final.</p></section>`;
  }

  // Weekly recap: every number is a sheet value (Standings 2.0 points, Lineup Center scores, scoring-tab stats);
  // the site only sorts, adds and subtracts them for display. Win/loss comes only from Standings 2.0's Result column.
  let recapWeek = null;
  document.addEventListener("click", e => { const b = e.target.closest("[data-week]"); if (b) { recapWeek = Number(b.dataset.week); route(); } });
  // ---- How Scoring Works (Astra review, 2026-12-14): the league's scoring rules in plain words. Formulas come from
  // config.js scoring (copied from the scoring tabs); the rest is the commissioner's rules as recorded. Explains, never scores.
  function scoringView() {
    $("#picker").innerHTML = "";
    const sc = C.scoring || {}, per1 = r => r.o === 0.1 ? `<b>+1</b> per 10 ${esc(r.objUnit)}` : `<b>+${fx(r.o)}</b> per ${esc(r.objUnit)}`;
    const card = (code, r) => `<li class="scm"><div class="mhead"><h3>${esc(r.name)}</h3>${r.avg ? `<span class="sub">Kickoff avg ≈ ${r.avg.toFixed(1)} a map</span>` : ""}</div>
      <ul class="scp"><li><b>+${fx(r.k)}</b> per kill</li><li><b>−${fx(r.d)}</b> per death</li><li>${per1(r)}</li></ul>
      <p>${r.per === "round"
        ? `Every S&amp;D round of the period counts together: all of the player's S&amp;D points ÷ the team's S&amp;D rounds. A long map counts for more rounds, so it weighs more.`
        : `All of the player's ${esc(r.name)} points ÷ the team's ${esc(r.name)} maps, so it works like an average per map.`}</p>
      <p class="calc"><span class="sub">Per map</span><code>${esc(calcText(r, "K", "D", r.per === "round" ? "plants+defuses" : code === "HP" ? "hill" : "data", r.per === "round" ? "R" : 1, r.per === "round" ? "round" : "map").replace(/ ÷ R rounds$/, " ÷ rounds"))}</code></p></li>`;
    const cards = Object.entries(sc).map(([c, r]) => card(c, r)).join("");
    return `<section class="howsc" aria-labelledby="hsh"><h2 id="hsh">How scoring works</h2>
      <p>Every point starts from Breaking Point's official map stats for Call of Duty League matches. The league sheet does all the math; this page explains it, and the site shows the sheet's numbers as they are.</p>
      <h3>A player's score</h3>
      <p>Each period, a player scores in three modes. Their score is the three added together:</p>
      <p class="bdsum"><span>Hardpoint</span><span class="op">+</span><span>Search and Destroy</span><span class="op">+</span><span>Hijack</span></p>
      <ul class="scms">${cards}</ul>
      <h3>Example</h3><p class="fine top">Scrap, Kickoff, one map of each mode vs Gentle Green, numbers from the sheet:</p>
      <ul class="scl"><li>Hardpoint: 24 kills, 24 deaths, 93 seconds on the hill → <code>2 × 24 − 24 + 93 ÷ 10 = 33.30</code></li>
        <li>S&amp;D: 6 kills, 7 deaths, no plants or defuses, 11 rounds → <code>(40 × 6 − 10 × 7) ÷ 11 = 15.45</code></li>
        <li>Hijack: 42 kills, 34 deaths, 0 data → <code>1.5 × 42 − 0.9 × 34 = 32.40</code></li></ul>
      <p class="fine">Hijack's third stat is Breaking Point's "data" count for each player.</p>
      <p class="fine">Tap any player for their own numbers: each mode opens to kills, deaths, objectives, maps or rounds and the formula filled in.</p>
      <h3>Your team's score</h3>
      <ul class="scl"><li>Your 4 starters' scores add up to your team total. The 2 bench players' scores don't count.</li>
        <li>If a starter plays no maps in the period, the higher-scoring bench player that period takes the spot, and the owner gets a Discord note. If the bench players played no maps either, that spot scores 0.</li>
        <li>Lineups lock when the period's first match starts.</li></ul>
      <h3>Winning the week</h3>
      <ul class="scl"><li>The higher team total wins. Totals are compared unrounded, so two teams can both show the same score to two decimals and still have a winner. For the same reason, rounded starter scores can add up a hundredth off the team total.</li>
        <li>An exact tie in the regular season gives each team half a win, shown as a third number in the record (W–L–T). In the playoffs, an exact tie goes to the higher seed.</li>
        <li>Wins, losses and ties come from the league's Standings 2.0 sheet. The site never decides a result by comparing scores.</li></ul>
      <h3>Provisional and Final</h3>
      <ul class="scl"><li><span class="status prov">Provisional</span> Scores move as series finish and stats come in.</li>
        <li><span class="status final">Final</span> After the period's last series, the league script checks it against Breaking Point and marks it Final, at or after midnight ET on Monday. Late stats can push that back.</li>
        <li>If Breaking Point corrects a stat after a week is Final, the score and the result change to match.</li></ul>
      <h3>Scoring periods</h3>
      <p>Each pro event is one scoring period, and a period can cover more than one weekend. Kickoff, for example, covered both weekends from Dec 4 to 13.</p>
      <h3>Standings and playoffs</h3>
      <ul class="scl"><li>Teams are ranked by win percentage (a tie counts as half a win), then Points For in Final weeks, then head-to-head.</li>
        <li>The top 4 make the playoffs: seed 1 plays seed 4 and seed 2 plays seed 3, and the winners meet in the final.</li></ul>
      <p class="fine">Formulas as written in the league sheet's scoring tabs (Hijack updated Dec 13, 2026). Questions or a rule that looks wrong: ask the commissioner.</p></section>`;
  }

  function recapView() {
    $("#picker").innerHTML = "";
    const rs = (D.results || []).filter(r => typeof r.week === "number");
    if (!rs.length) return `<section><h2>Weekly recap</h2><p class="empty">The recap appears once this week's scores are in.</p></section>`;
    const weeks = [...new Set(rs.map(r => r.week))].sort((a, b) => a - b);
    const cur = (rs.find(r => r.periodId === D.period.id) || {}).week;
    const wk = weeks.includes(recapWeek) ? recapWeek : (weeks.includes(cur) ? cur : weeks[weeks.length - 1]);
    const rows = rs.filter(r => r.week === wk), pid = rows[0].periodId, fin = rows.every(r => r.status === "final");
    const pairs = []; const seen = new Set();
    rows.forEach(r => { const k = [r.owner, r.opp].sort().join("|"); if (seen.has(k)) return; seen.add(k);
      const o = rows.find(x => x.owner === r.opp && x.opp === r.owner) || { owner: r.opp, points: r.against, result: null };
      pairs.push({ a: r, b: o, margin: Math.abs((r.points || 0) - (o.points || 0)) }); });
    const tn = id => team(id) ? tname(team(id)) : esc(id), cr = id => team(id) ? crest(team(id)) : "";
    const won = r => r.result === "W", lost = r => r.result === "L";
    const word = fin ? { W: "Won", L: "Lost", T: "Tied" } : { W: "Leading", L: "Trailing", T: "Level" };
    const award = (icon, title, who, val, sub) => `<li class="aw"><span class="ai" aria-hidden="true">${icon}</span><span class="at">${title}</span><span class="aw-who">${who}</span><b>${val}</b>${sub ? `<span class="as">${sub}</span>` : ""}</li>`;
    const by = (arr, f) => arr.slice().sort((x, y) => f(y) - f(x));
    const hi = by(rows, r => r.points)[0], lo = by(rows, r => -r.points)[0];
    const close = by(pairs, p => -p.margin)[0], blow = by(pairs, p => p.margin)[0];
    const loss = by(rows.filter(lost), r => r.points)[0], win = by(rows.filter(won), r => -r.points)[0];
    const pr = p => `${cr(p.a.owner)}${tn(p.a.owner)} <span class="v">vs</span> ${cr(p.b.owner)}${tn(p.b.owner)}`;
    let aw = [award("🔥", "Top score", `${cr(hi.owner)}${tn(hi.owner)}`, ownerPoints(hi.points)),
      award("🧊", "Lowest score", `${cr(lo.owner)}${tn(lo.owner)}`, ownerPoints(lo.points)),
      award("⚔️", "Closest game", pr(close), pts(close.margin), fin && pts(close.margin) === "0.00" ? "margin · decided on unrounded score" : "margin"),
      award("💥", "Biggest blowout", pr(blow), pts(blow.margin), "margin")];
    if (loss) aw.push(award("😤", fin ? "Highest-scoring loss" : "Highest score trailing", `${cr(loss.owner)}${tn(loss.owner)}`, ownerPoints(loss.points)));
    if (win) aw.push(award("🍀", fin ? "Lowest-scoring win" : "Lowest score leading", `${cr(win.owner)}${tn(win.owner)}`, ownerPoints(win.points)));
    // Biggest upset (Final weeks only): the winner had the worse win % going into the week. Records entering the week are
    // counted from earlier weeks' Final results in Standings 2.0 (tie = half a win); the result itself is the sheet's.
    if (fin) {
      const prior = (D.results || []).filter(r => r.status === "final" && typeof r.week === "number" && r.week < wk);
      const pctIn = id => { const m = prior.filter(r => r.owner === id); if (!m.length) return null;
        return m.reduce((t, r) => t + (r.result === "W" ? 1 : r.result === "T" ? 0.5 : 0), 0) / m.length; };
      const recIn = id => { const m = prior.filter(r => r.owner === id), c = k => m.filter(r => r.result === k).length;
        return record({ w: c("W"), l: c("L"), t: c("T") }); };
      const ups = rows.filter(won).map(r => ({ r, gap: (pctIn(r.opp) ?? NaN) - (pctIn(r.owner) ?? NaN) })).filter(x => x.gap > 0);
      const u = by(ups, x => x.gap)[0];
      if (u) aw.push(award("🎁", "Biggest upset", `${cr(u.r.owner)}${tn(u.r.owner)} (${recIn(u.r.owner)}) <span class="v">beat</span> ${cr(u.r.opp)}${tn(u.r.opp)} (${recIn(u.r.opp)})`, ownerPoints(u.r.points), "records going in"));
    }
    // Player awards: only for the week whose lineups are in the feed (the current period).
    let players = "";
    if (pid === D.period.id && D.lineups.length) {
      const all = D.lineups.flatMap(l => [...l.starters.map(p => ({ ...p, teamId: l.teamId, bench: false })), ...(l.bench || []).map(p => ({ ...p, teamId: l.teamId, bench: true }))]).filter(p => pscoreNum(p) != null);
      const st = all.filter(p => !p.bench), bn = all.filter(p => p.bench);
      const pl = (p, extra) => `<button type="button" class="plink" data-player="${esc(p.player)}">${portrait(p)}${playerCrest(p)}<span class="nm ${roleCls(p.role)}">${esc(p.player)}</span></button> <span class="as">${tn(p.teamId)}${extra || ""}</span>`;
      const pa = [];
      if (st.length) { const t = by(st, p => p.score)[0], w = by(st, p => -p.score)[0];
        pa.push(award("👑", "Player of the week", pl(t), pointValue(t.score)), award("🪫", "Lowest starter", pl(w), pointValue(w.score))); }
      if (bn.length) { const b = by(bn, p => p.score)[0]; pa.push(award("🪑", "Best on the bench", pl(b, " · didn't count"), pointValue(b.score))); }
      // Best pickup: a player the Transactions tab shows a team adding (not by trade) who is on that team's roster now.
      const adds = (D.transactions || []).filter(x => x.added && !/trade/i.test(x.type || ""));
      const picks = all.filter(p => adds.some(x => x.teamId === p.teamId && x.added.toLowerCase() === p.player.toLowerCase()));
      if (picks.length) { const b = by(picks, p => p.score)[0], x = adds.find(x => x.teamId === b.teamId && x.added.toLowerCase() === b.player.toLowerCase());
        pa.push(award("🛒", "Best pickup", pl(b, `${b.bench ? " · on the bench" : ""}${x && x.date ? " · added " + esc(x.date) : ""}`), pointValue(b.score))); }
      const bd = D.breakdown || {}, kdOf = n => { const m = (bd[n.toLowerCase()] || {}).modes || []; let k = 0, d = 0, maps = 0;
        m.forEach(x => x.maps.forEach(y => { k += y[1] || 0; d += y[2] || 0; maps++; })); return maps >= 3 && d ? k / d : null; };
      const kds = st.map(p => ({ p, kd: kdOf(p.player) })).filter(x => x.kd != null);
      if (kds.length) { const t = by(kds, x => x.kd)[0]; pa.push(award("🎯", "Best K/D (starters)", pl(t.p), t.kd.toFixed(2))); }
      players = `<h3 class="pm">Players</h3><ul class="awards">${pa.join("")}</ul>`;
    }
    const games = pairs.map(p => { const side = r => `<span class="r">${cr(r.owner)}${tn(r.owner)}${r.result ? ` <span class="res ${r.result.toLowerCase()}">${word[r.result] || ""}</span>` : ""}</span><span class="s">${ownerPoints(r.points)}</span>`;
      return `<a class="mini" href="#${esc(p.a.owner)}">${side(p.a)}${side(p.b)}<span class="mg">Margin ${pts(p.margin)}</span></a>`; }).join("");
    return `<section aria-labelledby="rc"><div class="mhead"><h2 id="rc">Week ${wk} recap</h2>${statusBadge(fin ? "final" : "provisional")}</div>
      <p class="sub">${esc(periodName(pid))}${fin ? "" : " · live, updates as scores come in"}</p>
      <div class="weeks" role="tablist">${weeks.map(w => `<button type="button" data-week="${w}" aria-pressed="${w === wk}">Wk ${w}</button>`).join("")}</div>
      <h3 class="pm">Awards</h3><ul class="awards">${aw.join("")}</ul>${players}
      <h3 class="pm">Results</h3>${games}${gradesView(pid, fin)}
      <p class="fine">${fin ? "Final results." : "Provisional: results can change until the week is marked Final."}</p></section>`;
  }

  const etDay = iso => new Intl.DateTimeFormat("en-US", { timeZone: C.timeZone, weekday: "long", month: "short", day: "numeric" }).format(new Date(iso));
  const etClock = iso => new Intl.DateTimeFormat("en-US", { timeZone: C.timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " ET";
  const etFull = iso => new Intl.DateTimeFormat("en-US", { timeZone: C.timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " ET";
  // Waivers and free agency (commissioner rule 2026-12-14). Rosters lock at a period's first match. Results go Final at
  // the Monday 12:00 a.m. ET handoff; for the next 24 hours (until Tuesday 12:00 a.m. ET) it's waiver claims only and every
  // unrostered player is on waivers. After the claim run, unclaimed players are free agents (no waiver spot) until the next
  // lock. A player dropped during free agency sits on waivers for 24 hours: the sheet's Waivers list (Rosters col U) says who.
  // Display only here: claims and pickups are made on the Moves tab (Moves.gs decides the real phase).
  const etMidnight = ymd => { const [y, m, d] = ymd.split("-").map(Number), t = Date.UTC(y, m - 1, d, 5);
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(t)));
    return t - h * 3600000; };
  const claimsEnd = endYmd => { const [y, m, d] = endYmd.split("-").map(Number), dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const add = ((2 - dow + 7) % 7) || 7;  // the Tuesday after the period's last day
    return etMidnight(new Date(Date.UTC(y, m - 1, d + add)).toISOString().slice(0, 10)); };
  const curLockAt = () => { const p = D.period, np = D.nextPeriod;
    if (p.lockAt) return p.lockAt;
    if (np && np.id === p.id && np.lockAt) return np.lockAt;
    const ms = (D.bp || []).filter(m => m.periodId === p.id && m.start).map(m => Date.parse(m.start)).filter(isFinite);
    return ms.length ? new Date(Math.min(...ms)).toISOString() : null; };
  function waiverPhase() {
    const p = D.period; if (!p) return null;
    const now = Date.now(), lockAt = curLockAt();
    if (p.locked || (lockAt && Date.parse(lockAt) <= now)) return { kind: "locked" };
    const ps = D.periods || [], i = ps.findIndex(x => x.id === p.id), prev = i > 0 ? ps[i - 1] : null;
    const until = prev && prev.end ? claimsEnd(prev.end) : null, lock = lockAt && Date.parse(lockAt) > now ? lockAt : null;
    return until && now < until ? { kind: "claims", until, lock } : { kind: "fa", lock };
  }
  // Label for a player on no roster: on waivers (claim window, or the sheet's Waivers list) or a free agent.
  const availLabel = name => { const w = waiverPhase(), n = String(name || "").toLowerCase();
    return (w && w.kind === "claims") || (D.waivers || []).some(x => x.toLowerCase() === n) ? "On waivers" : "Free agent"; };
  function phaseLine() {
    const w = waiverPhase(); if (!w) return "";
    const form = waiverLink(C.movesOn ? "Make a move ›" : "Waiver form");
    if (w.kind === "claims") return `<p class="hlock wphase">📝 <b>Waiver claims only</b> until <b>${etFull(new Date(w.until).toISOString())}</b>. Every player on no roster is on waivers; claims run in waiver order. Free agency opens after that${w.lock ? ` and runs until the ${etFull(w.lock)} lock` : ""}. ${form}</p>`;
    if (w.kind === "fa") return `<p class="hlock wphase">✅ <b>Free agency open</b>${w.lock ? ` until the <b>${etFull(w.lock)}</b> lock` : " until the next lock"}: add unclaimed players without using a waiver spot. A player dropped now sits on waivers for 24 hours. ${form}</p>`;
    return `<p class="hlock wphase">🔒 No adds or drops while rosters are locked. Waiver claims open at the Monday 12:00 a.m. ET handoff once the period is final.</p>`;
  }

  function scheduleView() {
    $("#picker").innerHTML = "";
    const owners = proTeam => D.lineups.flatMap(l => l.starters.filter(p => p.proTeam === proTeam).map(p => `<b>${playerLabel(p.player)}</b> (${tname(team(l.teamId))})`));
    const side = (n, logo) => n ? `<span class="pt">${proBadge(n, logo)}${esc(n)}</span>` : `<span class="pt tbd">TBD</span>`;
    const now = Date.now(), todayEt = new Intl.DateTimeFormat("en-CA", { timeZone: C.timeZone }).format(new Date(now));
    const list = D.proSchedule.filter(s => s.start ? Date.parse(s.start) > now - 3 * 3600e3 : s.date && s.date >= todayEt)
      .sort((a, b) => (a.start || a.date + "T23:59").localeCompare(b.start || b.date + "T23:59"));
    const dayOf = s => s.start ? etDay(s.start) : ymd(s.date, { weekday: "long", month: "short", day: "numeric" });
    const sameNext = D.nextPeriod && D.nextPeriod.id === D.period.id;
    const skipCurrent = sameNext && !list.length;
    let h = skipCurrent ? "" : `<section aria-labelledby="pr"><div class="mhead"><h2 id="pr">Still to play in ${esc(D.period.label)}</h2><span class="sub">All times ET</span></div>`;
    const days = [...new Set(list.map(dayOf))];
    if (!skipCurrent) h += days.length ? days.map(day => `<h3 class="day">${esc(day)}</h3>` + list.filter(s => dayOf(s) === day).map(s => {
        const who = [...owners(s.home), ...owners(s.away)];
        return `<div class="series${s.home || s.away ? "" : " slim"}"><div class="when"><b>${s.start ? etClock(s.start) : "Time TBA"}</b>${s.round ? " · " + esc(s.round) : ""}</div>
        ${s.home || s.away ? `<div class="sline">${side(s.home, s.homeLogo)}<span class="v">vs</span>${side(s.away, s.awayLogo)}</div>` : `<div class="sline tbd">Teams set by bracket results</div>`}
        ${s.home || s.away ? `<p class="who-plays">${who.length ? "Fantasy starters: " + who.join(", ") : "No fantasy starters in this series."}</p>` : ""}</div>`; }).join("")).join("")
      : `<p class="empty">No more series this period.</p>`;
    if (!skipCurrent) h += `</section>`;
    if (D.nextPeriod) {
      const np = D.nextPeriod, ms = D.schedule.filter(s => s.periodId === np.id);
      h += `<section aria-labelledby="np"><div class="mhead"><h2 id="np">${sameNext ? "Coming up" : "Next"}: ${esc(np.label)}</h2><span class="sub nw">${esc(range(np.start, np.end))} · ET</span></div>
        ${np.lockAt ? `<p class="lockline"><span aria-hidden="true">🔒</span> Rosters lock <b>${etFull(np.lockAt)}</b>, when the first match of the weekend starts.</p>` : ""}
        ${np.proSeries ? `<p class="who-plays">${esc(np.event || "")}: ${esc(np.proSeries)} series, ${etFull(np.firstMatch)} to ${etFull(np.lastMatch)}. Bracket teams not set yet.</p>` : ""}
        <h3>Fantasy matchups</h3>
        ${ms.map(s => { const a = team(s.homeTeamId), b = team(s.awayTeamId);
          return `<div class="series"><div class="sline"><a class="tcell" href="#${esc(a.id)}">${crest(a)}${tname(a)}</a><span class="v">vs</span><a class="tcell" href="#${esc(b.id)}">${crest(b)}${tname(b)}</a></div></div>`; }).join("")}</section>`;
    }
    return h;
  }

  // Owner lineup form. Picks go to the owner's own
  // Private Lineup file through the Apps Script (feed/Lineups.gs), which checks the PIN, the lock and the picks.
  // The PIN and the owner's picks stay in this page's memory only.
  const LU = { team: "", data: null, picks: [], msg: "", err: false, busy: false };
  const roleOf = name => { const k = String(name || "").toLowerCase();
    for (const l of D.lineups) for (const p of [...l.starters, ...(l.bench || [])]) if (p.player.toLowerCase() === k) return p.role;
    const s = (D.stats || []).find(p => p.player.toLowerCase() === k); return s ? s.role : null; };
  const canonName = n => (C.playerAliases || {})[String(n || "").toLowerCase()] || n;
  const flagOfName = name => { const k = String(canonName(name) || "").toLowerCase();
    for (const l of D.lineups) for (const p of [...l.starters, ...(l.bench || [])]) if (p.player.toLowerCase() === k) return p.flag || null;
    return null; };
  function lineupView() {
    $("#picker").innerHTML = "";
    if (!C.lineupUrl) return `<section><h2>Set my lineup</h2><p class="empty">The lineup form isn't switched on yet.</p></section>`;
    if (NEWLOOK) return lineupNew();
    let h = `<section class="lineup" aria-labelledby="lu"><h2 id="lu">Set my lineup</h2>
      <p class="fine top">Pick your 4 starters before rosters lock at the first match of the slate. Your picks stay private; only you and the commissioner see them. If you don't change anything, your default four start. Commissioner overrides take priority.</p>
      ${ownerBar("lineup")}`;
    const d = LU.data;
    if (d) {
      const lk = d.lock || {}, L = d.lineup;
      const tagged = (p, bench) => { if (!p) return "<li>Choose a current player</li>"; const rl = roleOf(canonName(p)), r = roleCls(rl);
        return `<li${bench ? ' class="bn"' : ""}><span class="nm ${r}">${playerName(p)}</span> ${roleBadge(p, rl || "Role not set")} ${flagTag(flagOfName(p))}</li>`; };
      const block = (title, sub, four) => `<div class="lubox"><h3>${title}${sub ? ` <span class="sub">${sub}</span>` : ""}</h3>
        <ul class="lulist">${four.map(p => tagged(p)).join("")}</ul>
        <ul class="lulist bench">${L.eligible.filter(p => !four.includes(p)).map(p => tagged(p, true)).join("")}</ul></div>`;
      h += lk.locked ? `<p class="lumsg lockd">🔒 ${esc((lk.reason || "Lineups are locked.").replace(/LOCKED\s*·\s*/i, ""))}</p>`
        : `<p class="lumsg open">Open for changes${lk.locksAt ? ` until ${etTime(lk.locksAt)}` : ""}.</p>`;
      const current = L.defaults, pending = current.map((x, i) => L.changes[i] || x);
      const hasPending = L.changes.some(Boolean) && pending.join("|") !== current.join("|");
      if (lk.locked) {
        h += lineupWarn(current, L.eligible.filter(p => !current.includes(p)), "form");
        h += block("Current starters", "bench below, not counted", current);
        if (hasPending) h += block("Your pending change", "starts at the next lock unless the commissioner overrides it", pending);
      } else {
        const dup = LU.picks.filter((p, i) => p && LU.picks.indexOf(p) !== i);
        const bench = L.eligible.filter(p => !LU.picks.includes(p));
        const avgOf = n => { const s = (D.stats || []).find(x => x.player.toLowerCase() === String(canonName(n) || "").toLowerCase()); return s && typeof s.avg === "number" ? "avg " + pointValue(s.avg) : ""; };
        const pick = (key, p, label) => { const rl = p ? roleOf(canonName(p)) : null;
          return `<button type="button" class="lupick" data-lupick="${esc(key)}" aria-pressed="${LU.sel === key}"><span class="sl">${label}</span>
            ${p ? `${miniFace(p)}<span class="who"><span class="nm ${roleCls(rl)}">${esc(p)}</span><span class="meta">${roleBadge(p, rl || "Role not set")}<span>${avgOf(p)}</span>${flagTag(flagOfName(p))}</span></span>` : `<span class="who">Empty slot</span>`}</button>`; };
        if (hasPending) h += `<p class="fine">Your saved change (shown below) starts at the next lock unless the commissioner overrides it. ${esc(L.savedNote || "")} Current starters: ${current.map(esc).join(", ")}.</p>`;
        h += lineupWarn(LU.picks.filter(Boolean), bench, "form");
        h += `<form id="lusave" class="lupicks"><div class="dc"><p class="fine">Tap a starter, then the bench player to swap in.</p>
          <h3>Starters</h3>${[0, 1, 2, 3].map(i => pick("s:" + i, LU.picks[i], i + 1)).join("")}
          <h3>Bench <span class="sub">not counted</span></h3>${bench.map(p => pick("b:" + p, p, "BN")).join("")}
          </div><div class="dc">${startSit(L.eligible, LU.picks.filter(Boolean), "Start/sit helper")}
          ${dup.length ? `<p class="lumsg err">${esc(dup[0])} is picked twice.</p>` : ""}
          <button type="submit"${dup.length || LU.picks.some(p => !L.eligible.includes(p)) || LU.busy ? " disabled" : ""}>Save lineup</button>
        </div></form>`;
      }
    }
    if (LU.msg) h += `<p class="lumsg ${LU.busy ? "wait" : LU.err ? "err" : "ok"}" role="status">${esc(LU.msg)}</p>`;
    return h + `</section>`;
  }
  // Set my lineup in the new look (preview). The same picks, swap taps, save request and lock as lineupView above; only
  // the layout differs. Lock time and saved time are the owner service's and the feed's; averages are the feed's.
  function lineupNew() {
    const d = LU.data, lcn = n => String(canonName(n) || "").toLowerCase();
    let h = `<section class="lineup lu-new" aria-labelledby="lu"><h2 id="lu" class="sr">Set my lineup</h2>${ownerBar("lineup")}`;
    if (d) {
      const lk = d.lock || {}, L = d.lineup, P = D.period, np = D.nextPeriod;
      const current = L.defaults, pending = current.map((x, i) => L.changes[i] || x);
      const hasPending = L.changes.some(Boolean) && pending.join("|") !== current.join("|");
      const at = !lk.locked && lk.locksAt;
      // Which period this lock belongs to: the one whose lock time the feed gives as the same moment.
      const per = lk.locked ? P : [P, np].find(x => x && x.lockAt && at && Date.parse(x.lockAt) === Date.parse(at));
      const saved = D.lineupSaved?.[owner?.team];
      const status = `<div class="lu-status"><div class="th-wkhead"><h3>${per ? `${esc(periodName(per.id))} · ${esc(range(per.start, per.end))}` : "Next lock"}</h3>${per ? phaseBadge(per.status, per === P ? "" : "up") : ""}</div>
        ${lk.locked ? `<p class="th-lock lockd">${esc((lk.reason || "Lineups are locked.").replace(/LOCKED\s*·\s*/i, ""))}</p>`
          : at ? `<p class="th-lock">Locks in <b data-cd="${esc(at)}">${cdText(at)}</b><span>${etFull(at)}</span></p>` : `<p class="th-lock">Open for changes.</p>`}
        <p class="th-saved">${saved ? `Last saved ${esc(saved)}. ` : ""}${lk.locked ? "" : "If you change nothing, your default four start."}
          ${hasPending ? ` Your saved change ${lk.locked ? "" : "(shown below) "}starts at the next lock unless the commissioner overrides it. ${esc(L.savedNote || "")} Current starters: ${current.map(esc).join(", ")}.` : ""}</p></div>`;
      const info = n => { for (const l of D.lineups) { const q = [...l.starters, ...(l.bench || [])].find(p => lcn(p.player) === lcn(n)); if (q) return q; }
        return (D.stats || []).find(p => lcn(p.player) === lcn(n)) || { player: n }; };
      const nextOf = p => { const ms = proMatches(p, P.id), m = ms.find(x => Date.parse(x.start) > Date.now() - 36e5) || (np && np.id !== P.id && proMatches(p, np.id)[0]);
        return m ? `Next ${ymd(etDate(m.start), { weekday: "short" })} ${etClock(m.start)}` : ms.length ? "" : "No match posted yet"; };
      const avgOf = n => { const s = (D.stats || []).find(x => lcn(x.player) === lcn(n)); return s && typeof s.avg === "number" ? pointValue(s.avg) : ""; };
      const inner = (n, slot) => { if (!n) return `<span class="sl">${slot}</span><span class="lu-who">Empty slot</span>`;
        const p = info(n), rl = roleOf(canonName(n)), r = roleCls(rl), a = avgOf(n), nx = nextOf(p);
        return `<span class="sl">${slot}</span>${portrait({ player: n })}<span class="lu-who"><span class="nm ${r}">${esc(n)}</span>
          <span class="lu-meta"><span class="tag ${r}">${esc(rl || "Role not set")}</span>${amTag(n)}${proLogo(p)}${flagTag(flagOfName(n))}</span>
          ${nx ? `<span class="lu-next">${nx}</span>` : ""}</span>${a ? `<span class="lu-num"><b>${a}</b><small>season avg</small></span>` : ""}`; };
      const fixed = (title, right, four) => `<div class="fx-sect"><h2>${title}</h2><span>${right}</span></div>
        <div class="lu-rows">${four.map((n, i) => `<div class="lu-row">${inner(n, i + 1)}</div>`).join("")}</div>
        <div class="fx-sect bench"><h2>Bench</h2><span>Not counted in team total</span></div>
        <div class="lu-rows bench">${L.eligible.filter(n => !four.includes(n)).map(n => `<div class="lu-row">${inner(n, "BN")}</div>`).join("")}</div>`;
      if (lk.locked) {
        h += status + lineupWarn(current, L.eligible.filter(p => !current.includes(p)), "form") + fixed("Current starters", "4 count", current);
        if (hasPending) h += fixed("Your pending change", "Starts at the next lock", pending);
      } else {
        const dup = LU.picks.filter((p, i) => p && LU.picks.indexOf(p) !== i);
        const bench = L.eligible.filter(p => !LU.picks.includes(p));
        const sel = LU.sel || "", selName = sel ? (sel[0] === "s" ? LU.picks[+sel.slice(2)] : sel.slice(2)) : "";
        const pick = (key, n, slot) => `<button type="button" class="lu-row" data-lupick="${esc(key)}" aria-pressed="${sel === key}">${inner(n, slot)}</button>`;
        const hint = !sel ? "Tap a starter, then the bench player to swap in."
          : `<b>${esc(selName || "Empty slot")} selected.</b> Pick the ${sel[0] === "s" ? "bench player to swap in" : "starter to swap out"}, or tap ${esc(selName || "the slot")} again to cancel.`;
        h += `<form id="lusave" class="lu-form"><div class="dc">${status}${lineupWarn(LU.picks.filter(Boolean), bench, "form")}
          <div class="fx-sect"><h2>Starters</h2><span>4 count</span></div><p class="lu-hint" role="status">${hint}</p>
          <div class="lu-rows">${[0, 1, 2, 3].map(i => pick("s:" + i, LU.picks[i], i + 1)).join("")}</div>
          <div class="fx-sect bench"><h2>Bench</h2><span>Not counted in team total</span></div>
          <div class="lu-rows bench">${bench.map(n => `<div class="lu-bn">${pick("b:" + n, n, "BN")}${sel[0] === "s" ? `<button type="button" class="lu-swap" data-lupick="${esc("b:" + n)}">Swap in for ${esc(selName || "slot " + (+sel.slice(2) + 1))}</button>` : ""}</div>`).join("")}</div>
          ${dup.length ? `<p class="lumsg err">${esc(dup[0])} is picked twice.</p>` : ""}
          <div class="lu-acts"><button type="submit"${dup.length || LU.picks.some(p => !L.eligible.includes(p)) || LU.busy ? " disabled" : ""}>Save lineup</button>
            ${sel ? `<button type="button" class="lu-cancel" data-lupick="${esc(sel)}">Cancel swap</button>` : ""}</div>
          ${LU.msg ? `<p class="lumsg ${LU.busy ? "wait" : LU.err ? "err" : "ok"}" role="status">${esc(LU.msg)}</p>` : ""}
          <p class="lu-note">Your picks stay private until the lock; only you and the commissioner see them. At most one AM player can start. Commissioner overrides take priority.</p>
          </div><div class="dc">${startSit(L.eligible, LU.picks.filter(Boolean), "Start / sit helper", true)}</div></form>`;
        return h + `</section>`;
      }
    }
    if (LU.msg) h += `<p class="lumsg ${LU.busy ? "wait" : LU.err ? "err" : "ok"}" role="status">${esc(LU.msg)}</p>`;
    return h + `</section>`;
  }
  const unknownWrite = "No confirmation received. Reload and check before submitting again.";
  async function ownerPost(body, loading) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
    try {
      const res = await fetch(C.lineupUrl, { method:"POST", keepalive:!loading,
        body:JSON.stringify(body), headers:{"Content-Type":"text/plain;charset=utf-8"}, signal:ctl.signal });
      if (!res.ok) throw Error("Service unavailable");
      const r = await res.json();
      if (r.ok === false) {
        if (owner && !loading && /PIN|Unknown team|set up|Session expired/i.test(r.error || "")) {
          owner.until = 0;
          expireOwner();
        }
        return r;
      }
      if (r.ok !== true) throw Error("Missing acknowledgement");
      if (loading) {
        if (body.action.startsWith("owner_session_") ? r.verified !== true : body.action === "owner_auth" ? !(r.verified === true || r.lineup) : !(body.action === "load" ? r.lineup : r.view)) throw Error("Missing view");
      } else {
        const valid = body.action === "save" ? r.saved === true && r.lineup :
          body.action === "trade_veto" ? r.vote?.id === body.id && r.vote?.vetoes > 0 :
          r.view && r.msg;
        if (!valid) throw Error("Incomplete receipt");
        try { localStorage.setItem("fgbf-change", String(Date.now())); } catch (_) {}
        const at = new Date(r.confirmedAt || Date.now()).toLocaleTimeString();
        r.msg = (r.msg || "Lineup saved.") + " • Confirmed " + at;
      }
      return r;
    } finally { clearTimeout(timer); }
  }
  // The sheet can write a lineup and then fail to answer. Saving the same four again changes nothing, so try once more
  // before asking the owner to check.
  async function sendLineup(req) {
    try {
      const r = await ownerPost(req, false);
      if (r.ok || !/unconfirmed/i.test(r.error || "")) return r;
    } catch (e) {}
    if (owner?.token !== req.session) throw Error("Signed out");
    LU.msg = "Slow reply. Checking your save…"; route();
    return ownerPost(req, false);
  }
  async function lineupCall(body) {
    if (LU.busy || !owner?.ready) return;
    LU.busy = true; LU.msg = "Saving…"; LU.err = false; route();
    try {
      const r = await sendLineup({ ...body, team: LU.team, session: owner.token });
      if (r.lineup) { if (r.saved) { LU.swap = false; LU.sel = ""; } LU.dirty=false; LU.data = r; LU.picks = r.lineup.defaults.map((x, i) => r.lineup.changes[i] || x); }
      else if (r.lock && LU.data) LU.data.lock = r.lock;
      LU.err = !r.ok; LU.msg = r.ok ? (r.saved ? r.msg : "") : r.error || "Couldn't reach the lineup service.";
      if (!r.ok && /PIN|Unknown team|set up|Session expired/.test(r.error || "")) LU.data = null;
    } catch (e) { LU.err = true; LU.msg = unknownWrite; }
    LU.busy = false; route();
  }
  document.addEventListener("submit", e => {
    if (e.target.id === "lusave") { e.preventDefault(); lineupCall({ action: "save", starters: LU.picks, period: LU.data?.period }); }
  });
  // Swap: one starter slot plus one bench player, tapped in either order.
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-lupick]"); if (!b || b.disabled) return;
    const key = b.dataset.lupick, prev = LU.sel;
    if (prev && prev !== key && prev[0] !== key[0]) {
      const slot = +(prev[0] === "s" ? prev : key).slice(2), name = (prev[0] === "b" ? prev : key).slice(2);
      LU.picks[slot] = name; LU.dirty = true; LU.msg = ""; LU.sel = "";
    } else LU.sel = prev === key ? "" : key;
    route();
    [...document.querySelectorAll("[data-lupick]")].find(x => x.dataset.lupick === key)?.focus();
  });

  // Trades between owners with a league veto (commissioner's rules, 2026-12-11). The public list is the feed's
  // Trade Proposals rows (accepted trades only). Owners act with their PIN through the same Apps Script as lineups
  // (feed/Trades.gs), which checks every rule and writes only the Trade Proposals tab. The site never moves players.
  const TR = { team: "", view: null, msg: "", err: false, busy: false, to: "", give: [], get: [] };
  const VETOES = 4;
  const trStatus = s => `<span class="trs ${esc(String(s || "").toLowerCase().replace(/\s+/g, "-"))}">${esc(s)}</span>`;
  // Pro-Am rule: 5 Pro spots + 1 AM spot per roster; AM players come from List2.0's Pro/AM column (feed amPlayers).
  const isAm = n => (D.amPlayers || []).some(x => x.toLowerCase() === String(canonName(n) || "").toLowerCase());
  const amTag = n => isAm(n) ? ` <span class="tag am" title="Pro-Am player">AM</span>` : "";
  const trName = n => { const r = roleOf(canonName(n)), c = roleCls(r); return `<li><span class="nm ${c}" data-player="${esc(canonName(n))}">${playerName(n)}</span> ${roleBadge(n, r || "Role not set")}${amTag(n)}</li>`; };
  // Confirmed counts only increase within a review. Ignore out-of-order feed responses.
  const confirmedVotes = new Map();
  function reconcileVotes(rows) {
    let changed = false;
    for (const x of rows || []) {
      if (!["Under review","Vetoed"].includes(x.status)) continue;
      const n = Math.max(Number(x.vetoes)||0, confirmedVotes.get(x.id)||0);
      confirmedVotes.set(x.id, n);
      if (n !== Number(x.vetoes) || (n >= VETOES && x.status !== "Vetoed")) changed = true;
      x.vetoes = n;
      if (n >= VETOES) x.status = "Vetoed";
    }
    return changed;
  }
  function applyVoteTotals(rows) {
    reconcileVotes(rows);
    let changed = reconcileVotes(D.trades);
    if (TR.view && TR.view.reviews) {
      changed = reconcileVotes(TR.view.reviews) || changed;
      TR.view.reviews = TR.view.reviews.filter(x => x.status === "Under review");
    }
    return changed;
  }
  let checkingVotes = false, checkedVotesAt = 0;
  async function checkVoteTotals() {
    if (!D || !C.lineupUrl || document.hidden || checkingVotes || Date.now()-checkedVotesAt < 4500 ||
        !(D.trades || []).some(x=>x.status==="Under review")) return;
    checkingVotes = true; checkedVotesAt = Date.now();
    const ctl = new AbortController(), timer = setTimeout(()=>ctl.abort(),15000);
    try {
      const url = new URL(C.lineupUrl);
      url.searchParams.set("voteTotals","1");
      url.searchParams.set("at",String(checkedVotesAt));
      const data = await (await fetch(url,{signal:ctl.signal,cache:"no-store"})).json();
      if (Array.isArray(data.totals) && applyVoteTotals(data.totals)) {
        // Updating just the counters preserves any form input on unrelated pages.
        document.querySelectorAll("[data-vote-count]").forEach(el=>{
          const count = confirmedVotes.get(el.dataset.voteCount);
          if (count != null) el.textContent = count + " of " + VETOES + " vetoes";
        });
        document.querySelectorAll("[data-veto-bar]").forEach(el=>{
          const count = confirmedVotes.get(el.dataset.vetoBar);
          if (count != null) [...el.children].forEach((seg,i)=>seg.classList.toggle("on", i < count));
        });
        if (location.hash === "#trades" && !document.activeElement?.closest("form")) route();
        else if (document.querySelector(".league-review") && !document.activeElement?.closest("form"))
          document.querySelectorAll(".league-review[data-review-id]").forEach(el=>{
            if (confirmedVotes.get(el.dataset.reviewId) >= VETOES) el.remove();
          });
      }
    } catch (_) { /* Keep the confirmed count until the next check. */ }
    finally { clearTimeout(timer); checkingVotes = false; }
  }
  setInterval(checkVoteTotals,5000);
  document.addEventListener("visibilitychange",checkVoteTotals);
  function voteCount(x) {
    return TR.sendingVeto === x.id ? "Saving veto…" :
      `<span data-vote-count="${esc(x.id)}">${x.vetoes || 0} of ${VETOES} vetoes</span>`;
  }
  function tradeCard(x, extra) {
    const a = team(x.from), b = team(x.to); if (!a || !b) return "";
    // New look: the two sides in columns, each player over their role, pro team and AM tags; vetoes as four segments.
    const newPlayer = n => { const r = roleOf(canonName(n)), c = roleCls(r), f = flagTag(flagOfName(n));
      return `<li>${portrait({ player: n })}<span class="nm ${c}" data-player="${esc(canonName(n))}">${esc(n)}</span><span class="tr-meta"><span class="tag ${c}">${esc(r || "Role not set")}</span>${amTag(n)}${proLogo(tradeInfo(n))}${f}</span></li>`; };
    const side = (t, list) => NEWLOOK
      ? `<div class="trside"><div class="tr-cap">${tname(t)} sends</div><ul class="tr-players">${list.map(newPlayer).join("")}</ul></div>`
      : `<div class="trside"><div class="trwho">${crest(t)}<b>${tname(t)}</b><span class="sub">sends</span></div><ul class="trp">${list.map(trName).join("")}</ul></div>`;
    let foot = "";
    if (x.status === "Under review") {
      const over = x.ends && Date.parse(x.ends) <= Date.now();
      foot = over ? "Review ended. The result posts within a few minutes." : `Veto window ends <b>${x.ends ? etFull(x.ends) : "—"}</b> · <b>${voteCount(x)}</b>`;
    } else if (x.status === "Approved") foot = "Approved. Roster updates are automatic.";
    else if (x.status === "Processed") foot = "Done. The players have moved.";
    else if (x.status === "Vetoed") foot = `Vetoed by the league (${x.vetoes || VETOES} vetoes).`;
    else if (x.status === "Proposed") foot = x.proposed ? `Offered ${etFull(x.proposed)}` : "Offer waiting";
    const bar = NEWLOOK && x.status === "Under review"
      ? `<div class="tr-veto" data-veto-bar="${esc(x.id)}" aria-hidden="true">${Array.from({ length: VETOES }, (_, i) => `<i${i < (x.vetoes || 0) ? ' class="on"' : ""}></i>`).join("")}</div>` : "";
    return `<article class="trade${a.id === myTeam() || b.id === myTeam() ? " mine" : ""}"><div class="mhead"><h3>${esc(x.id)}</h3>${trStatus(x.status)}</div>
      <div class="trsides">${side(a, x.give)}${side(b, x.get)}</div>${bar}<p class="fine trf">${foot}</p>${x.note && !["Approved", "Vetoed"].includes(x.status) ? `<p class="fine">${esc(x.note)}</p>` : ""}${extra || ""}</article>`;
  }
  // A rostered player's lineup or stats row, for the pro-team logo.
  function tradeInfo(n) {
    const same = x => String(canonName(x.player) || "").toLowerCase() === String(canonName(n) || "").toLowerCase();
    for (const l of D.lineups) { const q = [...l.starters, ...(l.bench || [])].find(same); if (q) return q; }
    return (D.stats || []).find(same) || { player: n };
  }
  // Trade analyzer (commissioner chose the method, 2026-12-14): the league script (feed/Trades.gs analyzeTrade_) works out
  // each team's best 4 of 6 by the sheet's 2.0 Avg before and after, from Rosters 2.0 and List2.0. The site only
  // shows the finished numbers it sends back. An estimate for comparing rosters, never a score or a result.
  const AN = {}; let anTimer;
  const anUrl = () => C.tradeUrl ?? C.feedUrl;
  const anKey = (a, b, give, get) => [a, b, [...give].sort().join(","), [...get].sort().join(",")].join("|");
  async function analyze(a, b, give, get) {
    const k = anKey(a, b, give, get), from = anUrl(); if (!from || (AN[k] && (AN[k].busy || AN[k].res))) return;
    AN[k] = { busy: true }; route();
    const q = new URLSearchParams({ trade: "1", a, b, give: give.join(","), get: get.join(",") });
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 45000);
      const r = await (await fetch(from + (from.includes("?") ? "&" : "?") + q, { signal: ctl.signal })).json();
      clearTimeout(tm);
      AN[k] = r && r.ok && Array.isArray(r.sides) ? { res: r } : { err: (r && r.error) || "The trade analyzer isn't available yet." };
    } catch (e) { AN[k] = { err: "Couldn't reach the analyzer. Check your connection and try again." }; }
    route();
  }
  function anBox(a, b, give, get, auto) {
    if (!anUrl() || !give.length || give.length !== get.length) return "";
    const k = anKey(a, b, give, get), st = AN[k], data = esc(JSON.stringify([a, b, give, get]));
    if (!st && auto) { clearTimeout(anTimer); anTimer = setTimeout(() => analyze(a, b, give, get), 600); }
    const mark = NEWLOOK ? "" : "📊 ", est = NEWLOOK ? `<span class="th-estb">Estimate</span>` : "";
    if (!st && !auto) return `<div class="anbox${NEWLOOK ? " ask" : ""}"><button type="button" class="trb ghost" data-an="${data}">${NEWLOOK ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/></svg><span>Analyze this trade</span>${est}` : "📊 Analyze this trade"}</button></div>`;
    if (!st || st.busy) return `<div class="anbox"><p class="fine">${mark}Working out lineup strength…</p></div>`;
    if (st.err) return `<div class="anbox"><p class="lumsg err">${esc(st.err)}</p><button type="button" class="trb ghost" data-an="${data}" data-anretry="1">Try again</button></div>`;
    const r = st.res, warn = [...give, ...get].map(n => [n, hurt(n)]).filter(x => x[1]);
    const row = sd => { const t = team(sd.team); if (!t) return "";
      const c = sd.change > 0.004 ? "up" : sd.change < -0.004 ? "dn" : "";
      return `<div class="anrow"><div class="anhead">${crest(t)}<b>${tname(t)}</b><span class="anc ${c}">${sd.change > 0.004 ? "+" : ""}${pts(sd.change)}</span></div>
        <p class="anv">${ownerPoints(sd.before.total)} now → <b>${ownerPoints(sd.after.total)}</b> after</p>
        <p class="anst">Best 4 after: ${sd.after.starters.map(x => `${playerLabel(x.name)} <span class="sub">${pointValue(x.avg)}</span>`).join(", ")}</p></div>`; };
    return `<div class="anbox"><h4>${mark}Lineup strength ${NEWLOOK ? est : ""}<span class="sub">estimate, not a score</span></h4>${r.sides.map(row).join("")}
      ${warn.length ? `<p class="fine">${warn.map(([n, f]) => `<b>${playerLabel(n)}</b> ${flagTag(f)}`).join(" · ")}</p>` : ""}
      ${(r.noAvg || []).length ? `<p class="fine">No season average yet, counted as 0: ${r.noAvg.map(playerLabel).join(", ")}.</p>` : ""}
      <p class="fine">Best 4 of each 6-man roster by season average. Roles, matchups, form and who plays this event aren't weighed.</p></div>`;
  }
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-an]"); if (!b) return;
    const [a, x, give, get] = JSON.parse(b.dataset.an); if (b.dataset.anretry) delete AN[anKey(a, x, give, get)]; analyze(a, x, give, get); });
  function tradesView() {
    $("#picker").innerHTML = "";
    if (NEWLOOK) return tradesNew();
    const all = D.trades;
    let h = `<section aria-labelledby="trh"><div class="mhead"><h2 id="trh">Trades</h2><span class="sub">league review</span></div>
      <details class="fold-rules"><summary>How trades work</summary><p class="fine top">Owners trade players only, the same number each way, while rosters are unlocked. Once a trade is accepted, the other 6 owners have 24 hours to veto it, and ${VETOES} vetoes stop it. Votes are anonymous. No trades for teams out of playoff contention, and none once the playoffs start. Every roster has 5 Pro spots and 1 AM spot, so an AM player can only be traded for another AM player. Approved trades update both rosters automatically. Players compete for their new team from the next period.</p></details>`;
    if (all == null) h += `<p class="empty">Trades will show here soon.</p>`;
    else {
      const rev = all.filter(x => x.status === "Under review"), done = all.filter(x => x.status !== "Under review");
      h += `<div class="dcols"><div class="dc"><h3 class="pm">Under review</h3>${rev.length ? rev.map(x => tradeCard(x, anBox(x.from, x.to, x.give, x.get))).join("") : `<p class="empty">No trades under review.</p>`}
</div><div class="dc"><h3 class="pm">Recent trades</h3>${done.length ? done.slice(0, 15).map(x => tradeCard(x)).join("") : `<p class="empty">No trades yet.</p>`}</div></div>`;
    }
    h += `</section>`;
    if (!C.lineupUrl) return h;
    const history = h; h = "";
    h += `<section class="lineup" aria-labelledby="trm"><h2 id="trm">My trades</h2>
      <p class="fine top">Offers stay private between the two teams until one is accepted.</p>
      ${ownerBar("trades")}${TR.msg ? `<p class="lumsg ${TR.busy ? "wait" : TR.err || TR.msg.includes("Discord delivery pending") ? "err" : "ok"}" role="status">${esc(TR.msg)}</p>` : ""}`;
    const v = TR.view;
    if (v) {
      const me = TR.team, w = v.window || {}, elim = v.eliminated || [];
      h += w.canAccept ? `<p class="lumsg open">Trading is open${w.cutoff ? ` until <b>${etFull(w.cutoff)}</b>, 24 hours before the ${etFull(w.lockAt)} lock` : ""}.</p>`
        : `<p class="lumsg lockd">🔒 ${esc(w.reason || "Trading is closed right now.")}</p>`;
      const inbox = v.offers.filter(x => x.to === me), sent = v.offers.filter(x => x.from === me);
      const btn = (act, id, label, cls) => `<button type="button" class="trb ${cls || ""}" data-tract="${act}" data-trid="${esc(id)}"${TR.busy ? " disabled" : ""}>${label}</button>`;
      h += `<div class="dcols"><div class="dc">`;
      if (inbox.length) h += `<h3 class="pm">Offers to you</h3>` + inbox.map(x => tradeCard(x, anBox(x.from, x.to, x.give, x.get) + `<div class="trbtns">${w.canAccept ? btn("trade_accept", x.id, "Accept") : ""}${btn("trade_decline", x.id, "Decline", "ghost")}</div>`)).join("");
      if (sent.length) h += `<h3 class="pm">Your offers</h3>` + sent.map(x => tradeCard(x, (x.saving ? "" : anBox(x.from, x.to, x.give, x.get)) + `<div class="trbtns">${btn("trade_cancel", x.id, "Cancel offer", "ghost")}</div>`)).join("");
      const revs = v.reviews || [];
      if (revs.length) h += `<h3 class="pm">Vote on trades</h3>` + revs.map(x => tradeCard(x, `<div class="trbtns">${x.mine ? `<span class="fine">Your trade. You can't veto it.</span>`
        : x.voted ? `<span class="fine">You vetoed this trade.</span>` : btn("trade_veto", x.id, TR.sendingVeto === x.id ? "Saving veto…" : "Veto this trade", "warn")}</div>`)).join("");
      h += `</div><div class="dc">`;
      if (w.canAccept && !elim.includes(me) && !v.rosters) h += `<p class="lumsg err">Current trade rosters unavailable. Reload Trades before making an offer.</p>`;
      if (w.canAccept && !elim.includes(me) && v.rosters) {
        const others = D.teams.filter(t => t.id !== me && !elim.includes(t.id));
        if (!others.some(t => t.id === TR.to)) TR.to = "";
        const mine = v.rosters[me] || [], theirs = v.rosters[TR.to] || [];
        TR.give = TR.give.filter(n => mine.includes(n));
        TR.get = TR.get.filter(n => theirs.includes(n));
        const box = (list, side) => `<ul class="trpick">${list.map(n => { const r = roleOf(canonName(n)), c = roleCls(r), on = TR[side].includes(n);
          return `<li><label><input type="checkbox" data-trside="${side}" value="${esc(n)}"${on ? " checked" : ""}> <span class="nm ${c}">${playerName(n)}</span> ${roleBadge(n, r || "Role not set")}${amTag(n)}</label></li>`; }).join("")}</ul>`;
        const amBad = TR.give.filter(isAm).length !== TR.get.filter(isAm).length;
        const even = TR.give.length && TR.give.length === TR.get.length && !amBad;
        h += `<h3 class="pm">Make an offer</h3><form id="trnew" class="lupicks">
          <label class="luform">Trade with <select name="to"><option value="">Choose a team</option>${others.map(t => `<option value="${esc(t.id)}"${t.id === TR.to ? " selected" : ""}>${tname(t)}</option>`).join("")}</select></label>
          <div class="trsides"><div><h4>You send</h4>${box(mine, "give")}</div>${TR.to ? `<div><h4>You get</h4>${theirs.length ? box(theirs, "get") : `<p class="empty">Roster not available yet.</p>`}</div>` : ""}</div>
          ${TR.give.length || TR.get.length ? `<p class="fine">${TR.give.length} for ${TR.get.length}${TR.give.length !== TR.get.length ? ": both sides need the same number of players." : amBad ? ": an AM player can only be traded for another AM player." : ""}</p>` : ""}
          ${even ? anBox(me, TR.to, TR.give, TR.get, true) : ""}
          <button type="submit"${!TR.to || !even || TR.busy ? " disabled" : ""}>Send offer</button></form>`;
      } else if (elim.includes(me)) h += `<p class="lumsg lockd">Your team is out of playoff contention, so it can't trade.</p>`;
      h += `</div></div>`;
    }

    return h + `</section>` + history;
  }
  // New look Trades: the same offers, votes, form, buttons and requests as tradesView. A trade under review shows once
  // (the banner points to it), recent trades sit below, and the rules open from "Trade rules". Nothing about how trades work differs.
  function tradesNew() {
    const all = D.trades, signed = !!owner?.ready, v = C.lineupUrl ? TR.view : null, me = TR.team;
    const sect = (title, note) => `<div class="fx-sect"><h2>${title}</h2>${note ? `<span>${note}</span>` : ""}</div>`;
    const analyze = x => anBox(x.from, x.to, x.give, x.get);
    const btn = (act, id, label, cls) => `<button type="button" class="${cls}" data-tract="${act}" data-trid="${esc(id)}"${TR.busy ? " disabled" : ""}>${label}</button>`;
    // The owner's own review list, plus anything the public feed shows under review that it doesn't have yet.
    const mineRevs = (v && v.reviews) || [], known = new Set(mineRevs.map(x => x.id));
    const extraRevs = (all || []).filter(x => x.status === "Under review" && !known.has(x.id));
    const done = (all || []).filter(x => x.status !== "Under review");
    const vote = x => tradeCard(x, analyze(x) + `<div class="trbtns">${x.mine ? `<span class="fine">Your trade. You can't veto it.</span>`
      : x.voted ? `<span class="fine">You vetoed this trade.</span>` : btn("trade_veto", x.id, TR.sendingVeto === x.id ? "Saving veto…" : "Veto this trade", "tr-no")}</div>`);
    const review = mineRevs.map(vote).join("") + extraRevs.map(x => tradeCard(x, analyze(x))).join("");
    const revs = [...mineRevs, ...extraRevs];
    let banner = "";
    if (revs.length) {
      const one = revs.length === 1 && revs[0], a = one && team(one.from), b = one && team(one.to);
      const can = mineRevs.some(x => !x.mine && !x.voted);
      banner = `<p class="tr-banner"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19zM12 10v4M12 17v.5"/></svg><span><b>${revs.length} trade${revs.length > 1 ? "s" : ""} under review.</b>${a && b ? ` ${tname(a)} and ${tname(b)}, ${esc(one.id)}.${one.ends && Date.parse(one.ends) > Date.now() ? ` Review ends ${etFull(one.ends)}.` : ""}` : ""}${can ? " You can vote below." : ""}</span></p>`;
    }
    const reviewBlock = review ? `<div class="tr-vote">${sect(mineRevs.length ? "Vote on trades" : "Under review", "Votes are anonymous")}${review}</div>` : "";
    const recent = `<div class="tr-hist">${sect("Recent trades")}${all == null ? `<p class="empty">Trades will show here soon.</p>`
      : done.length ? done.slice(0, 15).map(x => tradeCard(x)).join("") : `<p class="empty">No trades yet.</p>`}
      <details class="tr-rules"><summary>Trade rules</summary><p>Owners trade players only, the same number each way, while rosters are unlocked. Once a trade is accepted, the other 6 owners have 24 hours to veto it, and ${VETOES} vetoes stop it. Votes are anonymous. No trades for teams out of playoff contention, and none once the playoffs start. Every roster has 5 Pro spots and 1 AM spot, so an AM player can only be traded for another AM player. Approved trades update both rosters automatically. Players compete for their new team from the next period.</p></details></div>`;
    const msg = TR.msg ? `<p class="lumsg ${TR.busy ? "wait" : TR.err || TR.msg.includes("Discord delivery pending") ? "err" : "ok"}" role="status">${esc(TR.msg)}</p>` : "";
    const privacy = "Offers stay private between the two teams until one is accepted.";
    let h = `<section class="lineup tr-new" aria-labelledby="trh"><h2 id="trh" class="sr">Trades</h2>`;
    if (C.lineupUrl && (!signed || !v)) h += `<div class="tr-top">${ownerBar("trades")}${msg}${banner}<p class="tr-note">${privacy}</p></div>`;
    else if (!v) h += banner ? `<div class="tr-top">${banner}</div>` : "";
    if (!v) return h + `<div class="tr-cols">${reviewBlock}${recent}</div></section>`;

    const w = v.window || {}, elim = v.eliminated || [];
    const open = w.canAccept ? `<p class="tr-note">Trading is open${w.cutoff ? ` until ${etFull(w.cutoff)}, 24 hours before the ${etFull(w.lockAt)} lock` : ""}. ${privacy}</p>`
      : `<p class="lumsg lockd">${esc(w.reason || "Trading is closed right now.")}</p><p class="tr-note">${privacy}</p>`;
    h += `<div class="tr-top">${ownerBar("trades")}${msg}${banner}${open}</div><div class="tr-cols">`;
    const inbox = v.offers.filter(x => x.to === me), sent = v.offers.filter(x => x.from === me);
    let offers = "";
    if (inbox.length) offers += sect("Offers to you", `${inbox.length} open`) + inbox.map(x => tradeCard(x, analyze(x) + `<div class="trbtns">${w.canAccept ? btn("trade_accept", x.id, "Accept", "tr-yes") : ""}${btn("trade_decline", x.id, "Decline", "tr-alt")}</div>`)).join("");
    if (sent.length) offers += sect("Your offers") + sent.map(x => tradeCard(x, (x.saving ? "" : analyze(x)) + `<div class="trbtns">${btn("trade_cancel", x.id, "Cancel offer", "tr-alt")}</div>`)).join("");
    let make = "";
    if (w.canAccept && !elim.includes(me) && !v.rosters) make = `<p class="lumsg err">Current trade rosters unavailable. Reload Trades before making an offer.</p>`;
    if (w.canAccept && !elim.includes(me) && v.rosters) {
      const others = D.teams.filter(t => t.id !== me && !elim.includes(t.id));
      if (!others.some(t => t.id === TR.to)) TR.to = "";
      const mine = v.rosters[me] || [], theirs = v.rosters[TR.to] || [];
      TR.give = TR.give.filter(n => mine.includes(n));
      TR.get = TR.get.filter(n => theirs.includes(n));
      const chips = (list, side) => `<ul class="tr-chips">${list.map(n => { const r = roleOf(canonName(n)), c = roleCls(r);
        return `<li><label><input type="checkbox" data-trside="${side}" value="${esc(n)}"${TR[side].includes(n) ? " checked" : ""}>${portrait({ player: n })}<span><span class="nm ${c}">${esc(n)}</span><span class="tr-meta"><span class="tag ${c}">${esc(r || "Role not set")}</span>${amTag(n)}</span></span></label></li>`; }).join("")}</ul>`;
      const amBad = TR.give.filter(isAm).length !== TR.get.filter(isAm).length;
      const even = TR.give.length && TR.give.length === TR.get.length && !amBad;
      make = sect("Make an offer") + `<form id="trnew" class="tr-form">
        <label>Trade with<select name="to"><option value="">Choose a team</option>${others.map(t => `<option value="${esc(t.id)}"${t.id === TR.to ? " selected" : ""}>${tname(t)}</option>`).join("")}</select></label>
        <div><h3>You send</h3>${chips(mine, "give")}</div>
        <div><h3>You get</h3>${!TR.to ? `<p class="tr-note">Choose a team to see its players.</p>` : theirs.length ? chips(theirs, "get") : `<p class="empty">Roster not available yet.</p>`}</div>
        ${even ? anBox(me, TR.to, TR.give, TR.get, true) : ""}
        <button type="submit"${!TR.to || !even || TR.busy ? " disabled" : ""}>Send offer</button>
        <p class="tr-note">${TR.give.length || TR.get.length ? `${TR.give.length} for ${TR.get.length}${TR.give.length !== TR.get.length ? ": both sides need the same number of players." : amBad ? ": an AM player can only be traded for another AM player." : "."}` : "Pick a team and the same number of players each way to send."}</p></form>`;
    } else if (elim.includes(me)) make = `<p class="lumsg lockd">Your team is out of playoff contention, so it can't trade.</p>`;
    // Phone order: offers to answer, votes, make an offer, history. PC: offers and the form left, votes and history right.
    return h + (offers ? `<div class="tr-in">${offers}</div>` : "") + reviewBlock + (make ? `<div class="tr-make">${make}</div>` : "") + recent + `</div></section>`;
  }
  async function tradeCall(body) {
    if (TR.busy || !owner?.ready) return;
    TR.sendingVeto = body.action === "trade_veto" ? body.id : null;
    TR.busy = true; TR.msg = "Sending…"; TR.err = false; route();
    try {
      const r = await ownerPost({ ...body, team: TR.team, session: owner.token }, false);
      if (r.ok && r.vote && TR.sendingVeto === r.vote.id) {
        applyVoteTotals([r.vote]);
        const mine = TR.view?.reviews?.find(x=>x.id===r.vote.id);
        if (mine) mine.voted = true;
      }
      if (r.view) {
        TR.view = r.view;
        if (Array.isArray(r.view.reviews)) {
          const active = r.view.reviews.map(({mine, voted, ...trade}) => trade);
          D.trades = active.concat((D.trades || []).filter(x => x.status !== "Under review"));
        }
      }
      if (r.ok && body.action === "trade_propose") { TR.give = []; TR.get = []; }
      TR.err = !r.ok; TR.msg = r.ok ? r.msg || "" : r.error || "Couldn't reach the trade service.";
    } catch (e) { TR.err = true; TR.msg = unknownWrite; }
    TR.sendingVeto = null; TR.busy = false; route();
  }
  document.addEventListener("submit", e => {
    if (e.target.id === "trnew") { e.preventDefault();
      tradeCall({ action: "trade_propose", to: TR.to, give: TR.give, get: TR.get }); }
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-tract]"); if (!b || b.dataset.trid === "…") return;
    const act = b.dataset.tract, id = b.dataset.trid;
    tradeCall({ action: act, id });
  });
  document.addEventListener("change", e => {
    if (!e.target.closest) return;
    if (e.target.closest("#trnew")) {
      if (e.target.name === "to") { TR.to = e.target.value; TR.get = []; TR.msg = ""; route(); }
      const side = e.target.dataset.trside;
      if (side) { const n = e.target.value; TR[side] = e.target.checked ? [...TR[side], n] : TR[side].filter(x => x !== n); TR.msg = ""; route(); }
    }
  });


  // Moves: waiver claims and free agent pickups (feed/Moves.gs, commissioner approved 2026-12-14). Same PIN as the lineup form.
  // The script decides the phase and checks every move; this only shows what it sends back.
  // Waiver order at the top of Moves: 1 = first pick. Public (it's a Standings 2.0 column).
  function waiverStrip() {
    const ts = D.teams.filter(t => Number(t.waiver) > 0).sort((a, b) => Number(a.waiver) - Number(b.waiver)), me = myTeam();
    if (ts.length < 2) return "";
    return `<div class="wvstrip" aria-label="Waiver order"><span class="sub">Waiver order</span><ol>${ts.map(t => `<li class="${t.id === me ? "mine" : ""}" title="${esc(tname(t))}">${crest(t)}<b>${esc(t.waiver)}</b></li>`).join("")}</ol></div>`;
  }
  // Latest moves: everything the league logged in Transactions, with type filters (Sleeper-style feed).
  const MF = { type: "all", mine: false };
  function movesFeed() {
    const tx = D.transactions; if (tx == null) return "";
    const me = myTeam(), types = ["all", ...new Set(tx.map(x => x.type || "Move"))];
    const chips = types.map(t => `<button type="button" class="mfchip${MF.type === t ? " on" : ""}" data-mftype="${esc(t)}">${t === "all" ? "All" : esc(t)}</button>`).join("") + (me ? `<button type="button" class="mfchip${MF.mine ? " on" : ""}" data-mfmine="1">Mine</button>` : "");
    const keep = tx.filter(x => (MF.type === "all" || (x.type || "Move") === MF.type) && (!MF.mine || x.teamId === me));
    const body = !tx.length ? `<p class="empty">No moves logged yet.</p>` : keep.length ? (NEWLOOK ? movesRows(keep.slice(0, 25), me) : txListOf(keep, 25, me)) : `<p class="empty">Nothing matches.</p>`;
    return `<h3 class="pm">Latest moves</h3><div class="chips">${chips}</div>${body}`;
  }
  // New look: the same transactions as txListOf, one plain row each ("Added X · dropped Y").
  function movesRows(tx, me) {
    return `<ul class="mv-rows mv-tx">${tx.map(x => { const t = team(x.teamId);
      const added = x.added ? `Added <span data-player="${esc(x.added)}" class="plink">${esc(x.added)}</span>` : "";
      const dropped = x.dropped ? `${added ? " · dropped" : "Dropped"} ${esc(x.dropped)}` : "";
      return `<li class="${x.teamId === me ? "mine" : ""}">${t ? crest(t) : "<span></span>"}<span><b>${t ? tname(t) : esc(x.teamId)}</b> <span class="mv-cap">${esc(x.type || "Move")}</span>
        <span class="mv-what">${added}${dropped}</span><span class="mv-date">${esc(txDate(x.date))}</span></span></li>`; }).join("")}</ul>`;
  }
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-mftype],[data-mfmine]"); if (!t) return;
    if (t.dataset.mftype) MF.type = t.dataset.mftype; else MF.mine = !MF.mine;
    route();
  });
  const MV = { team: "", view: null, msg: "", err: false, busy: false, add: "", drop: "" };
  // One tab-local owner session. The server still authenticates every read and write.
  const ownerTabs = { lineup: LU, trades: TR, moves: MV };
  const openActions = { lineup: "load", trades: "trade_load", moves: "moves_load" };
  let owner = null, ownerTimer, loginError = "", selectedOwner = "", pendingPin = "", rememberOwner = false;
  const SESSION_KEY = "fgbf-owner-session-v1", GUEST_KEY = "fgbf-guest-v1";
  let loginReturn = "", notificationPrompt = false, revoking = false;
  function rememberedOwner() { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; } }
  function forgetSession() { try { localStorage.removeItem(SESSION_KEY); } catch {} }
  function rememberSession(session) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({team:session.team, token:session.token, until:session.until})); return true; } catch { return false; }
  }
  function isGuest() { try { return localStorage.getItem(GUEST_KEY) === "1"; } catch { return false; } }
  function guestChoice(yes) { try { yes ? localStorage.setItem(GUEST_KEY,"1") : localStorage.removeItem(GUEST_KEY); } catch {} }
  const newEntropy = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,"0")).join("");
  const ownerWriting = () => Object.values(ownerTabs).some(s => s.busy && !s.reading);
  function clearOwner(reason = "") {
    clearTimeout(ownerTimer);
    const saved = rememberedOwner(); if (!saved || !owner?.token || saved.token === owner.token) forgetSession();
    owner = null; pendingPin = ""; loginError = reason; notificationPrompt = false;
    for (const s of Object.values(ownerTabs)) {
      Object.assign(s, {team:"", busy:false, reading:false, err:false, msg:"", loaded:0});
    }
    Object.assign(LU, {data:null, picks:[], dirty:false, swap:false, sel:""});
    Object.assign(TR, {view:null, give:[], get:[], to:"", sendingVeto:null});
    Object.assign(MV, {view:null, add:"", drop:""});
    route();
  }
  function expireOwner() {
    if (!owner) return;
    const left = owner.until - Date.now();
    if (left <= 0 && !ownerWriting()) return clearOwner("Session ended. Sign in again.");
    clearTimeout(ownerTimer);
    ownerTimer = setTimeout(expireOwner, Math.max(1000, left));
  }
  function ownerBar(tab) {
    const s = ownerTabs[tab];
    if (owner && !owner.ready) return '<div class="ownerbar"><span role="status">Checking PIN…</span><button type="button" data-owner-out>Cancel</button></div>';
    if (owner) {
      const loaded = s === LU ? LU.data : s?.view;
      // New look: "Signed in as", with Sign out in the account menu (so not here).
      if (NEWLOOK && tab !== "signin") { const t = team(owner.team) || {name:owner.team};
        return `<div class="ownerbar who">${t.id ? crest(t) : ""}<span>Signed in as <strong>${tname(t)}</strong></span>
          ${s ? `<button type="button" data-refresh-owner="${tab}"${s.busy ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5"/></svg>${s.reading ? "Loading…" : loaded ? "Refresh" : "Load"}</button>` : ""}</div>`; }
      return `<div class="ownerbar"><strong>${tname(team(owner.team) || {name:owner.team})}</strong>
        ${s ? `<button type="button" data-refresh-owner="${tab}"${s.busy ? " disabled" : ""}>${s.reading ? "Loading…" : loaded ? "Refresh" : "Load"}</button>` : ""}
        ${NEWLOOK && tab !== "signin" ? "" : `<button type="button" data-owner-out${ownerWriting() || revoking ? " disabled" : ""}>${revoking ? "Signing out…" : "Sign out / switch owner"}</button>`}</div>`;
    }
    if (C.backend) return `<div class="luform"><p class="fine">Preview of the new backend. Sign in with the Google account you used to claim your team.</p>
      <button type="button" data-google-signin>Sign in with Google</button>${loginError ? `<p class="lumsg err" role="alert">${esc(loginError)}</p>` : ""}</div>`;
    const id = selectedOwner || myTeam();
    return `<form id="owner-login" class="luform" data-tab="${tab}" autocomplete="off">
      <p class="fine">Sign in once to access Lineups, Trades, Moves and Chat.</p>
      <label>Team<select name="team" required><option value="">Choose your team</option>${D.teams.map(t =>
        `<option value="${esc(t.id)}"${t.id === id ? " selected" : ""}>${tname(t)}</option>`).join("")}</select></label>
      <label>PIN<input name="pin" type="password" inputmode="numeric" autocomplete="off" required></label>
      <label class="remember-owner"><input name="remember" type="checkbox"${rememberOwner ? " checked" : ""}> Remember this device for 14 days</label><p class="fine">Only use this on your own device.</p><button type="submit">Sign in</button>${tab === "signin" ? '<button type="button" class="linkbtn" data-owner-guest>Continue as guest</button>' : ""}
      ${loginError ? `<p class="lumsg err" role="alert">${esc(loginError)}</p>` : ""}
    </form>`;
  }
  async function loadOwnerTab(tab, session, initial) {
    const s = ownerTabs[tab];
    if (!session || session !== owner || !s || s.busy) return;
    s.busy = s.reading = true; s.err = false; s.msg = "";
    if (location.hash === "#" + tab) route();
    const start = performance.now(), revision = session.revision;
    try {
      const r = initial || await ownerPost({action:openActions[tab], team:session.team, session:session.token}, true);
      if (owner !== session) return;
      console.info("FGBF open", tab, Math.round(performance.now()-start), "ms");
      if (!r.ok) throw Error(r.error || "Could not open this tab.");
      if (revision !== session.revision) throw Error("Rosters changed. Refresh this tab.");
      if (s === LU) {
        const picks = r.lineup.defaults.map((x,i) => r.lineup.changes[i] || x);
        LU.data = r; LU.picks = picks; LU.dirty = false;
      } else {
        s.view = r.view;
        if (s === TR) {
          TR.give=[]; TR.get=[]; TR.to="";
          if (Array.isArray(r.view.reviews)) {
            const active = r.view.reviews.map(({mine, voted, ...trade}) => trade);
            D.trades = active.concat((D.trades || []).filter(x => x.status !== "Under review"));
          }
        } else { const hit = MV.pending && (r.view?.available || []).find(x => lc(canonName(x.name)) === lc(MV.pending)); MV.add = hit ? hit.name : ""; MV.drop = ""; MV.pending = ""; }
      }
      s.loaded = Date.now();
    } catch (err) {
      if (session !== owner) return;
      const auth = /PIN|Unknown team|set up|Session expired/i.test(err.message);
      if (auth && !ownerWriting()) {
        return clearOwner(err.message);
      }
      s.err = true; s.msg = "Could not refresh. Check your connection and try again.";
      if (s === LU) { LU.data = null; LU.dirty = false; LU.picks = []; }
      else s.view = null;
    } finally {
      if (session === owner) {
        s.busy = s.reading = false;
        if (location.hash === "#" + tab || location.hash === "#alerts" || (s === LU && LU.swap)) route();
      }
    }
  }
  async function activateOwner(session, tab, prompt) {
    session.ready = true; selectedOwner = session.team;
    guestChoice(false);
    try { localStorage.setItem(MYKEY, session.team); } catch {}
    for (const state of Object.values(ownerTabs)) state.team = session.team;
    expireOwner();
    notificationPrompt = prompt && !window.FGBFPush?.enrolledFor(session.team);
    const target = tab === "signin" ? loginReturn || "matchup" : tab;
    loginReturn = "";
    if (location.hash === "#signin") location.hash = target;
    for (const key of [target, ...Object.keys(ownerTabs).filter(k => k !== target)]) {
      if (ownerTabs[key]) loadOwnerTab(key, session);
    }
    route();
  }
  async function signInOwner(tab, id, pin, remember) {
    if (owner || !id || !pin || (tab !== "signin" && tab !== "chat" && tab !== "look" && !ownerTabs[tab])) return;
    pendingPin = ""; selectedOwner = id; loginError = "";
    owner = {team:id, ready:false, revision:0, until:0};
    const session = owner;
    route();
    try {
      const r = await ownerPost({action:"owner_session_login", team:id, pin, remember, entropy:newEntropy()}, true);
      if (owner !== session) { if (r.ok && r.session) ownerPost({action:"owner_session_logout",team:id,session:r.session},true).catch(()=>{}); return; }
      if (!r.ok) return clearOwner(r.error || "Sign-in failed.");
      if (!/^[a-f0-9]{96}$/.test(r.session || "") || !(r.until > Date.now())) throw Error("Session unavailable");
      session.token = r.session; session.until = r.until;
      if (remember && !rememberSession(session)) loginError = "This browser cannot remember your session.";
      activateOwner(session, tab, true);
    } catch {
      if (owner === session) clearOwner("Could not sign in. Check your connection or ask the commissioner to update the server.");
    }
  }
  async function restoreOwner(saved) {
    owner = {team:saved.team, token:saved.token, until:saved.until, ready:false, revision:0};
    const session = owner;
    route();
    try {
      const r = await ownerPost({action:"owner_session_resume", team:session.team, session:session.token}, true);
      if (owner !== session) return;
      if (!r.ok) { clearOwner(r.error || "Session expired. Sign in again."); location.hash = "signin"; return; }
      session.until = r.until;
      activateOwner(session, location.hash.slice(1) || "matchup", false);
    } catch {
      if (owner === session) {
        owner = null; loginError = "Could not restore your session. Check your connection and sign in again."; location.hash = "signin"; route();
      }
    }
  }
  // New backend preview (js/backend.js): Google keeps the session, so there is nothing to remember here.
  async function restoreBackendOwner() {
    try {
      const me = await window.FGBF_BACKEND.mine();
      if (!me || owner) return;
      if (!me.team) { loginError = `${me.email} has no FGBF team. Open your invite link first.`; route(); return; }
      owner = {team:me.team, token:"google", until:Date.now() + 14 * 86400000, ready:false, revision:0};
      activateOwner(owner, location.hash.slice(1) || "matchup", false);
    } catch (e) { loginError = e.message || "Could not sign in."; route(); }
  }
  document.addEventListener("click", e => {
    if (e.target.closest?.("[data-google-signin]")) window.FGBF_BACKEND.signIn().catch(x => { loginError = x.message; route(); });
  });
  function firstOwnerLaunch() {
    if (C.backend) return restoreBackendOwner();
    const saved = rememberedOwner();
    const hash = location.hash.slice(1);
    loginReturn = hash && hash !== "signin" ? hash : "matchup";
    if (saved && team(saved.team) && /^[a-f0-9]{96}$/.test(saved.token) && saved.until > Date.now()) {
      restoreOwner(saved);
    } else {
      forgetSession();
    }
  }
  async function signOutOwner() {
    if (ownerWriting() || revoking) return;
    const session = owner;
    if (!session?.token) { clearOwner(); return; }
    revoking = true; route();
    let warning = "";
    try {
      const r = await ownerPost({action:"owner_session_logout", team:session.team, session:session.token}, true);
      if (!r.ok) throw Error("revocation not confirmed");
    } catch { warning = "Signed out on this device. Server revocation could not be confirmed; remember-device access may remain valid until expiry."; }
    finally {
      revoking = false; guestChoice(false); selectedOwner = ""; rememberOwner = false;
      try { localStorage.removeItem(MYKEY); } catch {}
      clearOwner(warning); location.hash = "signin";
    }
  }
  function accountView() {
    $("#picker").innerHTML = "";
    if (NEWLOOK && owner?.ready) {
      // The account menu. ".ownerbar strong" stays: css/signin.css uses it to tell this page from the sign-in screen.
      const mine = team(owner.team) || { owner: owner.team }, go = '<span aria-hidden="true">›</span>';
      return `<section class="owner-account acct"><h2 class="vh">Your account</h2>
        <div class="ownerbar acct-head">${crest(mine)}<span><strong>${tname(mine)}</strong><small>Signed in on this device</small></span></div>
        <nav class="acct-menu" aria-label="Account"><a href="#matchup">My matchup${go}</a><a href="#lineup">Set lineup${go}</a><a href="#look">Team logo &amp; name${go}</a><a href="#alerts">Phone alerts${go}</a>
        <button type="button" data-owner-out${ownerWriting() || revoking ? " disabled" : ""}>${revoking ? "Signing out…" : "Sign out / switch owner"}</button></nav>
        <p class="fine">If you share this device, turn off phone alerts before switching owners.</p></section>`;
    }
    return `<section class="owner-account"><h2>${owner?.ready ? "Your account" : "Sign in to FGBF"}</h2>${ownerBar("signin")}${owner?.ready ? '<p><a href="#matchup">My matchup</a> · <a href="#lineup">Set lineup</a> · <a href="#look">Team logo &amp; name</a> · <a href="#alerts">Notifications</a></p><p class="fine">If sharing this device, turn off notifications in Alerts before switching owners.</p>' : ""}</section>`;
  }
  function hasDraft(s) {
    if (s === LU) return LU.dirty;
    if (s === TR) return TR.give.length || TR.get.length;
    return MV.add || MV.drop;
  }
  function revisitOwner() {
    if (!owner?.ready || document.hidden) return;
    expireOwner();
    const tab = location.hash.slice(1), s = ownerTabs[tab];
    if (!owner || !s || s.busy || s.err || Date.now()-s.loaded < 45000) return;
    if (hasDraft(s)) return;
    loadOwnerTab(tab, owner);
  }
  document.addEventListener("submit", e => {
    if (e.target.id !== "owner-login") return;
    e.preventDefault();
    const f = new FormData(e.target);
    signInOwner(e.target.dataset.tab, f.get("team"), f.get("pin"), f.has("remember"));
  });
  document.addEventListener("input", e => {
    if (e.target.form?.id !== "owner-login") return;
    if (e.target.name === "pin") pendingPin = e.target.value;
    if (e.target.name === "remember") rememberOwner = e.target.checked;
    if (e.target.name === "team") {
      selectedOwner = e.target.value; pendingPin = ""; e.target.form.elements.pin.value = "";
    }
  });
  document.addEventListener("click", e => {
    if (e.target.closest?.("[data-owner-out]")) signOutOwner();
    if (e.target.closest?.("[data-owner-guest]") && !owner) {
      guestChoice(true); forgetSession(); loginError = ""; location.hash = loginReturn || "matchup"; loginReturn = "";
    }
    if (e.target.closest?.("[data-alert-prompt-dismiss]")) { notificationPrompt = false; route(); }
    if (e.target.closest?.("[data-alert-prompt-open]")) { notificationPrompt = false; location.hash = "alerts"; }
    const tab = e.target.closest?.("[data-refresh-owner]")?.dataset.refreshOwner;
    if (tab && owner?.ready) {
      expireOwner();
      if (owner && (!hasDraft(ownerTabs[tab]) || confirm("Refresh and discard your unsaved changes?"))) {
        loadOwnerTab(tab, owner);
      }
    }
  });
  window.addEventListener("hashchange", () => { pendingPin = ""; revisitOwner(); });
  document.addEventListener("visibilitychange", revisitOwner);
  // Check expiry again after a suspended browser restores this page.
  window.addEventListener("pageshow", revisitOwner);

  const mvOpt = (x, dis) => `<option value="${esc(x.name)}"${x.name === MV.add ? " selected" : ""}${dis ? " disabled" : ""}>${esc(x.name)}${x.role ? " · " + esc(x.role) : ""}${x.avg ? " · " + esc(x.avg) : ""}${x.pro ? " · " + esc(x.pro) : ""}${x.individualClaim ? " (claim by " + esc(etFull(x.deadline)) + ")" : dis ? " (on waivers)" : ""}</option>`;
  const mvStatus = s => `<span class="trs ${s === "Won" ? "approved" : s === "Lost" ? "vetoed" : ""}">${esc(s)}</span>`;
  // Summary card at the top of Moves (2026-12-14 review): state, when claims clear, my waiver spot, the roster rules, two
  // buttons. The long explanation sits behind "View full rules". The script's phase wins once the owner has opened with a PIN.
  const RULES = `<ul class="wvrules">
      <li>When a week goes Final (Monday 12:00 a.m. ET) it's <b>waiver claims only for 24 hours</b>. Everyone on no roster is on waivers.</li>
      <li>List the players you want and who you'd drop, ranked. Your claims are private.</li>
      <li>Claims run at the end of the window in waiver order. A team that wins a claim drops to the back of the order.</li>
      <li>After that it's <b>free agency</b> until the next lock: first come, first served, added right away.</li>
      <li>Rosters are 6 players (4 starters, 2 bench), so every add needs a drop. A dropped player sits on waivers for 24 hours.</li>
      <li>One AM (Pro-Am) player per roster, and an AM can only be swapped for another AM. Newly registered AMs have an individual claim window.</li>
      <li>Nothing changes while rosters are locked.</li></ul>`;
  function waiverCard() {
    const sp = MV.view && MV.view.phase, w = waiverPhase() || {}, kind = sp ? sp.kind : w.kind;
    const until = sp ? sp.claimsTo : w.until && new Date(w.until).toISOString(), lock = sp ? sp.lockAt : w.lock;
    const me = MV.view ? MV.team : myTeam(), t = me && team(me);
    const spot = MV.view && MV.view.waiverSpot ? MV.view.waiverSpot : t && t.waiver;
    const S = { claims: ["open", "Waivers open"], fa: ["fa", "Free agency open"], running: ["run", "Processing claims"], form: ["run", "Processing claims"] }[kind] || ["shut", "Rosters locked"];
    const fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const when = kind === "claims" && until ? fact("Claims clear", esc(etFull(until)))
      : kind === "fa" ? fact("Next lock", lock ? esc(etFull(lock)) : "Time TBA")
      : kind === "running" || kind === "form" ? fact("Free agency", "Opens in a few minutes")
      : fact("Waivers open", "Mon 12:00 AM ET, once the week is Final");
    const go = kind === "claims" ? "Submit claim" : kind === "fa" ? "Add a free agent" : "";
    const per = NEWLOOK ? (sp && sp.name) || (D.period && periodName(D.period.id)) : "";
    return `<div class="wvcard ${S[0]}"><p class="wvstate"><span class="wvdot" aria-hidden="true"></span>${S[1]}${per ? `<span class="mv-per">${esc(per)}</span>` : ""}</p>
      <dl class="wvfacts">${when}${fact(t ? "Your priority" : "Priority", spot ? `#${esc(spot)}` : `<span class="mute">Sign in to check</span>`)}${fact("AM players", "1, AM for AM only")}${fact("Roster size", "6 (4 + 2 bench)")}</dl>
      <div class="wvbtns">${go ? `<button type="button" class="wvgo" data-mvgo>${go}</button>` : ""}<button type="button" class="wvmore" data-mvrules aria-expanded="${!!MV.rules}" aria-controls="wvrules">${MV.rules ? "Hide full rules" : "View full rules"}</button></div>
      <div id="wvrules"${MV.rules ? "" : " hidden"}>${RULES}</div></div>`;
  }
  document.addEventListener("click", e => {
    if (!e.target.closest) return;
    if (e.target.closest("[data-mvrules]")) { MV.rules = !MV.rules; route(); return; }
    if (e.target.closest("[data-mvgo]")) {
      const el = MV.view ? document.querySelector("#mvnew select[name=add]") : document.querySelector("#owner-login select, [data-refresh-owner]");
      const box = (el && el.closest("form")) || el;
      if (box) { box.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => el.focus({ preventScroll: true }), 350); }
    }
  });
  function movesView() {
    $("#picker").innerHTML = "";
    if (NEWLOOK) return movesNew();
    let h = `<section class="lineup" aria-labelledby="mvh"><div class="mhead"><h2 id="mvh">Waiver claims &amp; pickups</h2></div>`;
    h += waiverCard();
    h += waiverStrip();
    const newAms = D?.newAm?.length ? D.newAm : (MV.view?.newAm || []);
    if (newAms.length) h += `<h3 class="pm">New AM waivers</h3><ul class="mvclaims">${newAms.map(x =>
      `<li><span><b>${playerLabel(x.name)}</b> · ${newAmCountdown(x)}</span></li>`).join("")}</ul>`;

    if (!C.lineupUrl) return h + `<p class="empty">Moves aren't switched on yet.</p>${movesFeed()}</section>`;
    h += `${ownerBar("moves")}`;
    const v = MV.view;
    if (v) {
      const p = v.phase || {}, roster = v.roster || [], avail = v.available || [];
      // The card above already says the phase, the deadline and the waiver spot; only a closed reason needs a line here.
      if (p.kind !== "claims" && p.kind !== "fa") h += `<p class="lumsg lockd">${p.kind === "form" || p.kind === "running" ? "⏳" : "🔒"} ${esc(p.reason || "Moves are closed right now.")}${p.kind === "form" ? ` <a href="${esc(C.waiverFormUrl)}" target="_blank" rel="noopener">Waiver form ↗</a>` : ""}</p>`;
      const rosterList = `<ul class="trpick">${roster.map(n => { const r = roleOf(canonName(n)), c = roleCls(r); return `<li><span class="nm ${c}">${playerName(n)}</span> ${roleBadge(n, r || "Role not set")}${amTag(n)}</li>`; }).join("")}</ul>`;
      h += `<div class="dcols"><div class="dc"><h3 class="pm">Your roster</h3>${roster.length ? rosterList : `<p class="empty">Roster not found.</p>`}`;
      const claims = v.claims || [], pend = claims.filter(c => c.status === "Pending"), done = claims.filter(c => c.status !== "Pending");
      const btn = (act, id, label, cls, dis) => `<button type="button" class="trb ${cls || ""}" data-mvact="${act}" data-mvid="${esc(id)}"${MV.busy || dis ? " disabled" : ""}>${label}</button>`;

      if (p.kind === "claims" || pend.length) {
        h += `<h3 class="pm">Your claims</h3>` + (pend.length ? `<ol class="mvclaims">${pend.map((c, i) => `<li><span><b>Add ${playerLabel(c.add)}</b>, ${c.drop ? `drop ${playerLabel(c.drop)}` : `<b class="needdrop">pick a drop:</b> <select data-mvdrop="${esc(c.id)}"${MV.busy ? " disabled" : ""}><option value="">Who do you drop?</option>${roster.map(n => `<option value="${esc(n)}">${playerLabel(n)}</option>`).join("")}</select>`}</span>
          <span class="trbtns">${btn("up", c.id, "▲", "ghost", c.editable === false || i === 0)}${btn("down", c.id, "▼", "ghost", c.editable === false || i === pend.length - 1)}${btn("moves_cancel", c.id, "Cancel", "ghost", c.editable === false)}</span></li>`).join("")}</ol>
          ${pend.some(c => !c.drop) ? `<p class="lumsg err">A claim from the old waiver form needs a drop. Pick one before ${etFull(p.claimsTo)} or it's skipped.</p>` : ""}
          <p class="fine">Claim 1 is tried first. If you win one, your next claim waits until every team above you in the new order has had its turn.</p>` : `<p class="empty">No claims yet.</p>`);
      }
      if (done.length) h += `<h3 class="pm">Claim results</h3><ul class="mvclaims">${done.map(c => `<li><span><b>Add ${playerLabel(c.add)}</b>, drop ${playerLabel(c.drop)}${c.note ? `<br><small class="mvnote">${esc(c.note)}</small>` : ""}</span>${mvStatus(c.status)}</li>`).join("")}</ul>`;
      h += `</div><div class="dc">`;
      if (p.kind === "claims" || p.kind === "fa") {
        const fa = p.kind === "fa", sorted = avail.slice().sort((a, b) => (parseFloat(b.avg) || 0) - (parseFloat(a.avg) || 0));
        const list = sorted.map(x => mvOpt(x, x.individualLocked || (x.individualClaim && (!x.deadline || Date.parse(x.deadline) <= Date.now())) || (fa && x.onWaivers && !x.individualClaim))).join("");
        const individual = avail.some(x => x.name === MV.add && x.individualClaim);
        h += `<h3 class="pm">${fa ? "Add a free agent" : "Add a claim"}</h3><form id="mvnew" class="lupicks">
          <label class="luform"><span>${miniFace(MV.add)}Add ${playerCrest(MV.view.available?.find(x => x.name === MV.add) || MV.add)}</span> <select name="add" required><option value="">Choose a player</option>${list}</select></label>
          <label class="luform"><span>${miniFace(MV.drop)}Drop ${playerCrest(MV.drop)}</span> <select name="drop" required><option value="">Choose who to drop</option>${roster.map(n => `<option value="${esc(n)}"${n === MV.drop ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
          ${fa && !individual && MV.add && MV.drop ? `<p class="fine">This adds <b>${playerLabel(MV.add)}</b> to your roster now and puts <b>${playerLabel(MV.drop)}</b> on waivers for 24 hours. It can't be undone here.</p>` : ""}
          <button type="submit"${!MV.add || !MV.drop || MV.busy ? " disabled" : ""}>${fa && !individual ? "Add now" : "Save claim"}</button></form>`;
      }
    }
    if (MV.msg) h += `<p class="lumsg ${MV.busy ? "wait" : MV.err ? "err" : "ok"}" role="status">${esc(MV.msg)}</p>`;
    return h + movesFeed() + (v ? `</div></div>` : "") + `</section>`;
  }
  // New look Moves: the same card, claims, form, buttons and requests as movesView, laid out as rows, with a short list
  // of the best available players above Your roster. Nothing about how moves work differs.
  function movesNew() {
    const v = MV.view, signed = !!owner?.ready, lcn = n => String(canonName(n) || "").toLowerCase();
    const newAms = D?.newAm?.length ? D.newAm : (v?.newAm || []);
    const ams = newAms.length ? `<div class="fx-sect"><h2>New AM waivers</h2></div><ul class="mv-rows mv-ams">${newAms.map(x =>
      `<li><span><b>${playerLabel(x.name)}</b> · ${newAmCountdown(x)}</span></li>`).join("")}</ul>` : "";
    const msg = MV.msg ? `<p class="lumsg ${MV.busy ? "wait" : MV.err ? "err" : "ok"}" role="status">${esc(MV.msg)}</p>` : "";
    const feed = `<div class="mv-latest">${movesFeed()}</div>`, order = `<div class="mv-order">${waiverStrip()}</div>`;
    let h = `<section class="lineup mv-new" aria-labelledby="mvh"><h2 id="mvh" class="sr">Waiver claims &amp; pickups</h2>`;
    if (!C.lineupUrl) return h + `<div class="mv-top">${waiverCard()}<p class="empty">Moves aren't switched on yet.</p></div>${order}${feed}</section>`;
    h += `<div class="mv-top">${signed ? ownerBar("moves") : ""}${waiverCard()}${ams}</div>${order}`;
    if (!signed) h += `<div class="mv-body">${ownerBar("moves")}${msg}</div>`;
    else if (!v) h += msg ? `<div class="mv-body">${msg}</div>` : "";
    else {
      const p = v.phase || {}, roster = v.roster || [], avail = v.available || [], open = p.kind === "claims" || p.kind === "fa";
      const info = n => { for (const l of D.lineups) { const q = [...l.starters, ...(l.bench || [])].find(x => lcn(x.player) === lcn(n)); if (q) return q; }
        return (D.stats || []).find(x => lcn(x.player) === lcn(n)) || { player: n }; };
      const num = a => { const x = parseFloat(a); return isFinite(x) ? `<span class="mv-num"><b>${pointValue(x)}</b><small>season avg</small></span>` : ""; };
      const avgOf = n => num((D.stats || []).find(x => lcn(x.player) === lcn(n))?.avg);
      const tags = (n, rl, pl) => `<span class="tag ${roleCls(rl)}">${esc(rl || "Role not set")}</span>${amTag(n)}${proLogo(pl)}${flagTag(flagOfName(n))}`;
      const who = (n, rl, pl, sub) => `<span class="mv-who"><span class="nm ${roleCls(rl)}" data-player="${esc(n)}">${esc(n)}</span><span class="mv-meta">${tags(n, rl, pl)}${sub ? `<span>${esc(sub)}</span>` : ""}</span></span>`;
      const line = n => { const rl = roleOf(canonName(n)); return `<span class="mv-pl">${portrait({ player: n })}<span class="nm ${roleCls(rl)}">${esc(n)}</span>${tags(n, rl, info(n))}</span>`; };
      const claims = v.claims || [], pend = claims.filter(c => c.status === "Pending"), done = claims.filter(c => c.status !== "Pending");
      const btn = (act, id, label, cls, dis, aria) => `<button type="button" class="${cls}" data-mvact="${act}" data-mvid="${esc(id)}"${aria ? ` aria-label="${aria}"` : ""}${MV.busy || dis ? " disabled" : ""}>${label}</button>`;
      const arrow = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
      let a = "";
      if (p.kind === "claims" || pend.length) {
        a += `<div class="fx-sect"><h2>Your claims</h2><span>Only you see these</span></div>` + (pend.length ? `<ol class="mv-rows mv-claims">${pend.map((c, i) => `<li><span class="sl">${i + 1}</span><div class="mv-claim">
            <span class="mv-cap">Add</span>${line(c.add)}<span class="mv-cap">Drop</span>${c.drop ? line(c.drop)
              : `<label class="mv-needdrop"><b class="needdrop">Pick a drop:</b> <select data-mvdrop="${esc(c.id)}"${MV.busy ? " disabled" : ""}><option value="">Who do you drop?</option>${roster.map(n => `<option value="${esc(n)}">${playerLabel(n)}</option>`).join("")}</select></label>`}
            <div class="mv-btns">${btn("up", c.id, arrow("M6 15l6-6 6 6"), "mv-sq", c.editable === false || i === 0, `Move claim ${i + 1} up`)}${btn("down", c.id, arrow("M6 9l6 6 6-6"), "mv-sq", c.editable === false || i === pend.length - 1, `Move claim ${i + 1} down`)}${btn("moves_cancel", c.id, "Cancel claim", "mv-cancel", c.editable === false)}</div></div></li>`).join("")}</ol>
          ${pend.some(c => !c.drop) ? `<p class="lumsg err">A claim from the old waiver form needs a drop. Pick one before ${etFull(p.claimsTo)} or it's skipped.</p>` : ""}
          <p class="mv-note">Claim 1 is tried first. If you win one, your next claim waits until every team above you in the new order has had its turn.</p>` : `<p class="empty">No claims yet.</p>`);
      }
      if (done.length) a += `<div class="fx-sect"><h2>Claim results</h2></div><ul class="mv-rows mv-done">${done.map(c => `<li><span><b>Add ${playerLabel(c.add)}</b>, drop ${playerLabel(c.drop)}${c.note ? `<br><small class="mvnote">${esc(c.note)}</small>` : ""}</span>${mvStatus(c.status)}</li>`).join("")}</ul>`;
      const sorted = avail.slice().sort((x, y) => (parseFloat(y.avg) || 0) - (parseFloat(x.avg) || 0));
      if (open) {
        const fa = p.kind === "fa";
        const list = sorted.map(x => mvOpt(x, x.individualLocked || (x.individualClaim && (!x.deadline || Date.parse(x.deadline) <= Date.now())) || (fa && x.onWaivers && !x.individualClaim))).join("");
        const individual = avail.some(x => x.name === MV.add && x.individualClaim), claim = !fa || individual;
        a += `<div class="fx-sect"><h2>${fa ? "Add a free agent" : "Add a claim"}</h2></div><form id="mvnew" class="mv-form">
          <label><span>Add</span><select name="add" required><option value="">Choose a player</option>${list}</select></label>
          <label><span>Drop</span><select name="drop" required><option value="">Choose who to drop</option>${roster.map(n => `<option value="${esc(n)}"${n === MV.drop ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
          ${!claim && MV.add && MV.drop ? `<p class="mv-note">This adds <b>${playerLabel(MV.add)}</b> to your roster now and puts <b>${playerLabel(MV.drop)}</b> on waivers for 24 hours. It can't be undone here.</p>` : ""}
          <button type="submit"${!MV.add || !MV.drop || MV.busy ? " disabled" : ""}>${claim ? "Save claim" : "Add now"}</button>
          ${MV.busy || (MV.add && MV.drop) ? "" : `<p class="mv-note">Pick ${MV.add ? "who to drop" : MV.drop ? "who to add" : "who to add and who to drop"} to ${claim ? "save this claim" : "add the player"}.</p>`}</form>`;
      }
      const top = open ? `<div class="fx-sect"><h2>Available players</h2><span>${p.kind === "claims" ? "On waivers" : "Free agency"}</span></div><ul class="mv-rows mv-avail">${sorted.slice(0, 5).map(x =>
        `<li>${portrait({ player: x.name })}${who(x.name, x.role || roleOf(canonName(x.name)), { player: x.name, proTeam: x.pro }, x.pro)}${num(x.avg)}</li>`).join("")}<li class="mv-all"><a href="#players">All available players<span aria-hidden="true">›</span></a></li></ul>` : "";
      const mine = `<div class="fx-sect"><h2>Your roster</h2><span>${roster.length} of 6</span></div>` + (roster.length ? `<ul class="mv-rows mv-roster">${roster.map(n =>
        `<li>${portrait({ player: n })}${who(n, roleOf(canonName(n)), info(n))}${avgOf(n)}</li>`).join("")}</ul>` : `<p class="empty">Roster not found.</p>`);
      h += `<div class="mv-body"><div class="mv-cols"><div>${p.kind === "claims" || p.kind === "fa" ? "" : `<p class="lumsg lockd">${esc(p.reason || "Moves are closed right now.")}${p.kind === "form" ? ` <a href="${esc(C.waiverFormUrl)}" target="_blank" rel="noopener">Waiver form ↗</a>` : ""}</p>`}${a}${msg}</div><div>${top}${mine}</div></div></div>`;
    }
    return h + feed + `</section>`;
  }
  // Only the original request may write. A lost response is never retried.
  async function submitPickup(body) {
    if (MV.busy || !owner?.ready) return;
    const pickupSession=owner, team=MV.team, session=owner.token, requestId=crypto.randomUUID();
    const started=performance.now();
    MV.busy=true; MV.err=false; MV.msg="Confirming pickup…"; route();
    let confirmed=false, finished=false, pollTimer, checking=false, resolveReceipt;
    const receipt=new Promise(resolve=>{resolveReceipt=resolve;});
    async function post(data, ms) {
      const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),ms);
      try {
        const res=await fetch(C.lineupUrl,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},
          body:JSON.stringify({...data,team,session,requestId}),signal:ctl.signal});
        if (!res.ok) throw Error("Moves response unavailable");
        return await res.json();
      } finally { clearTimeout(timer); }
    }
    function show(r) {
      if (finished || MV.team!==team || (confirmed && !r.ok)) return;
      if (r.view) MV.view=r.view;
      if (r.ok) {
        if (!confirmed) {
          confirmed=true;
          owner.revision++;
          try { localStorage.setItem("fgbf-change", String(Date.now())); } catch (_) {}
          if (typeof LU !== "undefined" && LU.team===team) {
            LU.data=null; LU.dirty=false; LU.picks=[]; LU.msg="Roster changed. Open your lineup again."; LU.err=false;
          }
          if (typeof TR !== "undefined" && (TR.team===team || TR.to===team)) {
            TR.view=null; TR.give=[]; TR.get=[];
          }
          console.info("Pickup confirmed in",Math.round(performance.now()-started),"ms");
          MV.add=""; MV.drop="";
          if (!r.view && MV.view) {
            MV.view.roster=MV.view.roster.map(n=>n===body.drop?body.add:n);
            MV.view.available=MV.view.available.filter(p=>p.name!==body.add && p.name!==body.drop);
          }
          try { pull(true); } catch (_) {}
        }
        MV.msg=r.msg || "Pickup recorded.";
        MV.err=false;
      } else {
        MV.err=true; MV.msg=r.error || "Pickup declined. Reload Moves.";
      }
      route();
    }
    async function check() {
      if (finished || confirmed || checking) return;
      checking=true;
      try {
        const status=await post({action:"moves_receipt"},6000);
        if (status.ok) { resolveReceipt(status); return; }
      } catch (_) {} finally { checking=false; }
      if (!finished && !confirmed) pollTimer=setTimeout(check,performance.now()-started<4000 ? 1200 : 8000);
    }
    pollTimer=setTimeout(check,2200);
    const notice=setTimeout(()=>{
      if (!finished && !confirmed) { MV.msg="Still confirming. Don’t submit again. You can check Transactions."; route(); }
    },3500);
    try {
      const write=post(body,150000);
      const r=await Promise.race([write,receipt]);
      // A receipt can beat the optional Discord/private workbook results.
      if (r.ok && !r.view) write.then(late=>{
        if (owner===pickupSession && late.ok && late.msg && MV.team===team && MV.msg===r.msg && !MV.busy) {
          MV.msg=late.msg; if (late.view) MV.view=late.view; route();
        }
      }).catch(()=>{});
      if (r.uncertain || (!r.ok && /something went wrong/i.test(r.error || ""))) throw Error("Unknown result");
      show(r);
    } catch (_) {
      if (!confirmed) {
        try { const r=await Promise.race([post({action:"moves_receipt"},7000),receipt]); if (r.ok) show(r); } catch (_) {}
      }
      if (!confirmed) {
        MV.view=null; MV.add=""; MV.drop=""; MV.err=true;
        MV.msg="Pickup unconfirmed. Check Transactions and reload Moves before submitting again.";
      }
    } finally {
      finished=true; clearTimeout(pollTimer); clearTimeout(notice); MV.busy=false; route();
    }
  }
  async function movesCall(body) {
    if (MV.busy || !owner?.ready) return;
    if (body.action === "moves_add") return submitPickup(body);
    MV.busy = true; MV.msg = "Sending…"; MV.err = false; route();
    try {
      const r = await ownerPost({ ...body, team: MV.team, session: owner.token }, false);
      if (r.ok && !r.view) { MV.err = true; MV.msg = "Moves aren't available yet. Try again later."; }
      else {
        if (r.view) MV.view = r.view;
        if (r.ok && (body.action === "moves_claim" || body.action === "moves_add")) { MV.add = ""; MV.drop = ""; }
        MV.err = !r.ok; MV.msg = r.ok ? r.msg || "" : r.error || "Couldn't reach the moves service.";
        if (r.ok && body.action === "moves_add") try { pull(true); } catch (x) {}
      }
    } catch (e) { MV.err = true; MV.msg = unknownWrite; }
    MV.busy = false; route();
  }
  document.addEventListener("submit", e => {
    if (e.target.id === "mvnew") { e.preventDefault(); if (!MV.view) return;
      if (MV.view.phase.kind === "fa" && !MV.view.available.some(x => x.name === MV.add && x.individualClaim)) movesCall({ action: "moves_add", add: MV.add, drop: MV.drop });
      else movesCall({ action: "moves_claim", add: MV.add, drop: MV.drop }); }
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-mvact]"); if (!b || MV.busy || !MV.view || b.dataset.mvid === "…") return;
    const act = b.dataset.mvact, id = b.dataset.mvid;
    if (act === "up" || act === "down") {
      const ids = (MV.view.claims || []).filter(c => c.status === "Pending" && c.editable !== false).map(c => c.id); if (ids.includes("…")) return;
      const i = ids.indexOf(id), j = act === "up" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      movesCall({ action: "moves_reorder", ids });
    }
    else movesCall({ action: act, id });
  });
  document.addEventListener("change", e => {
    if (!e.target.closest) return;
    if (e.target.dataset && e.target.dataset.mvdrop && e.target.value && !MV.busy) { const id = e.target.dataset.mvdrop, drop = e.target.value;
      movesCall({ action: "moves_setdrop", id, drop }); }
    if (e.target.closest("#mvnew") && !MV.busy) { if (e.target.name === "add") MV.add = e.target.value; if (e.target.name === "drop") MV.drop = e.target.value; MV.msg = ""; route(); }
  });

  // Home: a landing page for any owner. "My team" is remembered on this device only (localStorage).
  const MYKEY = "fgbf-myteam";
  const myTeam = () => { if (owner?.ready) return owner.team; try { const id = localStorage.getItem(MYKEY); return id && team(id) ? id : ""; } catch (e) { return ""; } };
  document.addEventListener("click", e => { const b = e.target.closest("[data-myteam]"); if (!b) return;
    try { b.dataset.myteam ? localStorage.setItem(MYKEY, b.dataset.myteam) : localStorage.removeItem(MYKEY); } catch (x) {} route(); });
  const eventArchives = new Map();
  const eventRoute = g => g.id === D.period.id ? "event" : "event/" + encodeURIComponent(g.id);
  const eventPlayerRoute = (g, name) => "#event-player/" + encodeURIComponent(g.id) + "/" + encodeURIComponent(name);
  const eventSeries = (p, g) => (p?.series || []).filter(s => s.periodId === g.id && Number.isFinite(s.score));
  function eventStats(g) {
    if (g.id === D.period.id) return D.breakdown || {};
    return eventArchives.get(g.id)?.data || {};
  }

  async function loadEventArchive(g) {
    if (eventArchives.has(g.id) || !g.final) return;
    const slot = {};
    eventArchives.set(g.id, slot);
    try {
      const url = new URL(C.feedUrl);
      url.searchParams.set("scoringPeriod", g.id);
      const response = await fetch(url, {signal:AbortSignal.timeout(30000)});
      const result = await response.json();
      if (!response.ok || !result.ok || result.periodId !== g.id || !(Array.isArray(result.scoring) || (C.backend && result.breakdown))) throw Error("Archive unavailable");
      slot.data = result.breakdown || window.FGBF_SCORING_PLAYERS(result.scoring);   // the new backend sends it worked out
    } catch {
      slot.failed = true;
    }
    if (location.hash === "#scores/" + encodeURIComponent(g.id) || location.hash === "#event/" + encodeURIComponent(g.id) || location.hash.startsWith("#event-player/" + encodeURIComponent(g.id) + "/") || location.hash.startsWith("#match/" + encodeURIComponent(g.id) + "/") ||
      (location.hash === "#stats" && (D.weeks || []).some(w => String(w.week) === String(statWeek) && w.periodId === g.id))) route();
    if (matchupPlayerContext?.period === g.id) refreshMatchupPlayer();
    if (generalPlayerContext?.period === g.id && dlg.open) {
      const y=dlg.querySelector(".pbody")?.scrollTop||0; dlg.innerHTML=`<div class="pbody">${playerSheet(generalPlayerContext.name,g.id)}</div>`; dlg.querySelector(".pbody").scrollTop=y;
    }
    updateSeasonPanels(); pumpSeasonArchives();
  }

  function eventMatchupScores(g) {
    const seen = new Set();
    return g.rows.map(r => {
      const a = team(r.owner), b = team(r.opp);
      if (!a || !b) return "";
      const key = [a.id,b.id].sort().join("|");
      if (seen.has(key)) return "";
      seen.add(key);
      const other = g.rows.find(r => r.owner === b.id && r.opp === a.id);
      const hide = !g.final && (g.id !== D.period.id || preEvent());
      const line = (t, score, won) => `<span class="event-team">${crest(t)}<span>${tname(t)}${won ? ' <small class="event-won">Won</small>' : ""}</span>
        <b>${ownerPoints(hide ? null : score)}</b></span>`;
      const link = matchupRoute(g,a.id);
      const lines = line(a,r.points,g.final && r.result === "W") + line(b,other?.points ?? r.against,g.final && other?.result === "W");
      return `<a class="event-game" href="#${esc(link)}">${lines}</a>`;
    }).join("");
  }

  // Every player with a score, a series or a roster spot in this period, highest score first.
  function eventPlayers(g, active, upcoming) {
    const names = new Map();
    for (const p of Object.values(eventStats(g))) names.set(canonName(p.player).toLowerCase(), {name:canonName(p.player), score:p.score});
    const rosters = active ? D.lineups.filter(l => l.periodId === g.id) : Object.values(g.final && archivedMatchup(g)?.teams || {});
    for (const l of rosters) for (const p of [...l.starters, ...(l.bench || [])]) {
      const name = canonName(p.player);
      const entry = names.get(name.toLowerCase()) || {name, score:null};
      entry.score ??= active ? pscoreNum(p) : p.score;
      names.set(name.toLowerCase(), entry);
    }
    for (const p of D.stats || []) {
      const series = upcoming ? [] : eventSeries(p,g);
      if (!series.length) continue;
      const entry = names.get(p.player.toLowerCase()) || {name:p.player, score:null};
      entry.series = series;
      names.set(p.player.toLowerCase(), entry);
    }
    return [...names.values()].sort((a,b) => (b.score ?? -Infinity) - (a.score ?? -Infinity) || a.name.localeCompare(b.name));
  }

  // PC "All scores", under the matchups: every pro player grouped by pro team, like the scoring tab. Teams go by their
  // series record in this event, then CDL standings. Scores are the sheet's finished values.
  function proGrid(g) {
    const phase = matchupPhase(g), up = phase === "up", active = g.id === D.period.id, now = active && !g.final;
    if (g.final && !active) loadEventArchive(g);
    const cdl = window.FGBF_CDL;
    cdl.refresh(D.season, () => { if ($(".d-clubs")) route(); });
    const rostered = new Map();
    for (const t of D.teams) {
      const l = matchupLineup(g, t.id); if (!l) continue;
      for (const p of l.starters) rostered.set(canonName(p.player).toLowerCase(), {p, t, bench:false});
      for (const p of l.bench || []) rostered.set(canonName(p.player).toLowerCase(), {p, t, bench:true});
    }
    const names = new Map(eventPlayers(g, active, up).map(p => [p.name.toLowerCase(), p]));
    // Before play starts every listed player appears, with the season average.
    if (up) for (const p of D.stats || []) { const k = p.player.toLowerCase(); if (!names.has(k)) names.set(k, {name:p.player, score:null}); }
    const clubs = new Map();
    for (const [key, entry] of names) {
      const own = rostered.get(key);
      const {base, st, score} = matchupPlayerInfo(g, own?.p || {player:entry.name});
      if (!base.proTeam) continue;
      const num = up ? st?.avg : own && now ? pscoreNum(base) : score ?? entry.score;
      const html = up ? (Number.isFinite(num) ? pointValue(num) : "—") : own && now ? pscoreHtml(base) : pointValue(num);
      const club = cdl.teamKey(base.proTeam);
      if (!clubs.has(club)) clubs.set(club, {name:base.proTeam, logo:playerTeamInfo(base)?.logo, players:[]});
      clubs.get(club).players.push({base, own, num, html});
    }
    if (!clubs.size) return "";
    const record = new Map();
    if (!up) for (const m of cdl.resultsFor(D, g.id)) for (const [side, name] of [[1,m.t1],[2,m.t2]]) {
      const k = cdl.teamKey(name), r = record.get(k) || {w:0, l:0};
      m.w === side ? r.w++ : r.l++;
      record.set(k, r);
    }
    const standings = cdl.standings(D.season);
    const order = [...clubs].sort(([a,x],[b,y]) => {
      const p = record.get(a) || {w:0,l:0}, q = record.get(b) || {w:0,l:0};
      return q.w - p.w || p.l - q.l || cdl.compareTeams(x.name, y.name, standings);
    });
    const cards = order.map(([k, c]) => {
      const r = record.get(k), pts = standings.get(k)?.points;
      const note = r ? `${r.w}–${r.l}` : up && pts != null ? `${pts} CDL pts` : "";
      const rows = c.players.sort((a,b) => (b.num ?? -Infinity) - (a.num ?? -Infinity)).map(({base, own, html}) =>
        `<button type="button" class="d-pl${own?.bench ? " d-bench" : ""}" data-player="${esc(base.player)}"${own ? ` data-match-period="${esc(g.id)}" data-match-owner="${esc(own.t.id)}"` : ""}>${portrait(base)}<span class="d-who"><b class="nm ${roleCls(base.role)}">${esc(base.player)}</b><span class="d-own">${base.role ? `<span class="tag ${roleCls(base.role)}">${esc(base.role)}</span>` : ""}<span>${own ? tname(own.t) + (own.bench ? " · bench" : "") : "Free agent"}</span></span></span><strong>${html}</strong></button>`).join("");
      return `<section class="d-club"><div class="d-clubhead">${proBadge(c.name, c.logo)}<h3>${esc(c.name)}</h3><span>${note}</span></div>${rows}</section>`;
    }).join("");
    return `<h2 class="d-more">All players</h2><p class="d-sub">${up ? "Season averages until play starts · teams in CDL standings order" : "Event points · teams by series record this event, then CDL standings"}${g.final && !active && !eventArchives.get(g.id)?.data ? (eventArchives.get(g.id)?.failed ? " · archived stats are unavailable" : " · loading archived stats…") : ""}</p><div class="d-clubs">${cards}</div>`;
  }

  let eventQuery = "", eventSort = "score";
  function refreshEventStandings() {
    window.FGBF_CDL.refresh(D.season, () => {
      if (statGroup === "team" && $("#stt")) {
        const sort = document.activeElement?.dataset.statGroup;
        route();
        if (sort) $(`[data-stat-group="${sort}"]`)?.focus({preventScroll:true});
        return;
      }
      if (eventSort !== "team" || !$("#event-players")) return;
      const focused = document.activeElement;
      const search = focused.matches("[data-event-filter]");
      const sort = focused.dataset.eventSort;
      route();
      if (search) $("[data-event-filter]")?.focus({preventScroll:true});
      if (sort) $(`[data-event-sort="${sort}"]`)?.focus({preventScroll:true});
    });
  }

  function eventView(k) {
    const groups = matchupPeriods();
    const current = groups.find(g => g.id === D.period.id);
    const g = groups.find(g => eventRoute(g) === k) || current;
    const active = current.id === g.id;
    const phase = g.final ? "final" : !active ? "up" : matchupPhase(g);
    $("#picker").innerHTML = "";
    const periodNav = periodSelector(groups,g,eventRoute);
    if (g.final && !active) loadEventArchive(g);
    const stat = eventStats(g);
    const upcoming = phase === "up";
    const list = eventPlayers(g, active, upcoming);
    const query = eventQuery.toLowerCase().trim();
    const cdl = window.FGBF_CDL;
    const results = cdl.resultsFor(D, g.id);
    const periodEnd = D.periods?.find(p => p.id === g.id)?.end || (active ? D.period.end : null);
    const row = p => {
      const count = p.series?.length || 0;
      const avg = count ? p.series.reduce((sum,s) => sum+s.score,0)/count : null;
      const name = p.name.toLowerCase();
      const club = cdl.eventTeam(name, playerTeamInfo(p.name)?.name, periodEnd, D.transfers, canonName);
      const played = upcoming ? [] : cdl.playerSeries(p.series, stat[name], club, results, oppName);
      const orbs = played.map(({series,result}) => playedOrb({ ...series, oppLogo: series.opp ? (D?.teamAssets?.[series.opp.toLowerCase()] || `logos/pro/${proSlug(series.opp)}.png`) : null }, result));
      return `<tr data-event-name="${esc(name)}"${name.includes(query) ? "" : " hidden"}>
        <td><a class="tcell event-player-link" href="${esc(eventPlayerRoute(g,p.name))}">${playerLabel(p.name)}</a>${orbs.length ? `<span class="ostrip event-orbs" role="group" aria-label="Played opponents">${orbs.join("")}</span>` : ""}</td>
        <td class="num event-points"><b>${pointValue(upcoming ? null : p.score)}</b></td><td class="num">${pointValue(upcoming ? null : avg)}</td></tr>`;
    };
    let bodies;
    if (eventSort === "team") {
      refreshEventStandings();
      const standings = cdl.standings(D.season);
      const byTeam = new Map();
      for (const p of list) {
        const name = playerTeamInfo(p.name)?.name || "";
        if (!byTeam.has(name)) byTeam.set(name, []);
        byTeam.get(name).push(p);
      }
      bodies = [...byTeam].sort(([a],[b]) => cdl.compareTeams(a, b, standings)).map(([name, players]) => {
        const visible = players.some(p => p.name.toLowerCase().includes(query));
        const logo = name ? proBadge(name,playerTeamInfo(players[0].name)?.logo) : "";
        const standing = standings.get(cdl.teamKey(name));
        return `<tbody data-event-team${visible ? "" : " hidden"}><tr><th class="event-team-heading" scope="rowgroup" colspan="3"><span>${logo}${esc(name || "Team unlisted")}${standing ? `<small>${standing.points} CDL pts</small>` : ""}</span></th></tr>${players.map(row).join("")}</tbody>`;
      }).join("");
    } else {
      bodies = `<tbody>${list.map(row).join("")}</tbody>`;
    }
    const archive = eventArchives.get(g.id);
    const games = eventMatchupScores(g);
    return `<section class="event-week"><div class="event-hero"><div class="event-title"><h2>Event</h2>${phaseBadge(g.final ? "final" : "provisional",phase)}</div>
      <nav class="event-actions" aria-label="Event shortcuts"><a href="#myteam">My Team</a><a href="#schedule">Pro schedule</a><a href="#${g.id === D.period.id ? "matchup" : esc(matchupRoute(g,myTeam() || g.rows[0]?.owner || D.teams[0].id))}">Full matchups <span aria-hidden="true">↗</span></a></nav></div>
      ${periodNav}
      <h3>Fantasy matchups</h3><div class="event-games">${games || '<p class="empty">Pairings haven’t been posted yet.</p>'}</div></section>
      <section class="event-scoreboard" aria-labelledby="event-players"><h2 id="event-players">All player scores</h2>
      ${g.final && !active && !archive?.data ? `<p class="fine">${archive?.failed ? 'Archived map stats are unavailable. Published scores still appear below.' : 'Loading archived map stats…'}</p>` : ""}
      ${upcoming ? `<p class="empty">Player scores appear here once ${esc(periodName(g.id))} starts.${list.length ? ` ${list.length} players are listed for it.` : ""} <a href="#stats">Season averages ›</a></p>` : list.length ? `<div class="event-toolbar"><label class="event-search"><input type="search" aria-label="Find a player" data-event-filter value="${esc(eventQuery)}" placeholder="Find a player"></label>
        <div class="event-sort" role="group" aria-label="Sort player scores">
          <button type="button" data-event-sort="score" aria-pressed="${eventSort === "score"}">Score</button>
          <button type="button" data-event-sort="team" aria-pressed="${eventSort === "team"}">Team</button>
        </div></div>
        <div class="event-table-wrap"><table class="event-table"><thead><tr><th scope="col">Player</th><th scope="col" class="num">Event pts</th><th scope="col" class="num">Series avg</th></tr></thead>${bodies}</table>
        <p class="event-no-results" role="status"${list.some(p => p.name.toLowerCase().includes(query)) ? " hidden" : ""}>No players match your search.</p></div>`
        : '<p class="empty">Player scores appear after the first stats are posted.</p>'}</section>`;
  }

  document.addEventListener("click", e => {
    const button = e.target.closest("[data-event-sort]");
    if (!button || button.dataset.eventSort === eventSort) return;
    eventSort = button.dataset.eventSort;
    route();
    $('[data-event-sort="' + eventSort + '"]')?.focus({preventScroll:true});
  });
  document.addEventListener("input", e => {
    if (!e.target.matches("[data-event-filter]")) return;
    eventQuery = e.target.value;
    const q = eventQuery.toLowerCase().trim();
    document.querySelectorAll("[data-event-name]").forEach(row => { row.hidden = !row.dataset.eventName.includes(q); });
    document.querySelectorAll("[data-event-team]").forEach(group => { group.hidden = !group.querySelector("[data-event-name]:not([hidden])"); });
    $(".event-no-results").hidden = Boolean($("[data-event-name]:not([hidden])"));
  });

  function eventPlayerView(k) {
    $("#picker").innerHTML = "";
    const [,period,encoded] = k.split("/");
    const g = matchupPeriods().find(x => encodeURIComponent(x.id) === period);
    let name;
    try { name = decodeURIComponent(encoded || ""); } catch { name = ""; }
    if (!g || !name) return '<p class="empty"><a href="#event">Return to event scores</a></p>';
    const active = g.id === D.period.id;
    const phase=matchupPhase(g);
    if (g.final && !active) loadEventArchive(g);
    const key=canonName(name).toLowerCase(), p=(D.stats || []).find(p=>canonName(p.player).toLowerCase()===key);
    const bd=phase==="up"?null:eventStats(g)[key], series=phase==="up"?[]:eventSeries(p,g);
    const score=phase==="up"?null:bd?.score ?? (g.final ? Object.values(archivedMatchup(g)?.teams || {}).flatMap(l=>[...l.starters,...(l.bench||[])]).find(p=>canonName(p.player).toLowerCase()===key)?.score : null);
    return `<section class="event-scoreboard event-player-detail"><a class="event-back" href="#${esc(eventRoute(g))}">‹ ${esc(periodName(g.id))} scores</a>
      <header class="ph pd-header">${portrait(p||{player:name})}<div><h2 class="nm ${roleCls(p?.role)}">${esc(name)}${playerCrest(name)}</h2><p class="meta">${esc(p?.role || "")}</p></div></header>
      ${dashboardPeriodPicker(name,g)}
      <div class="ptot pd-score"><span>${esc(periodName(g.id))} score</span><b>${pointValue(score)}</b>${phaseBadge(g.final?"final":"provisional",phase)}</div>
      ${dashboardWeek(g,p,bd,series,score)}${series.length?formGraph({...p,series},"Selected period"):""}
      <h3 class="pm">Series and map stats</h3>${eventSeriesMaps(bd,series)}
      ${dashboardSeason(name)}
      ${bd ? breakdownView(bd,score) : `<p class="fine">${phase==="up"?"This period has not started.":g.final&&!active&&!eventArchives.get(g.id)?.failed?"Loading archived map stats…":"Map stats aren’t available for this player yet."}</p>`}</section>`;
  }

  function eventSeriesMaps(bd, series) {
    const slots = new Map();
    for (const m of bd?.modes || []) for (const map of m.maps) {
      if (map[6] == null) continue;
      if (!slots.has(map[6])) slots.set(map[6], []);
      slots.get(map[6]).push({mode:m.mode, map});
    }
    const sort = (a,b) => (a === "Final" ? Infinity : a) - (b === "Final" ? Infinity : b);
    return [...slots.keys()].sort(sort).map((key,i) => {
      const maps = slots.get(key);
      const order = {HP:[1,4], SND:[2,5], HJ:[3,6], CTRL:[3,6], CTL:[3,6]};
      const mapNumber = ({mode,map}) => key === "Final" ? map[9] : order[mode.toUpperCase()]?.[map[7]];
      maps.sort((a,b) => (mapNumber(a) ?? 99) - (mapNumber(b) ?? 99));
      const opponent = maps.find(x => x.map[0])?.map[0];
      const name = opponentName(opponent);
      const saved = series[i];
      const points = saved && name.toLowerCase() === String(saved.opp || "").toLowerCase() ? saved.score : null;
      const logo = saved && name.toLowerCase() === opponentName(saved.opp).toLowerCase() ? saved.oppLogo : null;
      return `<details class="event-series"><summary><span class="event-series-label">${key === "Final" ? "Final" : "Series " + key}${opponent ? ' · vs ' + opponentLabel(opponent,logo) : ""}</span><b>${pointValue(points)}</b></summary>
        <table class="maps"><thead><tr><th>Mode</th><th class="num">K</th><th class="num">D</th><th class="num">Obj</th><th class="num">Rnds</th><th class="num">Pts</th></tr></thead>
        <tbody>${maps.map(({mode,map}) => `<tr><td>${mapNumber({mode,map}) ? mapNumber({mode,map}) + " · " : ""}${esc(modeName(mode))}${map[8] ? `<span class="event-map-name">${esc(map[8])}</span>` : ""}</td><td class="num">${nv(map[1])}</td><td class="num">${nv(map[2])}</td><td class="num">${nv(map[3])}</td><td class="num">${ruleOf(mode)?.per === "round" ? nv(map[5]) : "—"}</td><td class="num">${pointValue(map[4])}</td></tr>`).join("")}</tbody></table></details>`;
    }).join("") + (series.length ? `<details class="event-series"><summary><span class="event-series-label">Official series points</span></summary><ol>${series.map(s => `<li><span class="event-official-line"><span>vs ${opponentLabel(s.opp,s.oppLogo)}</span><b>${pointValue(s.score)}</b></span></li>`).join("")}</ol></details>` : "");
  }

  // ---- Team > Roster (redesign, 2026-12-24). Display only: every number is the feed's. ----
  const proLogo = (p, cls = "") => { const i = playerTeamInfo(p); return `<span class="fx-pro ${cls}">${i ? proBadge(i.name, i.logo) : `<span class="pro" title="Pro team not listed">?</span>`}</span>`; };
  const etDate = iso => new Intl.DateTimeFormat("en-CA", { timeZone: C.timeZone }).format(new Date(iso));
  const shortClock = iso => etClock(iso).replace(/ ET$/, "").replace(/\s?AM$/i, "a").replace(/\s?PM$/i, "p");
  const proMatches = (p, periodId) => { const i = playerTeamInfo(p); if (!i) return [];
    const n = i.name.toLowerCase();
    return (D.bp || []).filter(m => m.periodId === periodId && m.start && [m.t1, m.t2].some(t => String(t || "").toLowerCase() === n))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start)); };
  // Match days of the period for one player's pro team. "Bracket" = a later day with no match set yet.
  function dayStrip(p) {
    const P = D.period, ms = proMatches(p, P.id);
    if (!ms.length) return `<p class="fx-nomatch">No match posted yet</p>`;
    const span = P.start && P.end ? Math.round((Date.parse(P.end) - Date.parse(P.start)) / 864e5) + 1 : 0;
    const days = span > 0 && span <= 4 ? Array.from({ length: span }, (_, i) => new Date(Date.parse(P.start) + i * 864e5).toISOString().slice(0, 10))
      : [...new Set(ms.map(m => etDate(m.start)))].slice(0, 4);
    const next = ms.find(m => Date.parse(m.start) > Date.now() - 36e5);
    return `<div class="fx-days" aria-label="Pro matches, Eastern Time">${days.map(day => {
      const on = ms.filter(m => etDate(m.start) === day), later = day > etDate(ms[ms.length - 1].start);
      return `<span class="${next && etDate(next.start) === day ? "on" : on.length ? "has" : ""}"><b>${ymd(day, { weekday: "short", day: "numeric" }).replace(",", "").split(" ").reverse().sort((a, b) => /\d/.test(a) - /\d/.test(b)).join(" ")}</b>${on.length ? `<em>${on.map(m => shortClock(m.start)).join(", ")}</em>` : later && !p.proOut ? "<em>Bracket</em>" : "<em>—</em>"}</span>`; }).join("")}</div>`;
  }
  // The last finished period's published score for this player, or null. Loads that period's archive once.
  function lastPeriodScore(name) {
    const g = matchupPeriods().filter(x => x.final && x.id !== D.period.id).pop();
    if (!g) return null;
    loadEventArchive(g);
    const score = statsPeriodValues(g).get(canonName(name).toLowerCase());
    return score == null ? null : { label: periodName(g.id), score };
  }
  function rosterCard(p, bench, teamId) {
    const r = roleCls(p.role), live = !preEvent();
    let note = "";
    if (live) note = `Season avg ${pts(p.avg)}`;
    else {
      const last = lastPeriodScore(p.player);
      const added = (D.transactions || []).find(x => x.teamId === teamId && lc(x.added) === lc(p.player));
      note = last ? `${esc(last.label)}: ${pts(last.score)}${NEWLOOK ? "" : " pts"} · Final` : added ? `Added ${esc(String(txDate(added.date)).split(",")[0])}` : "";
    }
    if (NEWLOOK) {
      // New look: one row per player. Phones get a one-line next match; the PC layout keeps the three-day strip.
      const ms = proMatches(p, D.period.id), m = ms.find(x => Date.parse(x.start) > Date.now() - 36e5);
      const next = m ? `Next ${ymd(etDate(m.start), { weekday: "short" })} ${etClock(m.start)}` : ms.length ? "" : "No match posted yet";
      return `<div class="th-row${live ? "" : " up"}" data-player="${esc(p.player)}" tabindex="0" role="button">${portrait(p)}
        <span class="th-who"><span class="nm ${r}">${esc(p.player)}</span>
          <span class="th-meta"><span class="tag ${r}">${esc(p.role || "Role not set")}</span>${proLogo(p)}${note ? `<span class="fx-note">${note}</span>` : ""}${p.flag ? flagTag(p.flag) : ""}</span>
          ${next ? `<span class="th-next">${next}</span>` : ""}</span>
        <span class="fx-num"><b>${live ? pscoreHtml(p) : pointValue(p.avg)}</b><small>${live ? (D.period.status === "final" ? "Final" : "Provisional") : "season avg"}</small></span>
        <span class="th-days">${dayStrip(p)}</span></div>`;
    }
    return `<div class="fx-pc${bench ? " bench" : ""}" data-player="${esc(p.player)}" tabindex="0" role="button">
      <div class="fx-pcrow">${portrait(p)}${proLogo(p)}
        <span class="fx-who"><span class="fx-name"><span class="nm ${r}">${esc(p.player)}</span><span class="tag ${r}">${esc(p.role || "Role not set")}</span></span>
          <span class="fx-note">${note}${p.flag ? " " + flagTag(p.flag) : ""}</span></span>
        <span class="fx-num"><b>${live ? pscoreHtml(p) : pointValue(p.avg)}</b><small>${live ? (D.period.status === "final" ? "Final" : "Provisional") : "season avg"}</small></span></div>
      ${dayStrip(p)}</div>`;
  }
  function homeView(viewId) {
    $("#picker").innerHTML = "";
    const me = myTeam(), t = team(viewId || me);
    const pick = `<div class="hpick">${D.teams.map(x => `<button type="button" class="chip" data-myteam="${esc(x.id)}" aria-pressed="${x.id === me}">${crest(x)}<span>${tname(x)}</span></button>`).join("")}</div>`;
    if (!t) return `<section class="owner-home"><h2>Choose your team</h2>
      <p class="fine">See your roster and matchup here. Your PIN is only needed to make changes.</p>${pick}</section>
      <section aria-labelledby="hgm"><div class="mhead"><h2 id="hgm">${esc(D.period.label)}</h2><a class="sub" href="#scores">All scores ›</a></div>
        <div class="hgames">${D.matchups.filter(x => x.periodId === D.period.id).map(x => hgame(x, null)).join("")}</div></section>`;
    const mine = t.id === me, period = D.period;
    const lu = D.lineups.find(l => l.teamId === t.id && l.periodId === period.id);
    const game = matchOf(t.id);
    const opp = game && team(game.home.teamId === t.id ? game.away.teamId : game.home.teamId);
    const est = game && game.status !== "final" ? estMatch(t.id) : null;
    const pfRank = Number.isFinite(t.pf) ? 1 + D.teams.filter(x => Number.isFinite(x.pf) && x.pf > t.pf).length : null;
    const saved = mine && D.lineupSaved?.[t.id];
    const offers = tradeCount();
    const facts = [ordinal(t.standing), pfRank ? "PF " + ordinal(pfRank) : "", t.waiver ? "Waiver #" + esc(t.waiver) : ""].filter(Boolean).join(" · ");
    const vs = !opp ? "" : `<span>${esc(periodName(period.id))} vs <a href="#${esc(t.id)}">${tname(opp)}</a>${est ? ` · <b class="fx-est">${pct0(est.win)}% win estimate</b>` : ""}</span>`;
    const q = (route, label, n) => `<a href="#${route}">${label}${n ? badge(n) : ""}</a>`;
    const others = `<nav class="fx-teams" aria-label="View another roster">${D.teams.map(x =>
      `<a href="#${x.id === me ? "home" : "roster/" + esc(x.id)}"${x.id === t.id ? ' aria-current="true"' : ""}>${crest(x)}<span>${tname(x)}</span></a>`).join("")}</nav>`;
    if (NEWLOOK) return homeNew({ t, me, mine, period, lu, game, opp, est, saved, offers, facts, others, pick });
    const group = (title, right, players, bench) => `<div class="fx-sect"><h2>${title}</h2><span>${right}</span></div>${players.map(p => rosterCard(p, bench, t.id)).join("")}`;
    return `<section class="fx-hero" aria-labelledby="owner-title">
      <div class="fx-heroid">${crest(t)}<div><h2 id="owner-title">${tname(t)}${titleBadge(t)}</h2>
        <span><b>${record(t.record)}</b> · ${facts}</span>${vs}${mine ? `<a class="look-link" href="#look">Edit logo &amp; name</a>` : ""}</div></div>
      ${mine ? `<nav class="fx-quick" aria-label="Manage your team">${q("schedule", "Schedule")}${q("trades", "Trade", offers)}${q(C.movesOn ? "moves" : "league", "Add / drop")}${q("alerts", "News")}</nav>` : ""}
    </section>
    ${mine ? homeAlerts() : ""}
    ${lu ? group("Starters", `${esc(periodName(period.id))} · ${esc(range(period.start, period.end))} ET`, lu.starters, false)
        + group("Bench", "not counted", lu.bench || [], true)
      : '<p class="empty">Roster is unavailable. Check Lineup for the latest roster.</p>'}
    ${saved ? `<p class="fine">Last lineup save ${esc(saved)} · <a href="#lineup">View saved picks</a></p>` : ""}
    ${others}
    ${mine ? `<details class="hchange"><summary>Watchlist, up next and league news</summary>${personal(t)}${watchSection(t.id)}${homeLeague(t.id)}</details>
    <details class="hchange"><summary>Change my team</summary>${pick}<button type="button" class="linkbtn" data-myteam="">Forget my team</button></details>` : ""}`;
  }

  // Team home in the new look (preview). Same feed values as homeView above, laid out as: team, this week, shortcuts,
  // starters, bench, other teams. Totals, badge, estimate and lock time are the feed's; nothing is worked out here.
  const THICON = { cal: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/>', swap: '<path d="M4 8h15l-3-3M20 16H5l3 3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', news: '<path d="M4 5h13v14H4zM17 9h3v10h-3M8 9h5M8 13h5"/>' };
  function homeNew({ t, me, mine, period, lu, game, opp, est, saved, offers, facts, others, pick }) {
    const now = Date.now(), np = D.nextPeriod;
    // The same lock target as the header countdown, which this screen hides.
    const target = [period.lockAt && { at: period.lockAt, label: period.label }, np && np.lockAt && { at: np.lockAt, label: np.label }]
      .filter(x => x && Date.parse(x.at) > now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
    const locked = period.locked && !(period.lockAt && Date.parse(period.lockAt) > now);
    const lock = target ? `<p class="th-lock">${target.label === period.label ? "Lineups lock" : esc(target.label) + " locks"} in <b data-cd="${esc(target.at)}">${cdText(target.at)}</b><span>${etFull(target.at)}</span></p>`
      : np && np.start && !np.lockAt ? `<p class="th-lock">${esc(np.label)} locks at its first match<span>${esc(md(np.start))}, time TBA</span></p>` : "";
    const side = (x, s, flip) => { const id = `<span class="th-side">${crest(x)}<b>${tname(x)}</b></span>`, n = preEvent() ? "" : `<span class="mtot">${totalPoints(game, s)}</span>`; return flip ? n + id : id + n; };
    const home = game && game.home.teamId === t.id;
    const week = !game || !opp ? "" : `<section class="th-week" aria-labelledby="thwk">
      <div class="th-wkhead"><h3 id="thwk">${esc(periodName(period.id))} · ${esc(range(period.start, period.end))}</h3>${phaseBadge(game.status)}</div>
      <a class="th-vs" href="#${esc(t.id)}">${side(t, home ? game.home : game.away)}<span class="th-v">vs</span>${side(opp, home ? game.away : game.home, true)}</a>
      ${est ? `<div class="th-est"><span class="th-estb">Estimate</span><p><span><b>${pct0(est.win)}%</b> win chance</span><span>Projected <b>${ownerPoints(est.proj)}</b></span></p></div>` : ""}
      ${locked ? `<p class="th-lock">Lineups are locked for ${esc(period.label)}.</p>` : ""}${lock}
      <div class="th-acts">${mine && !locked ? `<a class="th-cta" href="#lineup">Set my lineup</a>` : ""}<a class="th-open" href="#${esc(t.id)}">Open matchup</a></div>
      ${saved ? `<p class="th-saved">Lineup last saved ${esc(saved)}. <a href="#lineup">View saved picks</a></p>` : ""}</section>`;
    const q = (route, icon, label, n) => `<a href="#${route}"><svg viewBox="0 0 24 24" aria-hidden="true">${THICON[icon]}</svg>${label}${n ? badge(n) : ""}</a>`;
    const group = (title, right, players, bench) => `<div class="fx-sect${bench ? " bench" : ""}"><h2>${title}</h2><span>${right}</span></div><div class="th-rows${bench ? " bench" : ""}">${players.map(p => rosterCard(p, bench, t.id)).join("")}</div>`;
    return `<section class="th-hero" aria-labelledby="owner-title">${crest(t)}
      <div><h2 id="owner-title">${tname(t)}</h2><span><b>${record(t.record)}</b> · ${facts}</span><span class="titles" data-titles="${esc(t.id)}" data-long></span></div>
      ${mine ? `<a class="th-edit" href="#look" aria-label="Edit logo and name">Edit</a>` : ""}</section>
    ${week}
    ${mine ? `${homeAlerts()}<nav class="th-quick" aria-label="Manage your team">${q("schedule", "cal", "Schedule")}${q("trades", "swap", "Trade", offers)}${q(C.movesOn ? "moves" : "league", "plus", "Add / drop")}${q("alerts", "news", "News")}</nav>` : ""}
    ${lu ? group("Starters", esc(periodName(period.id)), lu.starters, false) + group("Bench", "Not counted in team total", lu.bench || [], true)
      : '<p class="empty">Roster is unavailable. Check Lineup for the latest roster.</p>'}
    <div class="fx-sect"><h2>Other teams</h2></div>${others}
    ${mine ? `<div class="th-more"><details class="hchange"><summary>Watchlist, up next and league news</summary>${personal(t)}${watchSection(t.id)}${homeLeague(t.id)}</details>
    <details class="hchange"><summary>Change my team</summary>${pick}<button type="button" class="linkbtn" data-myteam="">Forget my team</button></details></div>` : ""}`;
  }

  // ---- Players > Free agents. "+" opens the existing add form on Moves; nothing new is written from here. ----
  let faKind = "";
  function playersView() {
    $("#picker").innerHTML = "";
    const open = (D.stats || []).filter(p => !ownerOf(p.player));
    const list = open.filter(p => !faKind || (faKind === "am" ? isAm(p.player) : p.role === faKind))
      .sort((a, b) => (Number.isFinite(b.avg) ? b.avg : -1) - (Number.isFinite(a.avg) ? a.avg : -1));
    const nextOf = p => { const m = proMatches(p, D.period.id).find(x => Date.parse(x.start) > Date.now() - 36e5)
        || (D.nextPeriod && proMatches(p, D.nextPeriod.id)[0]);
      return m ? `${ymd(etDate(m.start), { weekday: "short" })} ${etClock(m.start)}` : ""; };
    const row = p => { const r = roleCls(p.role), wait = availLabel(p.player) === "On waivers";
      return `<li>${C.movesOn ? `<button type="button" class="fx-add" data-add="${esc(p.player)}" aria-label="Add ${esc(p.player)}">+</button>` : ""}
        <button type="button" class="fx-pl" data-player="${esc(p.player)}">${portrait(p)}${proLogo(p)}
          <span class="fx-who"><span class="fx-name"><span class="nm ${r}">${esc(p.player)}</span><span class="tag ${r}">${esc(p.role || "Role not set")}</span>${amTag(p.player)}</span>
            ${wait || nextOf(p) ? `<span class="fx-note">${[wait ? "On waivers" : "", nextOf(p)].filter(Boolean).join(" · ")}</span>` : ""}</span>
          <b class="fx-val">${pointValue(p.avg)}</b></button></li>`; };
    return `<div class="fx-chips" role="group" aria-label="Filter by role">${[["", "All"], ["SMG", "SMG"], ["AR/Flex", "AR/Flex"], ["am", "AM"]].map(([k, l]) =>
        `<button type="button" data-fakind="${k}" aria-pressed="${k === faKind}">${l}</button>`).join("")}</div>
      <div class="fx-sect"><h2>Free agents</h2><span>${list.length} open · season avg</span></div>
      ${phaseLine()}
      ${list.length ? `<ul class="fx-fa">${list.map(row).join("")}</ul>` : `<p class="empty">${D.stats.length ? "No players match this filter." : "No stats yet."}</p>`}`;
  }
  document.addEventListener("click", e => {
    const f = e.target.closest("[data-fakind]"); if (f) { faKind = f.dataset.fakind; route(); return; }
    const a = e.target.closest("[data-add]");
    if (a) { const n = a.dataset.add, hit = MV.view?.available?.find(x => lc(canonName(x.name)) === lc(n));
      if (hit) MV.add = hit.name; else MV.pending = n;
      location.hash = "moves"; }
  });

  const cdText = iso => { const s = Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000)), d = Math.floor(s / 86400), pad = n => String(n).padStart(2, "0");
    return `${d ? d + "d " : ""}${pad(Math.floor(s % 86400 / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };
  function newAmCountdown(x) {
    const deadline = Date.parse(x.deadline);
    if (x.phase === "claim" && Number.isFinite(deadline) && deadline > Date.now())
      return '<span data-am-deadline="' + esc(x.deadline) + '">Claims close ' + esc(etFull(x.deadline)) + ' · <b data-cd="' + esc(x.deadline) + '">' + esc(cdText(x.deadline)) + '</b></span>';
    return x.phase === "due" || x.phase === "claim" ? "Processing · claims closed" : esc(x.reason || "Locked pending waiver window");
  }
  function updateNewAmCountdowns() {
    document.querySelectorAll("[data-am-deadline]").forEach(x => {
      if (Date.parse(x.dataset.amDeadline) <= Date.now()) {
        x.textContent = "Processing · claims closed";
        x.removeAttribute("data-am-deadline");
      }
    });
  }
  // Red-dot reminders spelled out on Home: a lock within 48 hours you haven't checked, or a claim still missing its drop.
  function homeAlerts() {
    const keys = dotKeys(), at = curLockAt(); let h = "";
    if (needsDrop()) h += `<p class="hlock alert"><span class="rdot" aria-hidden="true"></span> A waiver claim still needs a drop. <a href="#moves">Pick one ›</a></p>`;
    if (dotOn("lineup", keys) && at) h += `<p class="hlock alert"><span class="rdot" aria-hidden="true"></span> Lineups lock in under 48 hours and you haven't opened your lineup yet. <a href="#lineup">Check your starters ›</a></p>`;
    return h;
  }
  // Alerts center (2026-12-14): trade offers, waiver status and lineup alerts for "my team" in one list. Built on this device
  // from the public feed plus whatever the owner opened with their PIN in this tab (offers, claims); nothing is sent anywhere,
  // no push service. Read/unread is remembered on this device only (localStorage), by a key per alert.
  const READKEY = "fgbf-alerts-read";
  const readSet = () => { try { return JSON.parse(localStorage.getItem(READKEY) || "[]"); } catch (e) { return []; } };
  const markRead = keys => { try { const a = readSet(); keys.forEach(k => { if (!a.includes(k)) a.push(k); }); localStorage.setItem(READKEY, JSON.stringify(a.slice(-300))); } catch (e) {} };
  function alertItems() {
    const me = myTeam(); if (!me || !D) return [];
    const out = [], add = (key, cat, urgent, html, href) => out.push({ key, cat, urgent, html, href });
    const tn = id => { const t = team(id); return t ? tname(t) : esc(id); };
    const list = a => a.map(n => `<b>${playerLabel(n)}</b>`).join(", ");
    // Trades
    if (TR.view && TR.team === me) (TR.view.offers || []).filter(x => x.to === me && !x.saving).forEach(x =>
      add("tro:" + x.id, "trade", true, `${tn(x.from)} offers ${list(x.give)} for your ${list(x.get)}.`, "#trades"));
    else { const n = tradeCount(); if (n) add("trin:" + n, "trade", true, `${n} trade offer${n > 1 ? "s are" : " is"} waiting for you. Open Trades to answer.`, "#trades"); }
    (D.trades || []).forEach(x => {
      const mine = x.from === me || x.to === me, other = x.from === me ? x.to : x.from;
      if (mine) {
        const said = { "Under review": `is under league review${x.ends ? " until " + etFull(x.ends) : ""} (${x.vetoes || 0} of ${VETOES} vetoes)`, Approved: "was approved. Rosters update automatically.", Vetoed: "was vetoed by the league.", Processed: "is done. The players have moved." }[x.status];
        if (said) add("my:" + x.id + ":" + x.status, "trade", x.status === "Vetoed", `Your trade ${esc(x.id)} with ${tn(other)} ${said}`, "#trades");
      } else if (x.status === "Under review" && !(x.ends && Date.parse(x.ends) <= Date.now())) {
        const voted = TR.view && TR.team === me && (TR.view.reviews || []).some(r => r.id === x.id && r.voted);
        if (!voted) add("rev:" + x.id, "trade", true, `${tn(x.from)} and ${tn(x.to)} have a trade under review (${esc(x.id)}). League review ends ${x.ends ? etFull(x.ends) : "soon"}; you can veto.`, "#trades");
      }
    });
    // Waivers and pickups
    const w = waiverPhase();
    if (needsDrop()) add("nd:" + (MV.view.claims || []).filter(c => c.status === "Pending" && !c.drop).map(c => c.id).join(","), "waiver", true, "A waiver claim still needs a drop, or it's skipped.", "#moves");
    if (w && w.kind === "claims") add("mv:" + w.until, "waiver", false, `Waiver claims are open until <b>${etFull(new Date(w.until).toISOString())}</b>. Claims run in waiver order${me && team(me).waiver ? `; you're #${esc(team(me).waiver)}` : ""}.`, "#moves");
    if (w && w.kind === "fa") add("fa:" + (w.lock || ""), "waiver", false, `Free agency is open${w.lock ? ` until the <b>${etFull(w.lock)}</b> lock` : ""}. Add unclaimed players right away.`, "#moves");
    if (MV.view && MV.team === me) (MV.view.claims || []).filter(c => c.status === "Won" || c.status === "Lost").forEach(c =>
      add("cl:" + c.id + ":" + c.status, "waiver", false, `Claim ${c.status === "Won" ? "won" : "lost"}: add <b>${playerLabel(c.add)}</b>${c.drop ? `, drop ${playerLabel(c.drop)}` : ""}.${c.note ? ` <span class="sub">${esc(c.note)}</span>` : ""}`, "#moves"));
    (D.transactions || []).filter(x => x.teamId === me).slice(0, 4).forEach(x =>
      add("tx:" + [x.date, x.type, x.added, x.dropped].join("|"), "waiver", false, `${esc(x.type || "Move")} logged ${esc(x.date)}: ${x.added ? `+ <b>${playerLabel(x.added)}</b>` : ""}${x.added && x.dropped ? ", " : ""}${x.dropped ? `− ${playerLabel(x.dropped)}` : ""}.`, "#moves"));
    // Lineup
    const keys = dotKeys(), at = curLockAt();
    if (dotOn("lineup", keys) && at) add("lu:" + at, "lineup", true, `Lineups lock <b>${etFull(at)}</b> and you haven't opened your lineup yet.`, "#lineup");
    const lu = D.lineups.find(l => l.teamId === me && l.periodId === D.period.id);
    if (lu) {
      lu.starters.filter(p => hurt(p.player)).forEach(p => add("fl:" + D.period.id + ":" + p.player + ":" + p.flag.kind, "lineup", true, `Starter <b>${playerLabel(p.player)}</b>: ${esc(p.flag.label)}.`, "#lineup"));
      (lu.bench || []).filter(p => p.flag).forEach(p => add("fb:" + D.period.id + ":" + p.player + ":" + p.flag.kind, "lineup", false, `Bench <b>${playerLabel(p.player)}</b>: ${esc(p.flag.label)}.`, "#rosters"));
      lu.starters.filter(p => p.flag && p.flag.kind === "moved").forEach(p => add("fm:" + D.period.id + ":" + p.player, "lineup", false, `Starter <b>${playerLabel(p.player)}</b>: ${esc(p.flag.label)}. Still plays.`, "#lineup"));
    }
    return out;
  }
  const unreadCount = () => { const r = readSet(); return alertItems().filter(x => !r.includes(x.key)).length; };
  function alertsView() {
    $("#picker").innerHTML = "";
    const me = myTeam();
    if (NEWLOOK) return alertsNew(me);
    if (!me) return `<section aria-labelledby="alh"><h2 id="alh">Alerts</h2><div id="push-settings"></div><p class="empty">Pick your team in <a href="#myteam">My Team</a> to see your trade offers, waiver status and lineup alerts here.</p></section>`;
    const items = alertItems(), r = readSet();
    const CATS = [["trade", "Trades"], ["waiver", "Waivers & pickups"], ["lineup", "Lineup"]];
    let h = `<section aria-labelledby="alh"><div class="mhead"><h2 id="alh">Alerts</h2><span class="sub">${tname(team(me))}</span></div>
      <div id="push-settings"></div><p class="fine top">Read/unread alerts are kept on this device. Sign in once on Lineup, Trades or Moves to see your offers and claims.</p>`;
    CATS.forEach(([c, label]) => { const xs = items.filter(x => x.cat === c).sort((a, b) => b.urgent - a.urgent);
      h += `<h3 class="pm">${label}</h3>` + (xs.length ? `<ul class="alist">${xs.map(x => `<li class="${x.urgent ? "urg" : ""}${r.includes(x.key) ? "" : " new"}"><a href="${x.href}">${r.includes(x.key) ? "" : `<span class="rdot" aria-label="new"></span>`}<span>${x.html}</span><span class="go" aria-hidden="true">›</span></a></li>`).join("")}</ul>` : `<p class="empty">Nothing right now.</p>`); });
    markRead(items.map(x => x.key));
    setTimeout(bellRender, 0);
    return h + `</section>`;
  }
  // New look (design-i5 Alerts): the same alerts in the same order, with an unread count on each group. What was unread
  // when the screen opened stays marked until you leave it, so a reload of offers or scores doesn't wipe the marks.
  let alSeen = null;
  function alertsNew(me) {
    const signed = !!owner?.ready && owner.team === me;
    const open = `<section class="al-new" aria-labelledby="alh"><h2 id="alh" class="sr">Alerts</h2>
      <div class="al-push">${signed ? ownerBar("alerts") : ""}<div id="push-settings"></div></div>`;
    if (!me) return `${open}<p class="empty al-nobody">Pick your team in <a href="#myteam">My Team</a> to see your trade offers, waiver status and lineup alerts here.</p></section>`;
    const items = alertItems(), r = alSeen || (alSeen = readSet());
    const group = (cat, label) => { const xs = items.filter(x => x.cat === cat).sort((a, b) => b.urgent - a.urgent), unread = xs.filter(x => !r.includes(x.key)).length;
      return `<div class="al-group al-${cat}"><div class="fx-sect"><h2>${label}</h2>${unread ? `<span>${unread} unread</span>` : ""}</div>` + (xs.length ? `<ul class="al-rows">${xs.map(x => { const fresh = !r.includes(x.key);
        return `<li class="${fresh ? "new" : ""}"><a href="${x.href}"><span class="al-dot"${fresh ? ` role="img" aria-label="new"` : ` aria-hidden="true"`}></span><span class="al-text">${x.html}</span><span class="go" aria-hidden="true">›</span></a></li>`; }).join("")}</ul>` : `<p class="empty">Nothing right now.</p>`) + `</div>`; };
    const h = `${open}<div class="al-main">${group("trade", "Trades")}${group("waiver", "Waivers and pickups")}</div>${group("lineup", "Lineup")}
      <p class="al-note">Read and unread marks are kept on this device.${signed ? "" : ` <a href="#signin">Sign in</a> to see your trade offers and claim results.`}</p></section>`;
    markRead(items.map(x => x.key));
    setTimeout(bellRender, 0);
    return h;
  }
  function bellRender() {
    const b = $("#bell"); if (!b || !D) return;
    const n = document.body.dataset.view === "alerts" ? 0 : unreadCount(), x = b.querySelector(".tbadge"); if (x) x.remove();
    if (n) b.insertAdjacentHTML("beforeend", badge(n));
    b.setAttribute("aria-label", n ? `Alerts, ${n} new` : "Alerts");
  }
  const ordinal = n => { n = Number(n); if (!n) return "—"; const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  function hgame(x, me) { const a = team(x.home.teamId), b = team(x.away.teamId); if (!a || !b) return "";
    const lead = id => (x.status === "final" ? x.winnerTeamId : preEvent() ? null : x.leaderTeamId) === id ? " ld" : "";
    return `<a class="hgame${a.id === me || b.id === me ? " mine" : ""}" href="#${esc(a.id)}"><span class="ht${lead(a.id)}">${crest(a)}<span>${tname(a)}</span><b>${totalPoints(x, x.home)}</b></span><span class="ht${lead(b.id)}">${crest(b)}<span>${tname(b)}</span><b>${totalPoints(x, x.away)}</b></span></a>`;
  }
  function homeLeague(me) {
    const ms = D.matchups.filter(x => x.periodId === D.period.id);
    const st = D.teams.map((x, i) => `${i === 4 ? `<span class="hcut" aria-hidden="true"><span>Playoff line · top 4</span></span>` : ""}<a class="hst${x.id === me ? " mine" : ""}${i < 4 ? " in" : ""}" href="#${esc(x.id)}"><span class="hrk">${esc(x.standing)}${x.move ? moveTag(x.move) : ""}</span>${crest(x)}<span class="hn">${tname(x)}${titleBadge(x)}</span><span class="wl">${record(x.record)}</span></a>`).join("");
    const links = [["#rosters", "Rosters"], ["#league", "Standings"], ["#recap", "Weekly recap"], ["#stats", "Player stats"], ["#compare", "Compare players"], ["#schedule", "Pro schedule"], ["#lineup", "Set lineup"], ["#trades", "Trades"]].concat(C.movesOn ? [["#moves", "Waivers & pickups"]] : []);
    return `<section aria-labelledby="hgm"><div class="mhead"><h2 id="hgm">This week</h2><span class="sub">${esc(D.period.label)}</span><a class="sub" href="#scores">All scores ›</a></div><div class="hgames">${ms.map(x => hgame(x, me)).join("")}</div>
        <p class="fine">${preEvent() ? `${esc(D.period.label)} starts ${D.period.start ? esc(md(D.period.start)) : "soon"}. Team totals show once its first pro match begins.` : `Live totals; the highlighted side is the ${ms.some(x => x.status === "final") ? "winner" : "provisional leader"}.`}</p></section>
      <section aria-labelledby="htx"><div class="mhead"><h2 id="htx">Recent moves</h2><a class="sub" href="#league">All ›</a></div>${txList(3, me)}</section>
      <section aria-labelledby="hstn"><div class="mhead"><h2 id="hstn">Standings</h2><a class="sub" href="#league">Full table ›</a></div><div class="hsts">${st}</div></section>
      <nav class="hlinks" aria-label="Go to">${links.map(([h, l]) => `<a href="${h}">${l}</a>`).join("")}${C.movesOn ? "" : waiverLink("Waivers")}</nav>`;
  }

  // Red number: open offers sent to my team (from the PIN view when it is open, else the feed's count).
  const tradeCount = () => { const me = myTeam(); return !me ? 0 : TR.view && TR.team === me ? (TR.view.offers || []).filter(x => x.to === me && !x.saving).length : (D.tradeInbox || {})[me] || 0; };
  // "New" red dots: Moves while the claim window is open, Lineup in the last 48 hours before a lock, and a claim that still needs
  // a drop. A dot clears once that tab is opened (remembered per window on this device).
  const SEENKEY = "fgbf-seen";
  const seenSet = () => { try { return JSON.parse(localStorage.getItem(SEENKEY) || "[]"); } catch (e) { return []; } };
  const markSeen = k => { if (!k) return; try { const a = seenSet(); if (!a.includes(k)) { a.push(k); localStorage.setItem(SEENKEY, JSON.stringify(a.slice(-30))); } } catch (e) {} };
  function dotKeys() {
    const out = {}, w = waiverPhase(), at = curLockAt();
    if (w && w.kind === "claims") out.moves = "mv:" + w.until;
    if (at && Date.parse(at) > Date.now() && Date.parse(at) - Date.now() < 1728e5) out.lineup = "lu:" + at;
    return out;
  }
  const needsDrop = () => !!(MV.view && (MV.view.claims || []).some(c => c.status === "Pending" && !c.drop));
  const dotOn = (name, keys) => name === "moves" ? needsDrop() || (keys.moves && !seenSet().includes(keys.moves)) : !!(keys.lineup && !seenSet().includes(keys.lineup));
  const rdot = on => on ? `<span class="rdot" aria-label="new"></span>` : "";
  const badge = n => n ? `<span class="tbadge">${n > 9 ? "9+" : n}</span>` : "";
  // Four bottom tabs (redesign 2026-12-24): Matchup, Team, Players, League. Every old link (#trades, #stats, ...) still works.
  const GROUPS = { look: "manage", home: "manage", myteam: "manage", alerts: "manage", lineup: "manage", trades: "manage", moves: "manage", team: "team",
    players: "players", stats: "players", player: "players", event: "players", compare: "players", schedule: "players",
    league: "league", chat: "league", power: "league", odds: "league", allplay: "league", recap: "league", history: "league", draft: "league", hof: "league", scoring: "league", activity: "league", rosters: "league" };
  const SUBS = { manage: [["home", "Roster"], ["lineup", "Lineup"], ["moves", "Moves"], ["trades", "Trades"]],
    league: [["league", "Standings"], ["odds", "Playoffs"], ["activity", "Activity"], ["history", "History"], ["chat", "Chat"]],
    players: [["stats", "Search"], ["players", "Free agents"], ["stats", "Leaders"], ["schedule", "Schedule"], ["trades", "Trade"]] };
  const FIRST = { manage: "home", players: "players", league: "league" };
  // Older pages stay reachable as a second row under the screen they belong to.
  const PARENT = { look: "home", power: "league", allplay: "league", scoring: "league", rosters: "league", recap: "history", hof: "history", draft: "history", event: "stats", compare: "stats", player: "stats" };
  const MORE = { stats: [["stats", "Player stats"], ["event", "Event"], ["compare", "Compare"]],
    league: [["league", "Standings"], ["power", "Power rankings"], ["rosters", "All rosters"]],
    history: [["history", "History"], ["recap", "Recap"], ["hof", "Hall of Fame"]] };
  const TITLES = { manage: "Team", team: "Matchup", players: "Players", league: "League" };
  // New look preview (?look=new, css/look.css): a fifth tab, Stats, holds Player stats, Event and Compare, which sit under
  // Players today. Same pages and addresses; only where the links live changes.
  const NEWLOOK = document.documentElement.classList.contains("look-new");
  if (NEWLOOK) {
    Object.assign(GROUPS, { stats: "stats", player: "stats", event: "stats", compare: "stats" });
    Object.assign(TITLES, { stats: "Stats" }); Object.assign(FIRST, { stats: "stats" });
    SUBS.players = [["players", "Free agents"], ["schedule", "Schedule"], ["trades", "Trade"]];
    const icon = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const ICONS = { team: "M4 6l6 12M20 6l-6 12M8 6h8", manage: "M12 3l8 3v6c0 4.500-3.200 7.600-8 9-4.800-1.400-8-4.500-8-9V6z", players: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20a7.500 7.500 0 0 1 15 0",
      stats: "M5 20V11M12 20V4M19 20v-6", league: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8" };
    $('.bnav [data-grp="league"]')?.insertAdjacentHTML("beforebegin", '<a href="#stats" data-grp="stats">Stats</a>');
    document.querySelectorAll(".bnav a").forEach(a => a.insertAdjacentHTML("afterbegin", icon(ICONS[a.dataset.grp])));
    const statsLink = $('#dnav [data-r="stats"]'), leagueHead = [...document.querySelectorAll("#dnav .d-links p")].find(x => x.textContent === "League");
    if (statsLink && leagueHead) { leagueHead.insertAdjacentHTML("beforebegin", '<p>Stats</p><a href="#event" data-r="event">Event</a>'); leagueHead.previousElementSibling.before(statsLink); }
  }
  let wantSearch = false;
  document.addEventListener("click", e => { const a = e.target.closest("[data-psearch]"); if (!a) return;
    wantSearch = true; if (location.hash === "#stats") route(); });
  function navRender(tab) {
    const grp = GROUPS[tab], cur = PARENT[tab] || tab;
    const keys = dotKeys(); if (tab === "moves") markSeen(keys.moves); if (tab === "lineup") markSeen(keys.lineup);
    const dots = { moves: dotOn("moves", keys), lineup: dotOn("lineup", keys) };
    document.querySelectorAll(".bnav a").forEach(a => {
      const g = a.dataset.grp, on = g === grp;
      a.setAttribute("aria-current", on ? "page" : "false");
      a.href = "#" + (FIRST[g] || "matchup");
      const n = g === "manage" ? tradeCount() : 0, b = a.querySelector(".tbadge, .rdot");
      if (b) b.remove();
      if (n) { a.insertAdjacentHTML("beforeend", badge(n)); a.setAttribute("aria-label", `Team, ${n} trade offer${n > 1 ? "s" : ""} waiting`); }
      else if (g === "manage" && (dots.moves || dots.lineup)) { a.insertAdjacentHTML("beforeend", rdot(true)); a.setAttribute("aria-label", "Team, something new"); }
      else a.removeAttribute("aria-label");
    });
    const title = $("#ptitle"); if (title) title.textContent = NEWLOOK && tab === "alerts" ? "Alerts" : NEWLOOK && tab === "signin" ? (owner?.ready ? "Account" : "Sign in") : TITLES[grp] || "";
    sideMenu(tab);
    // The hash #league also names the brand link, so the browser focuses it; let go of it.
    if (document.activeElement?.id === "league" && location.hash === "#league") document.activeElement.blur();
    let h = "";
    if (grp === "players" && !NEWLOOK) {   // the new look shows Players as plain screen tabs, below
      // "Search" and "Leaders" are the same list; Search also puts the cursor in the box.
      h = `<nav class="fx-tools" aria-label="Player tools">${SUBS.players.map(([id, label]) =>
        `<a href="#${id}"${label === "Search" ? " data-psearch" : ""}${label !== "Search" && id === cur ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav>`;
    } else if (SUBS[grp]) {
      h = `<nav class="subtabs" aria-label="${TITLES[grp]} sections">${SUBS[grp].map(([id, label]) => `<a href="#${id}"${id === cur ? ' aria-current="page"' : ""}>${label}${id === "trades" ? badge(tradeCount()) : id === "moves" ? rdot(dots.moves) : id === "lineup" ? rdot(dots.lineup) : id === "chat" ? rdot(chat?.unread()) : ""}</a>`).join("")}</nav>`;
    }
    const more = MORE[cur];
    if (more) h += `<nav class="fx-more" aria-label="More pages">${more.map(([id, label]) => `<a href="#${id}"${id === tab ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav>`;
    $("#subtabs").innerHTML = h;
  }
  // Desktop left menu (index.html #dnav): mark the current page and repeat the phone tabs' badges.
  function sideMenu(tab) {
    const links = [...document.querySelectorAll("#dnav [data-r]")];
    if (!links.length) return;
    const has = r => links.some(a => a.dataset.r === r);
    const cur = tab === "team" ? (location.hash.startsWith("#scores") ? "scores" : "matchup") : has(tab) ? tab : has(PARENT[tab]) ? PARENT[tab] : PARENT[PARENT[tab]];
    const keys = dotKeys();
    links.forEach(a => {
      const r = a.dataset.r;
      a.setAttribute("aria-current", r === cur ? "page" : "false");
      a.querySelector(".tbadge, .rdot")?.remove();
      const mark = r === "trades" ? (tradeCount() ? badge(tradeCount()) : "") : r === "moves" || r === "lineup" ? (dotOn(r, keys) ? rdot(true) : "") : r === "chat" ? (chat?.unread() ? rdot(true) : "") : "";
      if (mark) a.insertAdjacentHTML("beforeend", mark);
    });
  }
  // League chat (js/chat.js). Signing in, sessions and posting are the same as for Lineups, Trades and Moves.
  const chat = window.FGBFChat && C.lineupUrl ? window.FGBFChat({
    esc, newLook: NEWLOOK, owner: () => owner, teams: () => D?.teams || [],
    post: body => ownerPost(body, true),
    name: id => team(id) ? tname(team(id)) : esc(id),
    plainName: id => { const t = team(id); return t ? t.name || t.ownerName || t.owner : id; },
    crest: id => team(id) ? crest(team(id)) : "",
    signIn: () => ownerBar("chat"),
    alertsOn: id => !!window.FGBFPush?.enrolledFor(id),
    changed: () => { chatRender(); if (GROUPS[document.body.dataset.view] === "league") navRender(document.body.dataset.view); }
  }) : null;
  function chatRender() {
    const a = $("#chatlink"); if (!a) return;
    a.hidden = !chat;
    const n = chat ? chat.unread() : 0, dot = a.querySelector(".rdot");
    if (dot) dot.remove();
    if (n) a.insertAdjacentHTML("beforeend", '<span class="rdot"></span>');
    a.setAttribute("aria-label", n ? `Chat, ${n} unread` : "Chat");
  }
  function chatView(room) {
    $("#picker").innerHTML = "";
    return chat ? chat.render(room) : `<p class="fine">Chat is unavailable.</p>`;
  }
  // Labels are escaped team names or fixed navigation strings.
  function routeMenu(label, items, selected) {
    return `<label class="route-menu">${label}<select data-route aria-label="${label}">${items.map(([id, name]) =>
      `<option value="${esc(id)}"${id === selected ? " selected" : ""}>${name}</option>`).join("")}</select></label>`;
  }
  document.addEventListener("change", e => {
    if (e.target.matches("select[data-route]")) location.hash = e.target.value;
  });
  function reviewBanner(tab) {
    const me = TR.view ? TR.team : myTeam(), name = id => team(id) ? tname(team(id)) : esc(id);
    return (D.trades || []).filter(x => x.status === "Under review" && (!x.ends || Date.parse(x.ends) > Date.now())).map(x => {
      const mine = me && [x.from, x.to].includes(me);
      const voted = TR.view && TR.team === me && (TR.view.reviews || []).some(r => r.id === x.id && r.voted);
      const action = mine ? "Your trade" : voted ? "Veto recorded" : tab === "trades" ? (TR.view ? "Vote below" : "Vote with your PIN below") : "Review & vote →";
      const tag = tab === "trades" ? "div" : 'a href="#trades"';
      return `<${tag} class="league-review" data-review-id="${esc(x.id)}"><span><strong>TRADE UNDER REVIEW · ${esc(x.id)}</strong>
        <b>${name(x.from)} sends ${playerList(x.give)} · ${name(x.to)} sends ${playerList(x.get)}</b>
        ${x.ends ? "Ends " + etFull(x.ends) + " · " : ""}${voteCount(x)}</span>
        <em>${action}</em></${tab === "trades" ? "div" : "a"}>`;
    }).join("");
  }

  // Team logo and name each owner picked (feed/Teams.gs). Display only. A copy is kept so they show at once next time.
  const LOOKS_KEY = "fgbf-looks" + ENV;
  const GALLERY = ["bolt", "crown", "skull", "star", "flame", "shield", "target", "diamond", "peak", "wing", "ghost", "blades"];
  let LOOKS = { rev: 0, looks: {} }, looksBusy = false;
  try { const v = JSON.parse(localStorage.getItem(LOOKS_KEY) || "null"); if (v && v.looks) LOOKS = v; } catch {}
  const lookSrc = logo => /^g:/.test(logo || "") ? (GALLERY.includes(logo.slice(2)) ? `logos/gallery/${logo.slice(2)}.svg` : "") : /^data:image\/(jpeg|png);base64,/.test(logo || "") ? logo : "";
  function withLook(t) {
    const base = t.base || { name: t.name, logo: t.logo }, l = LOOKS.looks[t.id] || {};
    return { ...t, base, name: l.name || base.name, logo: lookSrc(l.logo) || base.logo };
  }
  function setLooks(v) {
    LOOKS = { rev: v.rev, looks: v.looks || {} };
    try { localStorage.setItem(LOOKS_KEY, JSON.stringify(LOOKS)); } catch {}
    if (D) D.teams = D.teams.map(withLook);
  }
  async function fetchLooks() {
    if (looksBusy || !C.feedUrl) return;
    looksBusy = true;
    try {
      const r = await (await fetch(C.feedUrl + "?looks=1", { cache: "no-store" })).json();
      if (r.ok && r.looks && r.rev !== LOOKS.rev) { setLooks(r); if (started) route(); }
    } catch {} finally { looksBusy = false; }
  }
  // Picker state outlives redraws: the feed refresh redraws the page every minute.
  const LK = { team: "", name: null, logo: undefined, busy: false, msg: "", err: false };
  function lookView() {
    $("#picker").innerHTML = "";
    const head = `<h2>Team logo &amp; name</h2>`;
    if (!owner?.ready) return `<section class="owner-account look">${head}${ownerBar("look")}</section>`;
    if (LK.team !== owner.team) Object.assign(LK, { team: owner.team, name: null, logo: undefined, msg: "", err: false });
    const t = team(owner.team), saved = LOOKS.looks[owner.team] || {}, off = LK.busy ? " disabled" : "";
    const name = LK.name ?? saved.name ?? "", logo = LK.logo ?? saved.logo ?? "";
    const shown = { ...t, name: name.trim() || t.base.name, logo: lookSrc(logo) || t.base.logo };
    const others = owner.team === "ar" ? D.teams.filter(x => x.id !== "ar" && LOOKS.looks[x.id]) : [];
    // New look (preview): same fields, data attributes and requests as below; only the layout differs.
    if (NEWLOOK) return `<section class="owner-account look lk-new"><h2 class="sr">Team logo &amp; name</h2>${ownerBar("look")}
      <form id="look-form" class="lk-card" autocomplete="off">
        <div class="lk-hero"><div class="look-preview">${crest(shown)}<strong>${tname(shown)}</strong></div><p>How the league sees your team</p></div>
        <label class="lk-field">Team name<input data-look-name maxlength="20" value="${esc(name)}" placeholder="${esc(t.base.name || t.base.ownerName || t.ownerName || t.owner)}"${off}></label>
        <p class="lk-note">Leave it blank to use the default. Everyone in the league sees the name and picture. Scripts, the workbook and Discord keep using owner names.</p>
        <span class="lk-cap" aria-hidden="true">Picture</span>
        <div class="look-grid" role="group" aria-label="Picture">${GALLERY.map(g =>
          `<button type="button" data-look-logo="g:${g}" aria-pressed="${logo === "g:" + g}" aria-label="${g} logo"${off}><img src="logos/gallery/${g}.svg" alt=""></button>`).join("")}</div>
        <div class="lk-acts"><label class="lk-upload">Upload your own picture<input type="file" accept="image/*" data-look-file${off}></label>
          <button type="button" class="lk-default" data-look-logo=""${off}>Use the default picture</button></div>
        <button type="submit"${off}>${LK.busy ? "Saving…" : "Save"}</button>
        ${LK.msg ? `<p class="lumsg ${LK.err ? "err" : "ok"}" role="status">${esc(LK.msg)}</p>` : ""}
      </form>
      ${others.length ? `<h3 class="lk-cap">Commissioner: reset a team</h3><ul class="look-reset">${others.map(x => `<li>${crest(x)}<span>${tname(x)}</span><button type="button" data-look-reset="${esc(x.id)}"${off}>Reset</button></li>`).join("")}</ul>` : ""}
    </section>`;
    return `<section class="owner-account look">${head}${ownerBar("look")}
      <div class="look-preview">${crest(shown)}<strong>${tname(shown)}</strong></div>
      <form id="look-form" class="luform" autocomplete="off">
        <label>Team name<input data-look-name maxlength="20" value="${esc(name)}" placeholder="${esc(t.base.name || t.base.ownerName || t.ownerName || t.owner)}"${off}></label>
        <p class="fine">Leave it blank to use the default. Everyone in the league sees the name and picture.</p>
        <div class="look-grid" role="group" aria-label="Logo gallery">${GALLERY.map(g =>
          `<button type="button" data-look-logo="g:${g}" aria-pressed="${logo === "g:" + g}" aria-label="${g} logo"${off}><img src="logos/gallery/${g}.svg" alt=""></button>`).join("")}</div>
        <label class="look-file">Or upload your own picture<input type="file" accept="image/*" data-look-file${off}></label>
        <button type="button" class="linkbtn" data-look-logo=""${off}>Use the default picture</button>
        <button type="submit"${off}>${LK.busy ? "Saving…" : "Save"}</button>
        ${LK.msg ? `<p class="lumsg ${LK.err ? "err" : "ok"}" role="status">${esc(LK.msg)}</p>` : ""}
      </form>
      ${others.length ? `<h3 class="pm">Commissioner: reset a team</h3><ul class="look-reset">${others.map(x => `<li>${crest(x)}<span>${tname(x)}</span><button type="button" data-look-reset="${esc(x.id)}"${off}>Reset</button></li>`).join("")}</ul>` : ""}
    </section>`;
  }
  const lookRedraw = () => { if (location.hash === "#look") route(); };
  async function lookCall(body) {
    const session = owner;
    if (!session?.ready || LK.busy) return;
    LK.busy = true; LK.msg = ""; LK.err = false; lookRedraw();
    try {
      const res = await fetch(C.lineupUrl, { method: "POST", body: JSON.stringify({ ...body, team: session.team, session: session.token }), headers: { "Content-Type": "text/plain;charset=utf-8" } });
      const r = await res.json();
      if (owner !== session) return;
      if (!r.ok || !r.view) {
        if (/Session expired/i.test(r.error || "")) return clearOwner(r.error);
        throw Error(r.error || "Could not save.");
      }
      setLooks(r.view);
      if (body.action === "team_save" || body.target === session.team) { LK.name = null; LK.logo = undefined; }
      LK.msg = r.msg;
    } catch (err) {
      if (owner !== session) return;
      LK.err = true; LK.msg = err instanceof TypeError || err instanceof SyntaxError ? "No confirmation received. Reload and check." : err.message;
    } finally { LK.busy = false; lookRedraw(); }
  }
  // Center-crop to a square and shrink until it fits in one script property.
  async function shrinkPicture(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      for (const [px, q] of [[160, .82], [128, .8], [128, .65], [96, .65], [96, .45]]) {
        const c = document.createElement("canvas"); c.width = c.height = px;
        const g = c.getContext("2d"); g.fillStyle = "#17171f"; g.fillRect(0, 0, px, px); g.imageSmoothingQuality = "high";
        g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px);
        const out = c.toDataURL("image/jpeg", q);
        if (out.length <= 8500) return out;
      }
      throw Error("too large");
    } finally { URL.revokeObjectURL(url); }
  }
  document.addEventListener("input", e => { if (e.target.matches("[data-look-name]")) { LK.name = e.target.value;
    const t = team(owner?.team), el = document.querySelector(".look-preview strong"); if (t && el) el.textContent = LK.name.trim() || t.base.name || t.ownerName || t.owner; } });
  document.addEventListener("click", e => {
    const pick = e.target.closest("[data-look-logo]"), reset = e.target.closest("[data-look-reset]");
    if (pick) { LK.logo = pick.dataset.lookLogo; LK.msg = ""; route(); }
    if (reset) lookCall({ action: "team_reset", target: reset.dataset.lookReset });
  });
  document.addEventListener("change", async e => {
    if (!e.target.matches("[data-look-file]") || !e.target.files[0]) return;
    try { LK.logo = await shrinkPicture(e.target.files[0]); LK.msg = "Picture ready. Tap Save."; LK.err = false; }
    catch { LK.msg = "That picture could not be read. Try a JPG or PNG."; LK.err = true; }
    lookRedraw();
  });
  document.addEventListener("submit", e => {
    if (e.target.id !== "look-form") return;
    e.preventDefault();
    const saved = LOOKS.looks[owner?.team] || {};
    lookCall({ action: "team_save", name: LK.name ?? saved.name ?? "", ...(LK.logo === undefined ? {} : { logo: LK.logo }) });
  });

  let routed = "";
  function route() {
    const hash = location.hash.slice(1);
    // Matchup is the launch page; #myteam (older links) shows Home.
    const k = !hash ? "matchup" : hash === "myteam" ? "home" : hash;
    const tab = k === "event" || k.startsWith("event/") || k.startsWith("event-player/") ? "event" : k === "compare" || k.startsWith("compare/") ? "compare" : k.startsWith("player/") ? "player" : k.startsWith("roster/") ? "home" : k === "chat" || k.startsWith("chat/") ? "chat" : ["players", "activity", "home", "signin", "alerts", "league", "power", "odds", "allplay", "recap", "history", "draft", "hof", "scoring", "schedule", "rosters", "stats", "lineup", "trades", "moves", "look"].includes(k) ? k : "team";
    if (TR.view) reconcileVotes(TR.view.reviews);
    applyVoteTotals(D.trades);
    checkVoteTotals();
    document.body.dataset.view = tab;
    if (tab !== "team" && tab !== "signin") LU.swap = false;   // leaving the matchup ends swap mode
    navRender(tab);
    const accountLink = $("#owner-account-link"); if (accountLink) {
      const mine = NEWLOOK && owner?.ready && team(owner.team);
      if (mine) { accountLink.innerHTML = crest(mine) + `<span>${tname(mine)}</span>`; accountLink.setAttribute("aria-label", "Account: " + (mine.name || mine.ownerName || mine.owner)); }
      else { accountLink.textContent = owner?.ready ? "Account" : "Sign in"; accountLink.removeAttribute("aria-label"); }
    }
    sideView();
    bellRender();
    chatRender();
    // A feed refresh must not rebuild the chat screen under someone who is typing.
    if (tab === "chat" && chat && owner?.ready && $("#chat") && chat.roomOnScreen() === (k.slice(5) || "league")) { $("#picker").innerHTML = ""; chat.update(); return; }
    if (tab !== "alerts") alSeen = null;
    $("#view").innerHTML = tab === "event" ? (k.startsWith("event-player/") ? eventPlayerView(k) : eventView(k)) : tab === "signin" ? accountView() : tab === "home" ? homeView(k.startsWith("roster/") ? k.slice(7) : "") : tab === "players" ? playersView() : tab === "activity" ? activityView() : tab === "alerts" ? alertsView() : tab === "league" ? leagueView() : tab === "power" || tab === "allplay" ? powerPage() : tab === "odds" ? oddsPage() + bracket() : tab === "recap" ? recapView() : tab === "history" ? historyView() : tab === "draft" ? draftView() : tab === "hof" ? hofView() : tab === "scoring" ? scoringView() : tab === "rosters" ? rostersView() : tab === "stats" ? statsView() : tab === "compare" ? compareView(k) : tab === "player" ? playerPage(k) : tab === "schedule" ? scheduleView() : tab === "lineup" ? lineupView() : tab === "trades" ? tradesView() : tab === "moves" ? movesView() : tab === "look" ? lookView() : tab === "chat" ? chatView(k.slice(5)) : teamView(k);
    if (tab === "chat" && chat) chat.open();
    const chip = document.querySelector("#view .mp-dots a[aria-current]");
    if (chip) chip.parentElement.scrollLeft = chip.offsetLeft - (chip.parentElement.clientWidth - chip.offsetWidth) / 2;
    const pushSettings = document.querySelector("#push-settings");
    if (pushSettings && window.FGBFPush) window.FGBFPush.mount(pushSettings, () => owner, C.lineupUrl);
    const pinInput = document.querySelector("#owner-login input[name=pin]");
    if (pinInput && pendingPin) pinInput.value = pendingPin;
    if ((tab === "lineup" && LU.busy) || (tab === "trades" && TR.busy) || (tab === "moves" && MV.busy)) {
      document.querySelectorAll("#view form input, #view form select, #view form button").forEach(el => { el.disabled = true; });
    }
    if (tab === "player" && routed !== k) window.scrollTo(0, 0);
    routed = k;
    if (tab === "stats" && statQuery) filterStats();
    if (tab === "stats" && wantSearch) { wantSearch = false; document.querySelector("#view [data-stat-search]")?.focus(); }
    if (tab === "schedule") $("#view").insertAdjacentHTML("afterbegin", cdlRail());
    if (tab !== "signin" && tab !== "chat") $("#view").insertAdjacentHTML("afterbegin", reviewBanner(tab));
    if (notificationPrompt && owner?.ready && tab !== "alerts" && tab !== "chat") $("#view").insertAdjacentHTML("afterbegin", `<div class="owner-notice"><span>Turn on important league alerts for this device.</span><button type="button" data-alert-prompt-open>Set up alerts</button><button type="button" data-alert-prompt-dismiss>Not now</button></div>`);
    if (!HIST) loadHistory(); else fillTitles();
    pumpSeasonArchives();
  }

  // Desktop sidebar (shown at 1100px and wider, hidden on phones): standings, waiver order, latest moves. Same finished values as the main column.
  function sideView() {
    const el = $("#side"); if (!el || !D) return;
    const me = myTeam();
    const st = D.teams.map((x, i) => `${i === 4 ? `<span class="hcut" aria-hidden="true"><span>Playoff line · top 4</span></span>` : ""}<a class="hst${x.id === me ? " mine" : ""}${i < 4 ? " in" : ""}" href="#${esc(x.id)}"><span class="hrk">${esc(x.standing)}${x.move ? moveTag(x.move) : ""}</span>${crest(x)}<span class="hn">${tname(x)}${titleBadge(x)}</span><span class="wl">${record(x.record)}</span></a>`).join("");
    const wo = D.teams.filter(x => x.waiver).sort((a, b) => Number(a.waiver) - Number(b.waiver));
    const tab = document.body.dataset.view;
    const stand = `<section aria-labelledby="sdst"><div class="mhead"><h2 id="sdst">Standings</h2><a class="sub" href="#league">Full table ›</a></div><div class="sdlist">${st}</div></section>`;
    const order = (wo.length ? `<section aria-labelledby="sdwo"><div class="mhead"><h2 id="sdwo">Waiver order</h2><a class="sub" href="#moves">Moves ›</a></div><ol class="sdwo">${wo.map(x => `<li>${crest(x)}<span>${tname(x)}</span></li>`).join("")}</ol></section>` : "");
    const moves = `<section aria-labelledby="sdtx"><div class="mhead"><h2 id="sdtx">Recent moves</h2><a class="sub" href="#league">All ›</a></div>${txList(5, me)}</section>`;
    el.innerHTML = (tab === "league" ? order : stand) + (tab === "team" || tab === "league" || (NEWLOOK && tab === "player") ? "" : order) + (tab === "activity" ? "" : moves);
  }

  // Header button follows the league calendar (2026-12-14 review). Waiver claims open → Submit Waiver Claims; free agency →
  // Browse Free Agents, then Set My Lineup in the last 48 hours before the lock; matches underway → View Live Matchup; the
  // week's matches done (awaiting audit or Final, before claims open) → View Weekly Results. Discord stays put, and a small
  // "Waivers" link keeps the waiver action one tap away on every page whenever the big button points somewhere else.
  function ctaNow() {
    const w = waiverPhase(); if (!w) return null;
    const me = myTeam() || (D.teams[0] && D.teams[0].id), at = curLockAt(), left = at ? Date.parse(at) - Date.now() : Infinity;
    if (w.kind === "claims") return ["Submit Waiver Claims", "#moves"];
    if (w.kind === "fa") return left > 0 && left < 1728e5 ? ["Set My Lineup", "#lineup"] : ["Browse Free Agents", "#moves"];
    // Locked: matches still to finish → live matchup; all played (awaiting audit) or Final → results. With no Breaking Point
    // times for the period, the period's last date decides.
    const ph = periodPhase(), hasBp = (D.bp || []).some(m => m.periodId === D.period.id);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: C.timeZone }).format(new Date());
    const live = ph === "live" || ph === "up" || (ph === "prov" && !hasBp && !!D.period.end && today <= D.period.end);
    return live ? ["View Live Matchup", "#" + me] : ["View Weekly Results", "#recap"];
  }
  let ctaLast = "";
  function cta() {
    const a = $("#cta"), wl = $("#wvlink"); if (!a || !D) return;
    const c = ctaNow() || ["Waiver Claims & Pickups", "#moves"], k = c.join("|");
    if (k === ctaLast) return; ctaLast = k;
    a.textContent = c[0]; a.href = c[1];
    a.dataset.kind = c[1] === "#moves" ? "moves" : c[1] === "#lineup" ? "lineup" : c[1] === "#recap" ? "results" : "live";
    const urgent = c[1] === "#lineup" || c[0] === "View Live Matchup" || (c[1] === "#moves" && c[0] !== "Browse Free Agents");
    a.hidden = !urgent;
    if (wl) wl.hidden = false;
  }
  // Roster lock countdown: counts to the first match of the next weekend that hasn't started.
  // Lock times come from the feed (period/nextPeriod lockAt, Breaking Point times in ET); nothing is guessed.
  let lockTimer;
  function lockbar() {
    const el = $("#lock"); if (!el || !D) return;
    const now = Date.now(), p = D.period, np = D.nextPeriod;
    const targets = [p && p.lockAt && { at: p.lockAt, label: p.label }, np && np.lockAt && { at: np.lockAt, label: np.label }]
      .filter(t => t && Date.parse(t.at) > now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const lockedNow = p && p.locked && !(p.lockAt && Date.parse(p.lockAt) > now);
    let h = lockedNow ? `<span class="lk on">🔒 Locked</span>` : "";
    if (targets[0]) {
      const ms = Date.parse(targets[0].at) - now, s = Math.floor(ms / 1000);
      const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60;
      const pad = n => String(n).padStart(2, "0");
      h += `<span class="lk"><span class="lbl">${esc(targets[0].label)} locks in</span> <b class="cd">${d ? d + "d " : ""}${pad(hh)}:${pad(mm)}:${pad(ss)}</b> <span class="when">${etFull(targets[0].at)}</span></span>`;
    } else if (np && np.start && !np.lockAt) {
      h += `<span class="lk"><span class="lbl">${esc(np.label)} locks at its first match</span> <span class="when">${esc(md(np.start))}, time TBA</span></span>`;
    }
    el.innerHTML = h; el.hidden = !h;
    cta();
    updateNewAmCountdowns();
    document.querySelectorAll("[data-cd]").forEach(x => { x.textContent = cdText(x.dataset.cd); });
  }
  function paint(d) {
    const names = C.teamNames || {};
    // One name per player, and fill a missing pro team/role from the season stats row for that player.
    const al = C.playerAliases || {}, canon = n => al[String(n || "").toLowerCase()] || n;
    const byName = new Map((d.stats || []).map(p => [canon(p.player).toLowerCase(), p]));
    // Pro roster news (js/flags.js): a label only; the player stays exactly where the sheet's lineup has them.
    const flagOf = (name, raw, pro) => !window.FGBF_FLAG ? null : FGBF_FLAG(name, pro, d.transfers, d.playerStatus, C.bpTags) || (raw !== name ? FGBF_FLAG(raw, pro, d.transfers, d.playerStatus, C.bpTags) : null);
    // Didn't qualify (commissioner rule 2026-12-11): once this period's opening matches on Breaking Point all have teams,
    // a player whose pro team plays no match in the period gets a label. Nothing is moved; auto-sub covers no-shows.
    const pm = (d.bp || []).filter(m => m.periodId === d.period.id);
    const firstDay = pm.map(m => String(m.start || "").slice(0, 10)).sort()[0];
    // Breaking Point lists only part of a bracket before an event starts (Minor 1 false alarm, 2026-12-13), so wait until
    // the period's first match has started before saying a team didn't qualify.
    const started = pm.some(m => Date.parse(m.start) <= Date.now());
    const posted = started && pm.filter(m => String(m.start || "").slice(0, 10) === firstDay).every(m => m.t1 && m.t2);
    const inPeriod = new Set(pm.flatMap(m => [m.t1, m.t2]).filter(Boolean).map(t => t.toLowerCase()));
    const pname = (C.periodNames || {})[d.period.id] || (d.periodNames || {})[d.period.id] || d.period.label || d.period.id;
    const dnqOf = pro => posted && pro && !inPeriod.has(String(pro).toLowerCase())
      ? { kind: "dnq", label: (pro + " didn't qualify for " + pname), date: "", source: "Breaking Point schedule" } : null;
    // Knocked out (2026-12-14): the pro team lost a Breaking Point series with no next match, so it plays no more this event.
    // Points already scored still count; this only says no more are coming. Not shown once the period is Final.
    const outOf = (p, pro) => p.proOut && d.period.status !== "final" && !(p.seriesLeft > 0)
      ? { kind: "elim", label: (pro + " is out of " + pname + ", no series left"), date: "", source: "Breaking Point results" } : null;
    const fix = p => { const player = canon(p.player), st = byName.get(player.toLowerCase()) || {}, proTeam = p.proTeam || st.proTeam || null;
      return { ...p, player, proTeam, proTeamLogo: p.proTeamLogo || st.proTeamLogo || null, role: p.role || st.role || null, flag: flagOf(player, p.player, proTeam) || dnqOf(proTeam) || outOf(p, proTeam) }; };
    const bd = {}; Object.entries(d.breakdown || {}).forEach(([k, v]) => { bd[canon(k).toLowerCase()] = v; });
    if (d.teamRev && d.teamRev !== LOOKS.rev) fetchLooks();
    D = { ...d, breakdown: bd, teams: d.teams.map(t => withLook({ ...t, ...(names[t.id] || {}) })),
      stats: (d.stats || []).map(p => ({ ...p, player: canon(p.player) })),
      lineups: d.lineups.map(l => ({ ...l, starters: l.starters.map(fix), bench: (l.bench || []).map(fix) })) };
    const dc = $("#discord"); if (dc) { dc.hidden = !C.discordUrl; if (C.discordUrl) dc.href = C.discordUrl; }
    lockbar(); if (!lockTimer) lockTimer = setInterval(lockbar, 1000);
    $("#updated").textContent = "Updated " + etTime(d.updatedAt); $("#updated").classList.remove("loading");
    $("#period").innerHTML = `<span><b>${esc((C.periodNames || {})[d.period.id] || (d.periodNames || {})[d.period.id] || d.period.label || d.period.id)}</b> · <span class="nw">${esc(range(d.period.start, d.period.end))}</span></span>`;
    $("#pstatus").innerHTML = phaseBadge(d.period.status);
    $("#note").textContent = d.source || "";
  }

  // Fast start: draw the last live copy this browser saw (or the bundled snapshot) right away,
  // then swap in the live feed when it answers. The feed can take a while; the page never waits on it.
  const KEY = "fgbf-last-live" + ENV;
  let note;
  function setNote(html, cls) {
    if (!html) { if (note) note.remove(); note = null; return; }
    if (!note) { note = document.createElement("p"); note.setAttribute("role", "note"); $(".periodbar").after(note); }
    note.className = "snapshot" + (cls ? " " + cls : "");
    note.innerHTML = html;
    if (note.classList.contains("snapshot")) document.querySelectorAll(".cdlrail .onair").forEach(el=>{el.textContent="Last reported"; el.classList.remove("onair");});
  }
  // Seasonal look on/off (kept on this device). Off also stops the snow. The switch only shows while a seasonal look is running.
  (function () {
    const on = () => { try { return localStorage.getItem("fgbf-season") !== "off"; } catch (_) { return true; } };
    const running = () => { const c = C.christmas; return !!(c && c.on && (!c.until || Date.now() < Date.parse(c.until))); };
    const paint = () => { document.body.classList.toggle("xmas", on() && running());
      const b = $("#seasonbtn"); if (!b) return;
      b.hidden = !running(); b.setAttribute("aria-pressed", String(on())); b.textContent = on() ? "Seasonal theme: on" : "Seasonal theme: off"; };
    paint();
    document.addEventListener("click", e => { if (!e.target.closest("#seasonbtn")) return;
      try { localStorage.setItem("fgbf-season", on() ? "off" : "on"); } catch (x) {}
      paint(); });
    window.addEventListener("load", paint);
  })();
  let started = false;
  function show(d) {
    // Expire private in-memory forms when a new public feed confirms a roster change.
    if (D && d.live) {
      const rosterKey=(data,id)=>{
        const l=data.lineups.find(x=>x.teamId===id && x.periodId===data.period.id);
        return l && [...l.starters,...(l.bench||[])].map(x=>canonName(x.player).toLowerCase()).sort().join("|");
      };
      const changed=id=>id && rosterKey(D,id)!==rosterKey(d,id);
      if (owner?.ready && d.teams.some(t=>changed(t.id))) owner.revision++;
      if (TR.view && !TR.busy && d.teams.some(t=>changed(t.id))) {
        TR.view = null; TR.give = []; TR.get = []; TR.err = false;
        TR.msg = "Rosters changed. Open Trades again for current players.";
      }
      if (LU.data && changed(LU.team) && !LU.busy) {
        LU.data=null; LU.dirty=false; LU.picks=[]; LU.err=false; LU.msg="Roster changed. Open your lineup again.";
      }
      if (MV.view && !MV.busy && (d.teams.some(t=>changed(t.id)) || JSON.stringify(D.newAm || []) !== JSON.stringify(d.newAm || []))) {
        MV.view=null; MV.add=""; MV.drop=""; MV.err=false;
        MV.msg="League availability changed. Open Moves again for current availability.";
      }
    }
    const y = window.scrollY, prior = D?.period?.id===d.period.id ? scoreNodes() : new Map();
    paint(d);
    if (!started) { started = true; window.addEventListener("hashchange", route); firstOwnerLaunch(); }
    route(); window.scrollTo(0, y);
    if (dlg.open) {
      const editing=dlg.contains(document.activeElement) && document.activeElement.matches("input,select,button");
      if (!editing && (generalPlayerContext?.period===D.period.id || matchupPlayerContext?.period===D.period.id)) {
        const body=dlg.querySelector(".pbody"), y=body?.scrollTop||0;
        const expanded=[...dlg.querySelectorAll("details")].map(el=>el.open);
        if (generalPlayerContext) dlg.innerHTML=`<div class="pbody">${playerSheet(generalPlayerContext.name,generalPlayerContext.period)}</div>`;
        else refreshMatchupPlayer();
        [...dlg.querySelectorAll("details")].forEach((el,i)=>{if(expanded[i]) el.open=true;});
        dlg.querySelector(".pbody").scrollTop=y;
      } else updateSeasonPanels();
    }
    if(prior.size && d.live) scoreNodes().forEach(({el,value},key)=>{
      const old=prior.get(key)?.value;
      if(old && old!==value && /\d/.test(value))el.classList.add("score-change");
    });
  }

  // Two steps per check (2026-12-13): first the copy the feed already has (answers in a second or two), then, if that
  // copy is over a minute old, a second request that has the feed re-read the sheet. Each result is drawn as it lands.
  // A request left hanging while the phone was asleep is cancelled when the app comes back, so it never blocks a new one.
  let inflight = null, last = 0, lastJson = null;
  const setBusy = on => { const u = $("#updated"); if (u) u.classList.toggle("busy", on); };
  function apply(d) {
    if ($(".snapshot")) lastJson = null;
    setNote("");
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {}
    // Also on an unchanged feed, so a picture or name request that failed is tried again.
    if (d.teamRev && d.teamRev !== LOOKS.rev) fetchLooks();
    const j = JSON.stringify({ ...d, builtAt: null });
    if (j !== lastJson) { lastJson = j; show(d); }
  }
  // Manual refresh (pull down, or tap "Last updated"): asks the feed for a fresh read and shows when it's done.
  function refreshNow(el) {
    if (el) { el.textContent = "Refreshing…"; el.style.transform = "translate(-50%, 40px)"; el.classList.add("on"); }
    const p = pull(true, true), done = () => { if (el) { el.textContent = note && /unavailable/i.test(note.textContent) ? "Couldn't refresh" : "Updated"; setTimeout(() => el.classList.remove("on"), 700); } };
    Promise.resolve(p).then(done, done);
  }
  document.addEventListener("click", e => { if (e.target.closest("#updated") && C.feedUrl) refreshNow(document.getElementById("ptr")); });
  document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.id === "updated" && C.feedUrl) { e.preventDefault(); refreshNow(document.getElementById("ptr")); } });
  // Pull down at the top of the page to refresh (phone installs have no browser refresh button).
  (function () {
    let y0 = null, dy = 0; const el = document.createElement("div"); el.id = "ptr"; el.setAttribute("aria-hidden", "true"); document.body.appendChild(el);
    addEventListener("touchstart", e => { y0 = window.scrollY <= 0 && e.touches.length === 1 && !document.querySelector("dialog[open]") && !e.target.closest?.("#chat-msgs") ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    addEventListener("touchmove", e => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy > 8) { el.textContent = dy > 90 ? "Release to refresh" : "Pull to refresh"; el.style.transform = `translate(-50%, ${Math.min(dy, 120) - 40}px)`; el.classList.add("on"); } }, { passive: true });
    addEventListener("touchend", () => { if (y0 != null && dy > 90) { refreshNow(el); } else el.classList.remove("on"); y0 = null; dy = 0; }, { passive: true });
  })();
  async function pull(force, fresh) {
    if (!force && document.hidden) return;
    if ((eventSort === "team" && $("#event-players")) || (statGroup === "team" && $("#stt"))) refreshEventStandings();
    if (inflight) { if (!force && Date.now() - inflight.at < 20e3) return; inflight.ctl.abort(); }
    const me = inflight = { ctl: new AbortController(), at: Date.now() };
    last = Date.now(); setBusy(true);
    let got = false;
    try {
      const d = await window.FGBF_ADAPTER.load(C, { signal: me.ctl.signal });
      if (inflight !== me) return;
      apply(d); got = true;
      const age = d.builtAt ? Date.now() - Date.parse(d.builtAt) : 0;
      if (age > 60e3 || (fresh && age > 15e3)) {
        const f = await window.FGBF_ADAPTER.load(C, { fresh: true, signal: me.ctl.signal });
        if (inflight !== me) return;
        apply(f);
      }
    } catch (err) {
      if (inflight !== me || me.ctl.signal.aborted) return;
      console.warn("Live feed failed", err);
      if (!D) {
        $("#view").innerHTML = '<section class="down"><h2>Live scores unavailable</h2><p>Retrying automatically. Tap the update time to try again.</p></section>';
        $("#updated").textContent = "Retry live scores";
        $("#updated").classList.remove("loading");
        if (!retried) { retried = true; setTimeout(() => { if (!D && !inflight) pull(false); }, 5000); }
      }
      else if (!got) setNote(`<b>Scores temporarily unavailable.</b> Showing scores as of ${esc(etTime(D.updatedAt))}. Retrying automatically. <span class="why">(${esc(err.message || err)})</span>`);
    } finally { if (inflight === me) { inflight = null; setBusy(false); } }
  }

  // A tab left open keeps running the code it loaded with, while the installed app starts fresh each time (2026-12-25:
  // a new team picture showed in the app but not in the browser). Ask the site which files it serves now and reload once
  // if they changed, but never over something typed or picked and not yet sent.
  const RELOADED = "fgbf-reloaded";
  const assets = doc => [...doc.querySelectorAll('script[src*="?v="],link[rel="stylesheet"][href*="?v="]')].map(x => x.getAttribute("src") || x.getAttribute("href")).join(" ");
  let versionAt = Date.now();
  const unsent = () => dlg.open || LU.dirty || LK.name !== null || LK.logo !== undefined || TR.give.length || TR.get.length || MV.add || MV.drop ||
    [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]),textarea")].some(x => x.value !== x.defaultValue);
  async function checkVersion() {
    if (document.hidden || Date.now() - versionAt < 60e3) return;
    versionAt = Date.now();
    try {
      const res = await fetch("index.html", { cache: "no-store" });
      const next = res.ok ? assets(new DOMParser().parseFromString(await res.text(), "text/html")) : "";
      if (!next || next === assets(document) || unsent() || sessionStorage.getItem(RELOADED) === next) return;
      sessionStorage.setItem(RELOADED, next);   // once per version, so a saved old copy can't cause a loop
      location.reload();
    } catch (e) {}   // offline or storage blocked: keep running
  }

  // Bundled sample data is only for explicitly configured offline previews.
  let retried = false;
  function start() {
    if (!C.feedUrl) {
      window.FGBF_ADAPTER.load(C).then(d => {
        show(d);
        setNote(`<b>Snapshot, not live.</b> Scores are frozen as of ${esc(etTime(d.updatedAt))}.`);
      }).catch(() => { $("#view").textContent = "Snapshot unavailable."; });
      return;
    }
    try {
      const cached = JSON.parse(localStorage.getItem(KEY) || "null");
      const age = cached ? Date.now() - Date.parse(cached.builtAt || cached.updatedAt) : Infinity;
      if (cached && cached.live && cached.teams && age >= 0 && age < 3 * 3600e3) {
        show({ ...cached, bpFromFeed: false });
        lastJson = null;
        setNote(`<b>Saved copy</b> from ${esc(etTime(cached.updatedAt))}. Checking for newer scores…`, "saved");
      }
    } catch (e) { console.warn("Saved scores unavailable"); }
    if (!D) {
      $("#updated").textContent = "Loading latest scores"; $("#updated").classList.add("loading");
      $("#view").innerHTML = `<section class="skel" aria-busy="true" aria-label="Loading latest scores"><div class="sk w60"></div><div class="sk big"></div><div class="sk w80"></div><div class="sk big"></div><p>Loading the latest scores…</p></section>`;
      setTimeout(() => {
        const msg = $("#view .skel p");
        if (!D && msg) msg.textContent = "Still waiting for live scores…";
      }, 5000);
    }
    pull(true);
    setInterval(() => pull(false), Math.max(30, C.refreshSeconds || 60) * 1000);
    setInterval(checkVersion, 10 * 60e3);
    ["focus", "pageshow"].forEach(n => window.addEventListener(n, checkVersion));
    document.addEventListener("visibilitychange", checkVersion);
    // Back from the Home Screen / another app: check right away (iOS often resumes the page instead of reloading it).
    // Another tab can request a public refresh without sharing private data.
    window.addEventListener("storage", e => {
      if (e.key === SESSION_KEY && owner?.ready && (!e.newValue || rememberedOwner()?.token !== owner.token)) { owner.until = 0; expireOwner(); }
      if (e.key === "fgbf-change" && !document.hidden) { pull(true, true); checkVoteTotals(); }
    });
    const wake = () => { if (!document.hidden && Date.now() - last > 5e3) pull(true); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", e => { if (e.persisted) wake(); });
    window.addEventListener("focus", wake);
    window.addEventListener("online", () => pull(true));
  }
  start();
}
