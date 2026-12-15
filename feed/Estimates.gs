/**
 * Estimates for the site: matchup projections, power rankings and playoff odds.
 *
 * These are forecasts, never results. Official records, standings, ranks and results stay in Standings 2.0;
 * nothing here is written to the workbook. The site only shows what this returns (raw.estimates), labeled
 * "Estimate" and kept apart from official numbers.
 *
 * How each is worked out (approved method, 2026-12-14):
 *  - Matchup projection: sum of the 4 starters' season averages (List2.0 C, the sheet's own Matchup Center
 *    forecast). Win chance = 1 / (1 + e^(-difference / 35)), kept between 5% and 95% (same formula as the sheet).
 *    Margin = projection minus the opponent's. Follows lineup changes until lock, then frozen for the period.
 *  - Power rankings (redone once per Final week): roster strength 50% (sum of the 4 best season averages on the
 *    roster), recent form 35% (average weekly total over the last 3 Final weeks), consistency 15% (spread of
 *    Final weekly totals, lower is better; counts from 3 Final weeks). Each part is compared across the league
 *    (z-score); a part with no data yet hands its weight to roster strength.
 *  - Playoff odds (redone once per Final week): the rest of the regular season (to week 19, real schedule) is
 *    played out EST_SIMS times from today's official W–L and points for. Each team's weekly score is drawn around
 *    its roster strength (current starters' projection for the current week), spread so one game matches the
 *    35-point win curve. For later weeks each simulated season first pulls every team a third of the way to the
 *    league average and shifts it by a random amount (rosters change, averages settle), so early odds stay modest. Order = wins (a tie is half), then points for; top 4 make it. The sheet's own
 *    "Clinched"/"Eliminated" always win (100% / 0%).
 *
 * State kept in Script Properties (not the workbook): est:proj:<period> (projection frozen at lock) and
 * est:weekly (this week's power rankings and odds, plus last week's for the arrows).
 */

var EST_VERSION = 1;
var EST_SIMS = 5000;
var EST_SCALE = 35;        // The sheet's Matchup Center forecast scale.
var EST_REG_WEEKS = 19;    // Regular season: weeks 1–19 (Standings 2.0 schedule). 4.3 starts the playoffs.
var EST_SPOTS = 4;         // Top 4 make the playoffs.
// Season-long uncertainty: rosters change (waivers, trades) and averages settle, so each simulated season pulls every
// team's strength a third of the way to the league average and then moves it by a random amount (sd 20 points).
var EST_PULL = 1 / 3, EST_DRIFT = 20;
var EST_W = { roster: 0.5, form: 0.35, swing: 0.15 };
var EST_ALIASES = { 'nemensions': 'nemi', 'tjhaly': 'teej', 'tjhaley': 'teej', 'scrappy': 'scrap', 'deceives': 'decieves' };

