/**
 * Weekly manager grades: for fun, never a result (requested 2026-12-14; method sent to the commissioner for approval).
 *
 * Graded only for weeks Standings 2.0 marks Final. Nothing here is written to the workbook: each week's finished grades
 * are kept in Script Properties (grades:<period tab>) and the feed (Code.gs) sends them as raw.grades. The site only
 * shows them, labeled "for fun" and kept apart from the standings.
 *
 * Per team, per Final week:
 *   - Roster = the 6 players on the team when the week went Final. Audit.gs grades the week right after it marks Final
 *     (rosters can't change until the claim run 24 hours later). For a week graded later, the roster is rebuilt from
 *     Lineup Center by undoing every add/drop (Transactions) and processed trade (Trade Proposals) made after Final.
 *   - Best possible lineup = the 4 highest period scores on that roster, at most one AM player (List2.0 Pro/AM).
 *   - Points = the team's official points (Standings 2.0). Efficiency = points ÷ best. Left on bench = best − points.
 *   - Missed starts = players in the best lineup who weren't among the starters (scoring tab, after any auto-sub).
 *   - Waiver/FA net = for each Transactions add/drop between the previous period's handoff and this period's lock:
 *     the added player's period score minus the dropped player's.
 *   - Trade net = for each processed trade in that same window: period points of the players received minus given.
 *   - Grade (0–100) = 100 − left/2 − 3 × missed + clamp(waiver net/4, ±10) + clamp(trade net/4, ±10), then 0–100.
 *     Letters: A+ 97, A 93, A− 90, B+ 87, B 83, B− 80, C+ 77, C 73, C− 70, D 60, F below.
 *   - Season grade = the average of the team's graded weeks.
 * Grades are frozen once made. A stat correction after Final changes them only if regradeWeek('<tab>') is run by hand.
 * Private data never used: claims, PINs, Lineup Submissions picks, private lineups.
 */

var GRADE_VERSION = 1;
var GRADE_W = { bench: 0.5, missed: 3, moveDiv: 4, moveCap: 10 };
var GRADE_LETTERS = [[97, 'A+'], [93, 'A'], [90, 'A−'], [87, 'B+'], [83, 'B'], [80, 'B−'], [77, 'C+'], [73, 'C'], [70, 'C−'], [60, 'D'], [-1, 'F']];

// Keep these separate from frozen grades and their per-property size limit.
function saveMatchup_(props, pid, archive) {
  if (!archive.teams) return;
  try { props.setProperty('matchup:' + pid, JSON.stringify(archive)); }
  catch (e) { console.error('matchup archive ' + pid + ': ' + e); }
}

function finalLineups_(starters, rosters, totals, reliable, uncertain) {
  var teams = {};
  function player(n) {
    var value = totals[statsKey_(n)];
    return {player:n, score:typeof value === 'number' && isFinite(value) ? value : null};
  }
  Object.keys(OWNER_NAMES).forEach(function(id) {
    var owner = OWNER_NAMES[id].toLowerCase(), st = starters[owner] || [], ro = rosters[owner] || [];
    var keys = st.map(statsKey_), rosterKeys = ro.map(statsKey_);
    if (keys.length !== 4 || new Set(keys).size !== 4) return;
    var verified = reliable && !(uncertain && uncertain[owner]) && ro.length === 6 && new Set(rosterKeys).size === 6 &&
      keys.every(function(k){ return rosterKeys.indexOf(k) >= 0; });
    teams[id] = {starters:st.map(player), bench:verified ?
      ro.filter(function(n){return keys.indexOf(statsKey_(n)) < 0;}).map(player) : null};
  });
  return teams;
}

// Audit.gs hook: grade a week right after it is marked Final (before the handoff repoints Lineup Center).
function gradeAfterFinal_(ss, pid) {
  try {
    var props = PropertiesService.getScriptProperties(), archive = {};
    var g = gradeWeek_(ss, pid, false, archive);
    if (g) {
      saveMatchup_(props, pid, archive);
      props.setProperty('grades:' + pid, JSON.stringify(g));
    }
  }
  catch (e) { console.error('grades ' + pid + ': ' + e); }
}

