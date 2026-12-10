/**
 * FGBF public feed — read-only.
 *
 * A standalone Apps Script web app. It opens the league workbook with the
 * deployer's own (view-only is enough) access, picks out the league-facing
 * fields the website shows, and returns them as JSON. It never writes to the
 * workbook, has no triggers and runs only when someone loads the site.
 *
 * Tabs read: Lineup Center, Standings 2.0, List2.0 (roles), Matchup Center
 * (player → pro team), FGBF Status (slate and next period), average2.0 (season
 * stats, approved 2026-12-09) and Season Setup A29:A44 (pro team names only, to
 * name the logo cells in average2.0). Nothing else.
 * Never read here: Commissioner Waivers, Private Lineups, Roster Log, Copy of
 * average2.0, owner emails, waiver responses. (Lineups.gs, the owner lineup
 * form, reads and writes each owner's own Private Lineup file behind a PIN;
 * none of that goes into this public feed.)
 *
 * Setup: Project Settings → Script properties → add SHEET_ID = <workbook id>.
 */

var TZ = 'America/New_York';
var CACHE_SECONDS = 120;         // Sheets are re-read at most every 2 minutes.
// Period dates the sheet does not state. New periods are learned automatically
// from FGBF Status "Next approved period" before they start.
// Same player under two names in different tabs → one name (the one the scoring tabs and average2.0 use).
var ALIASES = { 'nemensions': 'Nemi', 'tjhaly': 'Teej', 'tjhaley': 'Teej', 'scrappy': 'Scrap', 'deceives': 'Decieves' };
function canon(v) { var t = String(v || '').trim(); return ALIASES[t.toLowerCase()] || t; }
var KNOWN_PERIODS = { 'min1.1': { start: '2026-12-04', end: '2026-12-13' } };