// Feed hook (Code.gs). In: the raw ranges Code.gs already read, plus List2.0 B:C (player | season average).
function estimates_(raw, avgRows) {
  var props = PropertiesService.getScriptProperties();
  var store = {
    get: function (k) { var v = props.getProperty(k); try { return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    put: function (k, v) { props.setProperty(k, JSON.stringify(v)); },
    del: function (k) { props.deleteProperty(k); }
  };
  return computeEstimates_(raw, avgRows, store);
}

// By hand: recompute this week's power rankings and odds now (for example after a hand-marked Final).
function refreshEstimatesNow() {
  var props = PropertiesService.getScriptProperties(), w = props.getProperty('est:weekly');
  if (w) { try { var o = JSON.parse(w); o.v = -1; props.setProperty('est:weekly', JSON.stringify(o)); } catch (e) { props.deleteProperty('est:weekly'); } }
  warmFeed_();
}

function computeEstimates_(raw, avgRows, store) {
  var key = function (v) { var k = String(v == null ? '' : v).trim().toLowerCase(); return EST_ALIASES[k] || k; };
  var num = function (v) { if (/#/.test(String(v))) return null; var t = String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''); var n = Number(t); return t === '' || !isFinite(n) ? null : n; };
  var r2 = function (n) { return n == null ? null : Math.round(n * 100) / 100; };

  // Season averages (List2.0 B:C), as the sheet's forecast looks them up.
  var avg = {};
  (avgRows || []).forEach(function (r) { var a = num(r[1]); if (r[0] && a != null && a > 0) avg[key(r[0])] = a; });

  // Teams: Standings 2.0 top table (owner, W, L, ties, PF, playoff status, clinch).
  var head = (raw.standingsHead || []).map(key);
  var col = function (re) { for (var i = 0; i < head.length; i++) if (re.test(head[i])) return i; return -1; };
  var tiesC = col(/^ties$/), pfC = col(/^points for$/), poC = col(/^playoff status$/), clC = col(/^clinch/);
  var teams = [];
  (raw.standings || []).forEach(function (r) {
    if (teams.length >= 8 || !r[0] || num(r[1]) == null) return;
    teams.push({ id: key(r[0]), w: num(r[1]) || 0, l: num(r[2]) || 0, t: tiesC >= 0 ? num(r[tiesC]) || 0 : 0,
      pf: pfC >= 0 ? num(r[pfC]) || 0 : 0, po: poC >= 0 ? String(r[poC] || '') : '', cl: clC >= 0 ? String(r[clC] || '') : '' });
  });
  if (teams.length !== 8) return null;
  var ids = teams.map(function (t) { return t.id; });

  // Weekly rows (Standings 2.0 M:T): week | tab | owner | opponent | points | against | publication | result.
  var weeks = (raw.standings || []).filter(function (r) { return r[13] && r[14] && r[15]; }).map(function (r) {
    return { week: num(r[12]), tab: String(r[13]).trim(), owner: key(r[14]), opp: key(r[15]), points: num(r[16]),
      fin: key(r[18]) === 'final' };
  });
  var lastFinal = 0;
  weeks.forEach(function (w) { if (w.fin && w.week > lastFinal) lastFinal = w.week; });

  // Lineup Center blocks: owner in A/G with "(W–L)" in C/I; then 2 rows; then 6 rows: B/H roster, D/J slot
  // (first 4 = starters). Period id from A2 "Minor 1 • min1.2"; A5 starts with 🔒 once rosters lock.
  var ls = raw.lineupSheet || [];
  var periodId = String((ls[1] || [])[0] || '').split('•')[1]; periodId = periodId ? periodId.trim() : '';
  var locked = String((ls[4] || [])[0] || '').indexOf('🔒') === 0;
  var roster = {}, starters = {}, startRows = {};
  for (var i = 0; i < ls.length; i++) [0, 6].forEach(function (c) {
    if (!ls[i][c] || !/\(\s*\d+\s*[–-]\s*\d+/.test(ls[i][c + 2] || '')) return;
    var id = key(ls[i][c]), ro = [], st = [], sr = [];
    for (var j = i + 3; j < i + 9 && j < ls.length; j++) {
      if (ls[j][c + 1]) ro.push(key(ls[j][c + 1]));
      if (j < i + 7 && ls[j][c + 3]) { st.push(key(ls[j][c + 3])); sr.push({ name: String(ls[j][c + 3]).trim(), score: num(ls[j][c + 4]) }); }
    }
    roster[id] = ro; starters[id] = st; startRows[id] = sr;
  });

  // Matchup Center forecast: 4 different starters, each with a season average above 0.
  var projOf = function (id) {
    var st = starters[id] || [], a = st.map(function (p) { return avg[p]; });
    var uniq = st.filter(function (p, k) { return st.indexOf(p) === k; }).length;
    return st.length === 4 && uniq === 4 && a.every(function (v) { return v > 0; }) ? a.reduce(function (s, v) { return s + v; }, 0) : null;
  };
  var winOf = function (a, b) { return Math.max(0.05, Math.min(0.95, 1 / (1 + Math.exp(-(a - b) / EST_SCALE)))); };
  var strengthOf = function (id) {
    var a = (roster[id] || []).map(function (p) { return avg[p]; }).filter(function (v) { return v > 0; }).sort(function (x, y) { return y - x; });
    return a.length >= 4 ? a[0] + a[1] + a[2] + a[3] : null;
  };

  // ---- Matchup projections (current period) ----
  var frozenKey = 'est:proj:' + periodId, frozen = periodId && locked ? store.get(frozenKey) : null;
  var matchups = [], seen = {};
  weeks.filter(function (w) { return w.tab === periodId; }).forEach(function (w) {
    var pair = [w.owner, w.opp].sort().join('|'); if (seen[pair]) return; seen[pair] = 1;
    matchups.push({ a: w.owner, b: w.opp });
  });
  var curWeek = (weeks.filter(function (w) { return w.tab === periodId; })[0] || {}).week || null;
  var proj = {};
  if (frozen && frozen.v === EST_VERSION) proj = frozen.proj;
  else { ids.forEach(function (id) { proj[id] = projOf(id); });
    if (periodId && locked) store.put(frozenKey, { v: EST_VERSION, proj: proj, at: new Date().toISOString() }); }
  var muOut = matchups.map(function (m) {
    var a = proj[m.a], b = proj[m.b], ok = a != null && b != null;
    return { periodId: periodId, week: curWeek, home: { teamId: m.a, proj: r2(a), win: ok ? r2(winOf(a, b)) : null },
      away: { teamId: m.b, proj: r2(b), win: ok ? r2(winOf(b, a)) : null }, margin: ok ? r2(a - b) : null, frozen: !!locked };
  });

  // ---- Live matchup progress (this period, after lock, until Final) ----
  var live = null;
  try { live = liveProgress_({ raw: raw, periodId: periodId, locked: locked, weeks: weeks, matchups: muOut, startRows: startRows,
    avg: avg, key: key, num: num, r2: r2 }); } catch (e) { console.error('live progress: ' + e); }

  // ---- Weekly: power rankings + playoff odds, redone when a new week goes Final ----
  var wk = store.get('est:weekly');
  if (!wk || wk.v !== EST_VERSION || wk.week !== lastFinal) {
    var prev = wk && wk.week != null && wk.week < lastFinal ? { week: wk.week, power: rankMap_(wk.power), odds: oddsMap_(wk.odds) } : (wk && wk.prev) || null;
    var power = powerRank_(ids, weeks, strengthOf);
    var odds = playoffOdds_(teams, weeks, lastFinal, curWeek, strengthOf, projOf, lastFinal);
    wk = { v: EST_VERSION, week: lastFinal, at: new Date().toISOString(), power: power, odds: odds, prev: prev };
    store.put('est:weekly', wk);
  }
  var pr = wk.prev || {};
  return {
    v: EST_VERSION, periodId: periodId, matchups: muOut, live: live,
    power: { week: wk.week, at: wk.at, rows: wk.power.map(function (p) {
      var was = pr.power && pr.power[p.teamId];
      return { teamId: p.teamId, rank: p.rank, move: was ? was - p.rank : null, roster: r2(p.roster), form: r2(p.form), swing: r2(p.swing), weeks: p.weeks }; }) },
    odds: { week: wk.week, at: wk.at, sims: EST_SIMS, rows: wk.odds.map(function (o) {
      var was = pr.odds && pr.odds[o.teamId];
      return { teamId: o.teamId, pct: o.pct, change: was != null ? Math.round((o.pct - was) * 10) / 10 : null, projW: o.projW, projL: o.projL, official: o.official || null }; }) }
  };
}

// Live matchup progress (approved method pending, 2026-12-14). For each current matchup, after lock and until the period is
// Final in Standings 2.0:
//  - Facts per starter from Breaking Point (this period's event, Season Setup col B): series done (decided matches of
//    the starter's pro team), confirmed series left (open matches; 1 if alive while the next opponent isn't set),
//    playing now (a match underway), eliminated (lost with no loser-bracket match).
//  - Live lead = this team's live total minus the opponent's (Standings 2.0 points). A live margin, never a result.
//  - Projected final (estimate): a period score is an average per map, so a series still to come pulls a starter
//    toward their season average instead of adding to it: (score × done + season avg × left) ÷ (done + left).
//    Team = sum of the 4 starters. A starter with nothing done and nothing left keeps the sheet's score.
//  - Win chance (estimate): each remaining series can move a player's series score by about EST_SERIES_SD points;
//    its weight in the final average is 1 ÷ (done + left). Chance = normal curve of the projected gap over the combined
//    spread, kept between 1% and 99%. No chance is given once no starter on either side has a series left.
//    "change" = this minus the win % set at lock (the matchup projection above).
var EST_SERIES_SD = 20;   // Typical spread of one player's series scores around their own average (average2.0, Kickoff).

function liveProgress_(x) {
  var raw = x.raw, key = x.key, num = x.num, r2 = x.r2, pid = x.periodId;
  if (!pid || !x.locked) return null;
  var rows = x.weeks.filter(function (w) { return w.tab === pid; });
  if (!rows.length || rows.every(function (w) { return w.fin; })) return null;
  // Period → Breaking Point event (Season Setup A:H rows as Code.gs reads them: name | event id | start | end | tab | status).
  var ev = null;
  (raw.seasonPeriods || []).forEach(function (r) { if (String(r[4] || '').trim() === pid && num(r[1]) != null) ev = num(r[1]); });
  var bp = (raw.bp || []).filter(function (m) { return ev != null && Number(m.ev) === ev; });
  if (!bp.length) return null;
  var pro = {};
  (raw.proRows || []).forEach(function (r) { if (r[0] && r[1]) pro[key(r[0])] = String(r[1]).trim(); });
  var unset = bp.some(function (m) { return !m.w && (!m.t1 || !m.t2); });
  var facts = function (team) {
    var ms = team ? bp.filter(function (m) { return m.t1 === team || m.t2 === team; }) : [];
    if (!ms.length) return null;
    var lost = function (m) { return m.w && m.w !== (m.t1 === team ? 1 : 2); };
    var out = ms.some(function (m) { return lost(m) && !m.lnx; });
    var done = ms.filter(function (m) { return m.w; }).length;
    var open = ms.filter(function (m) { return !m.w; });
    var playing = open.some(function (m) { return /live/i.test(String(m.st || '')) || (Number(m.s1) || 0) + (Number(m.s2) || 0) > 0; });
    var left = out ? 0 : open.length || (unset ? 1 : 0);
    return { done: done, left: left, playing: playing, out: out };
  };
  var pts = {}, pfin = {};
  rows.forEach(function (w) { pts[w.owner] = w.points; pfin[w.owner] = w.fin; });
  var side = function (id) {
    var ps = (x.startRows[id] || []).map(function (s) {
      var f = facts(pro[key(s.name)]) || { done: 0, left: 0, playing: false, out: false, unknown: true };
      var a = x.avg[key(s.name)], sc = s.score, n = f.done + f.left, proj, vr = 0;
      if (!n) proj = sc;
      else if (!f.done || sc == null) proj = a != null ? a : sc;
      else proj = a != null ? (sc * f.done + a * f.left) / n : sc;
      if (f.left && n) vr = f.left * EST_SERIES_SD * EST_SERIES_SD / (n * n);
      return { player: s.name, done: f.done, left: f.left, playing: f.playing, out: f.out, unknown: !!f.unknown, proj: proj, vr: vr };
    });
    var sum = function (fn) { return ps.reduce(function (t, p) { return t + fn(p); }, 0); };
    return { teamId: id, total: pts[id] == null ? null : pts[id],
      playing: ps.filter(function (p) { return p.playing; }).length,
      active: ps.filter(function (p) { return p.left > 0; }).length,
      finished: ps.filter(function (p) { return !p.left && !p.out && !p.unknown; }).length,
      out: ps.filter(function (p) { return p.out; }).length,
      done: sum(function (p) { return p.done; }), left: sum(function (p) { return p.left; }),
      proj: ps.length === 4 && ps.every(function (p) { return p.proj != null; }) ? sum(function (p) { return p.proj; }) : null,
      vr: sum(function (p) { return p.vr; }),
      players: ps.map(function (p) { return { player: p.player, done: p.done, left: p.left, playing: p.playing, out: p.out, proj: r2(p.proj) }; }) };
  };
  var phi = function (z) {   // standard normal CDF (Abramowitz–Stegun 7.1.26)
    var t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
    return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
  };
  return x.matchups.map(function (m) {
    var a = side(m.home.teamId), b = side(m.away.teamId);
    if (pfin[a.teamId] && pfin[b.teamId]) return null;
    var lead = a.total != null && b.total != null ? r2(a.total - b.total) : null;
    var sd = Math.sqrt(a.vr + b.vr), win = null;
    if (a.proj != null && b.proj != null && sd > 0) win = Math.max(0.01, Math.min(0.99, phi((a.proj - b.proj) / sd)));
    var clean = function (s, pre, w) { delete s.vr; s.proj = r2(s.proj); s.win = w == null ? null : r2(w);
      s.winAtLock = pre == null ? null : pre; s.change = w != null && pre != null ? Math.round((w - pre) * 100) : null; return s; };
    return { periodId: pid, lead: lead, home: clean(a, m.home.win, win), away: clean(b, m.away.win, win == null ? null : 1 - win),
      margin: a.proj != null && b.proj != null ? r2(a.proj - b.proj) : null };
  }).filter(Boolean);
}

function rankMap_(rows) { var o = {}; (rows || []).forEach(function (r) { o[r.teamId] = r.rank; }); return o; }
function oddsMap_(rows) { var o = {}; (rows || []).forEach(function (r) { o[r.teamId] = r.pct; }); return o; }

function powerRank_(ids, weeks, strengthOf) {
  var rows = ids.map(function (id) {
    var pts = weeks.filter(function (w) { return w.fin && w.owner === id && w.points != null; })
      .sort(function (a, b) { return a.week - b.week; }).map(function (w) { return w.points; });
    var last = pts.slice(-3), form = last.length ? last.reduce(function (s, v) { return s + v; }, 0) / last.length : null;
    var swing = null;
    if (pts.length >= 3) { var m = pts.reduce(function (s, v) { return s + v; }, 0) / pts.length;
      swing = Math.sqrt(pts.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / (pts.length - 1)); }
    return { teamId: id, roster: strengthOf(id), form: form, swing: swing, weeks: pts.length };
  });
  var z = function (f, sign) {
    var v = rows.map(f).filter(function (x) { return x != null; });
    if (v.length < 2) return null;
    var m = v.reduce(function (s, x) { return s + x; }, 0) / v.length;
    var sd = Math.sqrt(v.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / v.length);
    return function (r) { var x = f(r); return x == null || !sd ? 0 : sign * (x - m) / sd; };
  };
  var everyone = function (f) { return rows.every(function (r) { return f(r) != null; }); };
  var zR = z(function (r) { return r.roster; }, 1);
  var zF = everyone(function (r) { return r.form; }) ? z(function (r) { return r.form; }, 1) : null;
  var zS = everyone(function (r) { return r.swing; }) ? z(function (r) { return r.swing; }, -1) : null;
  var wR = EST_W.roster + (zF ? 0 : EST_W.form) + (zS ? 0 : EST_W.swing);
  rows.forEach(function (r) { r.score = (zR ? wR * zR(r) : 0) + (zF ? EST_W.form * zF(r) : 0) + (zS ? EST_W.swing * zS(r) : 0); });
  rows.sort(function (a, b) { return b.score - a.score || (b.roster || 0) - (a.roster || 0); });
  rows.forEach(function (r, i) { r.rank = i + 1; });
  return rows;
}

function playoffOdds_(teams, weeks, lastFinal, curWeek, strengthOf, projOf, seed) {
  var ids = teams.map(function (t) { return t.id; }), n = ids.length, idx = {};
  ids.forEach(function (id, i) { idx[id] = i; });
  // Remaining regular-season games, one per pair per week.
  var games = [], seen = {};
  weeks.forEach(function (w) {
    if (w.fin || w.week == null || w.week > EST_REG_WEEKS || !(w.owner in idx) || !(w.opp in idx)) return;
    var k = w.week + ':' + [w.owner, w.opp].sort().join('|'); if (seen[k]) return; seen[k] = 1;
    games.push({ week: w.week, a: idx[w.owner], b: idx[w.opp] });
  });
  var str = ids.map(function (id) { return strengthOf(id); });
  var known = str.filter(function (v) { return v != null; });
  var fallback = known.length ? known.reduce(function (s, v) { return s + v; }, 0) / known.length : 300;
  var base = str.map(function (v) { return v == null ? fallback : v; });
  var cur = ids.map(function (id, i) { var p = projOf(id); return p != null ? p : base[i]; });
  // Each side's spread so that P(win) ≈ 1 / (1 + e^(-diff/35)) (logistic → normal: sd = 35·π/√3, split over 2 teams).
  var sd = EST_SCALE * Math.PI / Math.sqrt(3) / Math.SQRT2;
  var rnd = mulberry32_(2027 * 100 + (seed || 0));
  var gauss = function () { var u = 1 - rnd(), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  var made = ids.map(function () { return 0; }), winSum = ids.map(function () { return 0; });
  var avgBase = base.reduce(function (s, v) { return s + v; }, 0) / n;
  var w0 = teams.map(function (t) { return t.w + t.t / 2; }), pf0 = teams.map(function (t) { return t.pf; });
  var order = ids.map(function (_, i) { return i; });
  for (var s = 0; s < EST_SIMS; s++) {
    var w = w0.slice(), pf = pf0.slice();
    var lvl = base.map(function (v) { return avgBase + (1 - EST_PULL) * (v - avgBase) + EST_DRIFT * gauss(); });
    for (var g = 0; g < games.length; g++) {
      var G = games[g], ma = G.week === curWeek ? cur[G.a] : lvl[G.a], mb = G.week === curWeek ? cur[G.b] : lvl[G.b];
      var sa = ma + sd * gauss(), sb = mb + sd * gauss();
      pf[G.a] += sa; pf[G.b] += sb;
      if (sa > sb) w[G.a] += 1; else if (sb > sa) w[G.b] += 1; else { w[G.a] += 0.5; w[G.b] += 0.5; }
    }
    order.sort(function (x, y) { return w[y] - w[x] || pf[y] - pf[x]; });
    for (var k = 0; k < EST_SPOTS; k++) made[order[k]]++;
    for (var q = 0; q < n; q++) winSum[q] += w[q];
  }
  var played = teams.map(function (t) { return t.w + t.l + t.t; });
  return teams.map(function (t, i) {
    var pct = Math.round(made[i] / EST_SIMS * 1000) / 10, official = null;
    if (/clinched/i.test(t.cl)) { pct = 100; official = 'Clinched'; }
    else if (/elim/i.test(t.po)) { pct = 0; official = 'Eliminated'; }
    var projW = Math.round(winSum[i] / EST_SIMS * 10) / 10, total = Math.max(EST_REG_WEEKS, played[i]);
    return { teamId: t.id, pct: pct, projW: projW, projL: Math.round((total - projW - t.t) * 10) / 10, official: official };
  }).sort(function (a, b) { return b.pct - a.pct || b.projW - a.projW; });
}

// Small seeded random generator, so the same inputs always give the same odds (no jitter between rebuilds).
function mulberry32_(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