// By hand: grade (or re-grade) one Final week, e.g. regradeWeek('min1.1'). Rebuilds the roster from the move logs.
function regradeWeek(pid) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var g = gradeWeek_(ss, pid, true);
  if (!g) { Logger.log(pid + ' is not Final (or has no scoring tab), so it is not graded.'); return null; }
  PropertiesService.getScriptProperties().setProperty('grades:' + pid, JSON.stringify(g));
  Logger.log(JSON.stringify(g, null, 1));
  try { CacheService.getScriptCache().remove('raw:n'); } catch (e) {}
  return g;
}

// By hand: look at a week's grades without saving them.
function previewGrades(pid) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var g = gradeWeek_(ss, pid || 'min1.1', true); Logger.log(JSON.stringify(g, null, 1)); return g;
}

// Feed hook (Code.gs): every stored week, plus season averages. Grades at most one missing Final week per build.
function gradesFeed_(ss, standings) {
  var props = PropertiesService.getScriptProperties(), all = props.getProperties(), weeks = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('grades:') !== 0) return;
    try { var g = JSON.parse(all[k]); if (g && g.v === GRADE_VERSION) weeks.push(g); } catch (e) {}
  });
  var have = {}; weeks.forEach(function (g) { have[g.periodId] = 1; });
  var finals = {};
  (standings || []).forEach(function (r) {
    var tab = String(r[13] || '').trim(); if (!tab) return;
    var fin = String(r[18] || '').trim().toLowerCase() === 'final';
    finals[tab] = (finals[tab] == null ? true : finals[tab]) && fin;
  });
  var missing = Object.keys(finals).filter(function (t) { return finals[t] && !have[t]; })[0];
  if (missing) {
    try { var g = gradeWeek_(ss, missing, true); if (g) { props.setProperty('grades:' + missing, JSON.stringify(g)); weeks.push(g); } }
    catch (e) { console.error('grades backfill ' + missing + ': ' + e); }
  }
  weeks.sort(function (a, b) { return (a.week || 0) - (b.week || 0); });
  // Backfill one older final per feed build without replacing its manager grades.
  var attempted = false;
  weeks.forEach(function(g) {
    if (!finals[g.periodId]) return;
    var key = 'matchup:' + g.periodId;
    try {
      if (all[key]) g.matchup = JSON.parse(all[key]);
      else if (!attempted) {
        attempted = true;
        var archive = {};
        if (gradeWeek_(ss, g.periodId, true, archive) && archive.teams) {
          saveMatchup_(props, g.periodId, archive);
          g.matchup = archive;
        }
      }
    } catch (e) { console.error('matchup backfill ' + g.periodId + ': ' + e); }
  });
  var sum = {};
  weeks.forEach(function (g) { g.teams.forEach(function (t) {
    var s = sum[t.teamId] || (sum[t.teamId] = { teamId: t.teamId, total: 0, n: 0, left: 0 });
    s.total += t.score; s.n++; s.left += t.left; }); });
  var season = Object.keys(sum).map(function (id) {
    var s = sum[id], avg = Math.round(s.total / s.n * 10) / 10;
    return { teamId: id, score: avg, letter: gradeLetter_(avg), weeks: s.n, left: Math.round(s.left * 100) / 100 };
  }).sort(function (a, b) { return b.score - a.score; });
  return { v: GRADE_VERSION, weeks: weeks, season: season,
    method: { bench: GRADE_W.bench, missed: GRADE_W.missed, moveDiv: GRADE_W.moveDiv, moveCap: GRADE_W.moveCap,
              letters: GRADE_LETTERS.filter(function (x) { return x[0] >= 0; }) } };
}

function gradeLetter_(s) { for (var i = 0; i < GRADE_LETTERS.length; i++) if (s >= GRADE_LETTERS[i][0]) return GRADE_LETTERS[i][1]; return 'F'; }