function doGet() {
  var cache = CacheService.getScriptCache();
  var body = readCache(cache);
  if (!body) { body = JSON.stringify(buildFeed()); writeCache(cache, body); }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

// The feed can pass the 100 KB per-entry cache limit, so it is stored in 90 KB pieces.
var CHUNK = 90000;
function readCache(cache) {
  var n = Number(cache.get('feed:n') || 0);
  if (!n) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push('feed:' + i);
  var got = cache.getAll(keys), out = '';
  for (var j = 0; j < n; j++) { if (got[keys[j]] == null) return null; out += got[keys[j]]; }
  return out;
}
function writeCache(cache, body) {
  var parts = {}, n = Math.ceil(body.length / CHUNK);
  for (var i = 0; i < n; i++) parts['feed:' + i] = body.substr(i * CHUNK, CHUNK);
  parts['feed:n'] = String(n);
  try { cache.putAll(parts, CACHE_SECONDS); } catch (e) { /* serve uncached */ }
}

function buildFeed() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('Set the SHEET_ID script property.');
  var ss = SpreadsheetApp.openById(id);
  var read = function (range) { return ss.getRange(range).getDisplayValues(); };

  var lineupSheet = read("'Lineup Center'!A1:O60");
  var standingsHead = read("'Standings 2.0'!A1:Z1")[0];
  var standings = read("'Standings 2.0'!A2:Z200");
  var roleRows = read("'List2.0'!U2:V400");
  var proRows = read("'Matchup Center'!J2:K200");
  var status = read("'FGBF Status'!A1:D60");

  var avgRange = ss.getRange("'average2.0'!A1:CG220");
  var avgVals = avgRange.getDisplayValues(), avgForms = avgRange.getFormulas();
  // The current scoring tab (named after the period, e.g. min1.1) holds each player's per-map stat lines.
  var periodTab = String(lineupSheet[1][0] || '').split('•')[1];
  var scoring = [];
  try { scoring = read("'" + String(periodTab || '').trim() + "'!A1:CZ420"); } catch (e) { scoring = []; }
  var proNames = read("'Season Setup'!A29:A44").map(function (r) { return r[0]; });

  var updated = DriveApp.getFileById(id).getLastUpdated();
  return toFeed({
    lineupSheet: lineupSheet, standings: standings, standingsHead: standingsHead, roleRows: roleRows,
    proRows: proRows, status: status, avgVals: avgVals, avgForms: avgForms, proNames: proNames, scoring: scoring,
    updatedAt: Utilities.formatDate(updated, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    store: PropertiesService.getScriptProperties()
  });
}

/* ---------- pure mapping (no Google services below this line) ---------- */

function toFeed(s) {
  var key = function (v) { return canon(v).toLowerCase(); };
  var num = function (v) { if (/#/.test(String(v))) return null; var t = String(v || '').replace(/[^0-9.\-]/g, ''); var n = Number(t); return t === '' || !isFinite(n) ? null : n; };
  var slug = function (v) { return key(v).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  var teamId = function (owner) { return key(owner); };

  // Period: Lineup Center A2 "Kickoff Pro-Am  •  min1.1"; A5 starts with 🔒 when locked.
  var head = String(s.lineupSheet[1][0] || '').split('•');
  var periodId = (head[1] || '').trim();
  var periodLabel = (head[0] || '').trim();
  var locked = String(s.lineupSheet[4][0] || '').indexOf('🔒') === 0;

  // Next approved period, e.g. "Minor 1 • Jan 8–10, 2027 ET • Ready" | min1.2
  var nextPeriod = null;
  s.status.forEach(function (r) {
    if (key(r[0]) === 'next approved period' && r[3]) {
      var parts = String(r[1]).split('•');
      var d = parseDates(parts[1] || '');
      nextPeriod = { id: String(r[3]).trim(), label: (parts[0] || '').trim(),
                     start: d && d.start, end: d && d.end, state: (parts[2] || '').trim() };
    }
  });
  var known = {};
  Object.keys(KNOWN_PERIODS).forEach(function (k) { known[k] = KNOWN_PERIODS[k]; });
  if (s.store) {
    if (nextPeriod && nextPeriod.start) s.store.setProperty('period:' + nextPeriod.id, JSON.stringify({ start: nextPeriod.start, end: nextPeriod.end }));
    var saved = s.store.getProperty('period:' + periodId);
    if (saved && !known[periodId]) known[periodId] = JSON.parse(saved);
  }

  // Confirmed slate from FGBF Status "What's next": Date ET | Match | Breaking Point | Scoring tab
  var slate = [], inSlate = false;
  s.status.forEach(function (r) {
    if (key(r[0]) === 'date et') { inSlate = true; return; }
    if (inSlate && !r[0]) { inSlate = false; return; }
    if (inSlate) {
      var teams = String(r[1]).split(/\s+vs\.?\s+/i);
      slate.push({ date: toYmd(r[0]), home: (teams[0] || '').trim(), away: (teams[1] || '').trim(),
                   breakingPointMatch: (String(r[2]).match(/\d+/) || [null])[0], periodId: String(r[3]).trim() });
    }
  });

  // Roles (List2.0 U:V) and pro teams (Matchup Center J:K), matched case-insensitively.
  var asRole = function (v) { return v === 'AR/Flex' || v === 'SMG' ? v : null; };
  var roles = {}, pros = {};
  s.roleRows.forEach(function (r) { if (r[0]) roles[key(r[0])] = asRole(r[1]); });
  s.proRows.forEach(function (r) { if (r[0] && r[1]) pros[key(r[0])] = String(r[1]).trim(); });
  var seriesLeft = function (pro) {
    return pro ? slate.filter(function (m) { return m.periodId === periodId && (m.home === pro || m.away === pro); }).length : null;
  };
  // Role: the Lineup Center's own role column (L for left blocks, N for right), else List2.0. Never guessed.
  var lineupRoles = {};
  var player = function (name, score, sheetRole, avg) {
    var pro = pros[key(name)] || null;
    if (asRole(sheetRole)) lineupRoles[key(name)] = asRole(sheetRole);
    return { player: canon(name), role: asRole(sheetRole) || roles[key(name)] || null,
             proTeam: pro, proTeamLogo: pro ? 'logos/pro/' + slug(pro) + '.png' : null,
             score: num(score), avg: num(avg), seriesLeft: seriesLeft(pro) };
  };

  // Lineup Center blocks: header row has the owner in A/G and " (W–L)" in C/I.
  // Next two rows are the opponent line and column titles; then 4 starters and 2 bench rows.
  // Columns per block: Roster | 2.0 Avg | Starters | Live score (2.0 Avg is shown as the sheet gives it).
  var lineups = [];
  var rows = s.lineupSheet;
  for (var i = 0; i < rows.length; i++) {
    [0, 6].forEach(function (c) {
      if (!rows[i][c] || !/\(\s*\d+\s*[–-]\s*\d+/.test(rows[i][c + 2] || '')) return;
      var ps = [];
      for (var j = i + 3; j < i + 9 && j < rows.length; j++) {
        var name = rows[j][c + 3];
        if (name) ps.push(player(name, rows[j][c + 4], rows[j][c === 0 ? 11 : 13], rows[j][c + 2]));
        else ps.push(null);
      }
      lineups.push({ teamId: teamId(rows[i][c]), periodId: periodId,
                     starters: ps.slice(0, 4).filter(Boolean), bench: ps.slice(4, 6).filter(Boolean) });
    });
  }

  // Standings 2.0 A:J (rows in the sheet's order) → teams.
  // Rank movement: whatever column in Standings 2.0 is headed "Move" (found by name, so it can sit anywhere).
  // Cells like "↑1", "↓2", "-" are read as written; the sheet decides them, the feed never ranks anyone.
  var moveCol = (s.standingsHead || []).map(key).indexOf('move');
  // If the sheet has a column headed "Rank", teams are listed by it; otherwise in the sheet's row order.
  var rankCol = (s.standingsHead || []).map(key).indexOf('rank');
  // Ties are read only from a column headed "Ties" (column G may become "Move").
  var tiesCol = s.standingsHead ? s.standingsHead.map(key).indexOf('ties') : 6;
  // Points for/against, streak and waiver order: found by header name too; shown exactly as the sheet has them.
  var hdrIdx = function (re) { var h = (s.standingsHead || []).map(key); for (var i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; };
  var pfCol = hdrIdx(/^points for$/), paCol = hdrIdx(/^points against$/), streakCol = hdrIdx(/^streak$/), waiverCol = hdrIdx(/waiver/);
  var streak = function (v) {
    var m = String(v || '').toUpperCase().match(/([WLT])\s*(\d+)|(\d+)\s*([WLT])/);
    return m ? { type: m[1] || m[4], n: Number(m[2] || m[3]) } : null;
  };
  var move = function (v) {
    var m = String(v || '').match(/([↑↓+\-])\s*(\d+)/);
    return m ? (m[1] === '↑' || m[1] === '+' ? 1 : -1) * Number(m[2]) : (moveCol >= 0 ? 0 : null);
  };
  var teams = [];
  s.standings.forEach(function (r) {
    if (teams.length >= 8 || !r[0] || num(r[1]) === null) return;
    teams.push({ id: teamId(r[0]), owner: String(r[0]).trim(), name: null, logo: null,
                 record: { w: num(r[1]) || 0, l: num(r[2]) || 0, t: tiesCol >= 0 ? num(r[tiesCol]) || 0 : 0 },
                 standing: rankCol >= 0 && num(r[rankCol]) ? num(r[rankCol]) : teams.length + 1, move: moveCol >= 0 ? move(r[moveCol]) : null,
                 pf: pfCol >= 0 ? num(r[pfCol]) : null, pa: paCol >= 0 ? num(r[paCol]) : null,
                 streak: streakCol >= 0 ? streak(r[streakCol]) : null, waiver: waiverCol >= 0 ? num(r[waiverCol]) : null });  // Playoff status is left out on purpose.
  });

  if (rankCol >= 0) teams.sort(function (a, b) { return a.standing - b.standing; });

  // Standings 2.0 M:T → this period's matchups (and next week's pairings).
  // Results come only from the sheet's Result column; nothing is compared here.
  var weekly = s.standings.filter(function (r) { return r[13] && r[14] && r[15]; }).map(function (r) {
    return { week: num(r[12]), periodId: String(r[13]).trim(), owner: teamId(r[14]), opp: teamId(r[15]),
             points: num(r[16]), against: num(r[17]), publication: key(r[18]), result: String(r[19] || '').trim().toUpperCase() };
  });
  var seen = {}, matchups = [];
  weekly.filter(function (w) { return w.periodId === periodId; }).forEach(function (w) {
    var pair = [w.owner, w.opp].sort().join('|');
    if (seen[pair]) return; seen[pair] = 1;
    var other = weekly.filter(function (x) { return x.periodId === periodId && x.owner === w.opp && x.opp === w.owner; })[0];
    var fin = w.publication === 'final';
    var top = w.result === 'W' ? w.owner : other && other.result === 'W' ? w.opp : null;
    matchups.push({ periodId: periodId,
      home: { teamId: w.owner, total: w.points }, away: { teamId: w.opp, total: other ? other.points : w.against },
      status: fin ? 'final' : 'provisional',
      leaderTeamId: fin ? null : top, winnerTeamId: fin ? top : null,
      tie: fin && w.result === 'T' });
  });
  var curWeek = (weekly.filter(function (w) { return w.periodId === periodId; })[0] || {}).week;
  var nextWeekRows = weekly.filter(function (w) { return w.week === curWeek + 1; });
  var schedule = [], seen2 = {};
  nextWeekRows.forEach(function (w) {
    var pair = [w.owner, w.opp].sort().join('|');
    if (seen2[pair]) return; seen2[pair] = 1;
    schedule.push({ periodId: w.periodId, homeTeamId: w.owner, awayTeamId: w.opp });
  });

  // average2.0: one block per pro team. Header row has "Avg" in C and the team's logo cell in B
  // (='Season Setup'!$B$<row>); the row above tags each series column (M onward) with its period,
  // and the header cells over those columns name the opponent the same way. Values are shown as the sheet gives them.
  var stats = [];
  var proFromFormula = function (f) {
    var m = String(f || '').match(/Season Setup'?!\$?B\$?(\d+)/);
    return m && s.proNames ? (s.proNames[Number(m[1]) - 29] || null) : null;
  };
  var av = s.avgVals || [], af = s.avgForms || [];
  for (var h = 1; h < av.length; h++) {
    if (key(av[h][2]) !== 'avg') continue;
    var team = proFromFormula(af[h] && af[h][1]);
    var tags = av[h - 1] || [];
    for (var r2 = h + 1; r2 < av.length; r2++) {
      var row = av[r2], nm = String(row[1] || '').trim();
      if (!nm || key(row[2]) === 'avg') break;  // blank row or the next block's tag row
      if (/\(bench\)/i.test(nm) || num(row[2]) === null) continue;  // no games yet, or a bench note
      var series = [];
      for (var c2 = 12; c2 < row.length; c2++) {
        if (num(row[c2]) === null || !String(tags[c2] || '').trim()) continue;  // only period-tagged series columns
        var opp = proFromFormula(af[h] && af[h][c2]);
        series.push({ periodId: String(tags[c2] || '').trim() || null, opp: opp,
                      oppLogo: opp ? 'logos/pro/' + slug(opp) + '.png' : null, score: num(row[c2]) });
      }
      var pro = team || pros[key(nm)] || null;
      stats.push({ player: nm, role: lineupRoles[key(nm)] || roles[key(nm)] || null, proTeam: pro, proTeamLogo: pro ? 'logos/pro/' + slug(pro) + '.png' : null,
        avg: num(row[2]), s1: num(row[3]), s2: num(row[4]), s3: num(row[5]), s4: num(row[6]),
        win: num(row[7]), loss: num(row[8]), online: num(row[9]), lan: num(row[10]), series: series });
    }
  }

  // Scoring tab: per pro team, one section per mode (header row: mode code in D, e.g. HP / SnD / HJ).
  // Player rows: C = maps played (first row only), G = the player's average for that mode.
  // Header cells to the right name each opponent (e.g. "M8G") and mark each map with "↓";
  // under a "↓" sit kills, deaths, objective, points. Unplayed maps are skipped. Values as the sheet shows them.
  var breakdown = {};
  var sc = s.scoring || [];
  for (var hr = 0; hr < sc.length; hr++) {
    var hdr = sc[hr] || [], mode = String(hdr[3] || '').trim();
    if (!mode || String(hdr[1] || '').trim() || !hdr.some(function (v) { return v === '↓'; })) continue;
    var blocks = [], opp = null;
    for (var c3 = 8; c3 < hdr.length; c3++) {
      var hv = String(hdr[c3] || '').trim();
      if (hv === '↓') blocks.push({ col: c3, opp: opp });
      else if (hv && !/^[\d.]+$/.test(hv)) opp = hv;  // opponent code, e.g. M8G
    }
    for (var pr = hr + 1; pr < sc.length; pr++) {
      var prow = sc[pr] || [], pname = String(prow[1] || '').trim();
      if (!pname) break;
      var maps = [];
      blocks.forEach(function (b) {
        var k = num(prow[b.col]), dth = num(prow[b.col + 1]), pts = num(prow[b.col + 3]);
        if (k === null && dth === null) return;
        maps.push([b.opp, k, dth, num(prow[b.col + 2]), pts]);
      });
      var entry = breakdown[key(pname)] || (breakdown[key(pname)] = { player: pname, modes: [] });
      entry.modes.push({ mode: mode, k: num(prow[3]), d: num(prow[4]), obj: num(prow[5]), avg: num(prow[6]), maps: maps });
    }
  }

  var pStatus = matchups.length && matchups.every(function (m) { return m.status === 'final'; }) ? 'final' : 'provisional';
  var dates = known[periodId] || {};
  return {
    schema: 1, season: 2027, live: true,
    period: { id: periodId, label: periodLabel, start: dates.start || null, end: dates.end || null, status: pStatus, locked: locked },
    nextPeriod: nextPeriod, updatedAt: s.updatedAt,
    teams: teams, matchups: matchups, lineups: lineups, schedule: schedule, slate: slate, stats: stats, breakdown: breakdown
  };
}

var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function pad(n) { return (n < 10 ? '0' : '') + n; }
// "Dec 11, 2026" → "2026-12-11"
function toYmd(v) {
  var m = String(v).match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  return m ? m[3] + '-' + pad(MONTHS[m[1].toLowerCase()]) + '-' + pad(+m[2]) : null;
}
// "Jan 8–10, 2027" or "Dec 28 – Jan 3, 2027" → { start, end }
function parseDates(v) {
  var m = String(v).match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})\s*[–-]\s*(?:([A-Za-z]{3})[a-z]*\.?\s+)?(\d{1,2}),?\s+(\d{4})/);
  if (!m) return null;
  var m1 = MONTHS[m[1].toLowerCase()], m2 = m[3] ? MONTHS[m[3].toLowerCase()] : m1, y2 = +m[5], y1 = m1 > m2 ? y2 - 1 : y2;
  return { start: y1 + '-' + pad(m1) + '-' + pad(+m[2]), end: y2 + '-' + pad(m2) + '-' + pad(+m[4]) };
}