// One week. rebuild=true: undo roster moves made after the week went Final. Returns null unless the week is Final.
function gradeWeek_(ss, pid, rebuild, archive) {
  var sh = ss.getSheetByName(pid); if (!sh) return null;
  var num = function (v) { var t = String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''); var n = Number(t); return t === '' || !isFinite(n) ? null : n; };
  var r2 = function (n) { return Math.round(n * 100) / 100; };

  // Standings 2.0 week rows (M:T): week | tab | owner | opponent | points | against | publication | result.
  var rows = ss.getSheetByName('Standings 2.0').getRange(2, 13, 199, 8).getDisplayValues()
    .filter(function (x) { return String(x[1]).trim() === pid && String(x[2]).trim(); });
  if (!rows.length || !rows.every(function (x) { return String(x[6]).trim().toLowerCase() === 'final'; })) return null;
  var week = num(rows[0][0]), points = {};
  rows.forEach(function (x) { points[String(x[2]).trim().toLowerCase()] = num(x[4]); });

  var totals = auditTotals_(sh);                          // player key → period score (scoring tab summary)
  var score = function (n) { return totals[statsKey_(n)] || 0; };
  var am = amPlayers_() || {};
  var isAm = function (n) { return !!(am[key_(n)] || am[statsKey_(n)]); };

  // Window for this week's moves: previous period's handoff → this period's lock.
  var props = PropertiesService.getScriptProperties();
  var windows = periodWindows_(seasonPeriods_(), cachedBp_()), wi = -1;
  windows.forEach(function (w, i) { if (w.periodId === pid) wi = i; });
  var w = windows[wi] || null, prev = wi > 0 ? windows[wi - 1] : null;
  var movesFrom = prev ? prev.to : new Date(0), movesTo = w ? w.from : new Date();
  var finalAt = props.getProperty('finalDone:' + pid); finalAt = finalAt ? new Date(finalAt) : (w ? w.to : new Date());

  var moves = gradeMoves_(ss);
  var rosters = lineupRosters_(ss), uncertain = {};
  if (rebuild) {
    moves.forEach(function(m) { if (!m.at) uncertain[m.owner] = true; });
    // Undo, newest first, every move made after Final: put the dropped / given players back.
    moves.filter(function (m) { return m.at && m.at > finalAt; }).sort(function (a, b) { return b.at - a.at; }).forEach(function (m) {
      var ro = rosters[m.owner]; if (!ro) return;
      if (!m.add.length) { m.drop.forEach(function (d) { ro.push(d); }); return; }   // a drop with no add: put the player back
      m.add.forEach(function (a, i) {
        var at = -1; ro.forEach(function (x, j) { if (statsKey_(x) === statsKey_(a)) at = j; });
        if (at < 0) uncertain[m.owner] = true;
        if (at >= 0 && m.drop[i]) ro[at] = m.drop[i]; else if (at >= 0) ro.splice(at, 1);
      });
    });
  }

  // Starters from the scoring tab's lineup area (after any auto-sub).
  var area = sh.getRange(1, 1, 12, 26).getDisplayValues(), starters = {};
  LINEUP_SLOTS.forEach(function (slot) {
    var owner = String(area[slot.row - 1][slot.col - 1] || '').trim().toLowerCase(); if (!owner) return;
    starters[owner] = [1, 2, 3, 4].map(function (i) { return String(area[slot.row - 1 + i][slot.col - 1] || '').trim(); }).filter(String);
  });

  if (archive) {
    try {
      archive.rebuilt = rebuild;
      archive.teams = finalLineups_(starters, rosters, totals,
        !rebuild || (!!(props.getProperty('finalDone:' + pid) || w) && isFinite(finalAt.getTime())), uncertain);
    } catch (e) { console.error('matchup capture ' + pid + ': ' + e); }
  }

  var teams = [];
  Object.keys(OWNER_NAMES).forEach(function (id) {
    var owner = OWNER_NAMES[id].toLowerCase(), ro = rosters[owner] || [], st = starters[owner] || [], pts = points[owner];
    if (ro.length < 4 || pts == null) return;
    // Best lineup: highest scores first, skipping a second AM player.
    var best = [], amUsed = false;
    ro.slice().sort(function (a, b) { return score(b) - score(a); }).forEach(function (n) {
      if (best.length >= 4) return;
      if (isAm(n)) { if (amUsed) return; amUsed = true; }
      best.push(n);
    });
    var bestPts = best.reduce(function (s, n) { return s + score(n); }, 0);
    var stKeys = st.map(statsKey_);
    var missed = best.filter(function (n) { return stKeys.indexOf(statsKey_(n)) < 0; });
    var left = Math.max(0, bestPts - pts);
    var mine = moves.filter(function (m) { return m.owner === owner && m.at && m.at >= movesFrom && m.at < movesTo; });
    var net = function (list) {
      var items = list.map(function (m) {
        var a = m.add.reduce(function (s, n) { return s + score(n); }, 0), d = m.drop.reduce(function (s, n) { return s + score(n); }, 0);
        return { add: m.add, drop: m.drop, addPts: r2(a), dropPts: r2(d), net: r2(a - d) };
      });
      return { net: r2(items.reduce(function (s, x) { return s + x.net; }, 0)), moves: items };
    };
    var wv = net(mine.filter(function (m) { return m.kind === 'move'; })), tr = net(mine.filter(function (m) { return m.kind === 'trade'; }));
    var cap = function (v) { return Math.max(-GRADE_W.moveCap, Math.min(GRADE_W.moveCap, v / GRADE_W.moveDiv)); };
    var raw = 100 - GRADE_W.bench * left - GRADE_W.missed * missed.length + cap(wv.net) + cap(tr.net);
    var s = Math.round(Math.max(0, Math.min(100, raw)) * 10) / 10;
    teams.push({ teamId: id, points: r2(pts), best: r2(bestPts), eff: bestPts ? Math.round(pts / bestPts * 1000) / 10 : null,
      left: r2(left), bestLineup: best, missed: missed, benchedFor: missed.length ? st.filter(function (n) {
        return best.map(statsKey_).indexOf(statsKey_(n)) < 0; }) : [],
      waiver: wv, trade: tr, score: s, letter: gradeLetter_(s) });
  });
  if (!teams.length) return null;
  teams.sort(function (a, b) { return b.score - a.score || b.eff - a.eff; });
  return { v: GRADE_VERSION, periodId: pid, week: week, at: new Date().toISOString(), rebuilt: !!rebuild, teams: teams };
}

// Public roster moves: Transactions add/drops (not "Trade" rows) and Trade Proposals rows marked Processed.
// [{ owner (lower case), kind: 'move'|'trade', at: Date, add: [names], drop: [names] }]
function gradeMoves_(ss) {
  var out = [];
  var split = function (v) { return String(v || '').split(/[,;]/).map(function (s) { return s.trim(); }).filter(String); };
  var tx = ss.getSheetByName('Transactions');
  if (tx && tx.getLastRow() > 1) tx.getRange(2, 1, tx.getLastRow() - 1, 5).getDisplayValues().forEach(function (r) {
    if (!r[1] || /trade/i.test(r[2])) return;
    var add = split(r[3]), drop = split(r[4]); if (!add.length && !drop.length) return;
    out.push({ owner: String(r[1]).trim().toLowerCase(), kind: 'move', at: gradeWhen_(r[0]), add: add, drop: drop });
  });
  var tp = ss.getSheetByName('Trade Proposals');
  if (tp && tp.getLastRow() > 1) tp.getRange(2, 1, tp.getLastRow() - 1, 12).getDisplayValues().forEach(function (r) {
    if (String(r[6]).trim() !== 'Processed') return;
    var at = gradeWhen_(r[11]) || gradeWhen_(r[8]), from = String(r[2]).trim().toLowerCase(), to = String(r[3]).trim().toLowerCase();
    var a = split(r[4]), b = split(r[5]);
    out.push({ owner: from, kind: 'trade', at: at, add: b, drop: a });
    out.push({ owner: to, kind: 'trade', at: at, add: a, drop: b });
  });
  return out;
}

// "2026-12-15 12:03 AM" (ET, as Moves.gs writes it) or an ISO time → Date. null if unreadable.
function gradeWhen_(v) {
  var s = String(v || '').trim(); if (!s) return null;
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T]+(\d{1,2}):(\d{2})\s*([AP]M)?$/i);
  if (m) {
    var h = Number(m[4]) % 12; if (m[6] && /pm/i.test(m[6])) h += 12; if (!m[6]) h = Number(m[4]);
    return new Date(etMidnight_(m[1] + '-' + m[2] + '-' + m[3]).getTime() + (h * 60 + Number(m[5])) * 60000);
  }
  var d = new Date(s); return isNaN(d) ? null : d;
}
