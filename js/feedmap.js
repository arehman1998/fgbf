// FGBF feed mapping: turns the raw sheet ranges the Apps Script feed sends into the site's data object.
// It lives on the site (not in Apps Script) so changes ship with a normal site deploy, no script redeploy.
// It only picks and renames values the sheet already calculated; it never scores, ranks or decides results.
(function () {
var TZ = 'America/New_York';
// Period dates the sheet does not state. New periods are learned automatically
// from FGBF Status "Next approved period" before they start.
// Same player under two names in different tabs → one name (the one the scoring tabs and average2.0 use).
var ALIASES = { 'nemensions': 'Nemi', 'tjhaly': 'Teej', 'tjhaley': 'Teej', 'scrappy': 'Scrap', 'deceives': 'Decieves' };
function canon(v) { var t = String(v || '').trim(); return ALIASES[t.toLowerCase()] || t; }
var KNOWN_PERIODS = { 'min1.1': { start: '2026-12-04', end: '2026-12-13' } };

function scoringPlayers(sc) {
  var key = function (v) { return canon(v).toLowerCase(); };
  var num = function (v) {
    if (/#/.test(String(v))) return null;
    var t = String(v ?? '').replace(/[^0-9.\-]/g, '');
    var n = Number(t);
    return t === '' || !isFinite(n) ? null : n;
  };
  var breakdown = {};
  sc = sc || [];
  var points = {};
  // The Kickoff repair moves the overflow slot ahead of the grand-final area.
  // Both legacy and repaired archives must decode correctly during rollout.
  var ordered = /BEST OF 7.*GRAND FINAL/i.test(String((sc[24] || [])[94] || ''));
  var finalPts = ordered ? [98,103,108] : [93,98,103];
  sc.slice(1, 23).forEach(function (row) {
    [1,4,7,10].forEach(function (c) {
      if (row[c]) points[key(row[c])] = num(row[c + 1]);
    });
  });
  for (var hr = 0; hr < sc.length; hr++) {
    var hdr = sc[hr] || [], mode = String(hdr[3] || '').trim();
    if (!mode || String(hdr[1] || '').trim() || !hdr.some(function (v) { return v === '↓'; })) continue;
    var blocks = [], opp = null, seriesOpp = {};
    // Map names are written in the header cell immediately after the map marker.
    // Do not let that text become the next block's opponent (e.g. "Sentry").
    var mapLabel = function (v) {
      var t = String(v || '').trim();
      return /^[A-Za-z][A-Za-z0-9 .’'&()-]{1,59}$/.test(t) && !/^(unknown|tbd|n\/a|map)$/i.test(t) ? t : null;
    };
    for (var c3 = 8; c3 < hdr.length; c3++) {
      var hv = String(hdr[c3] || '').trim();
      var marker = hv === '↓' || /^(HP|S&D|Hijack)\s*·\s*Map\s+\d+$/i.test(hv);
      // Some HJ header cells have no decorative arrow: require the same
      // typed opponent, played count and map-name structure as the sheet backfill.
      var missingHjMarker = !hv && mode === 'HJ' && /^[A-Z0-9]{2,6}$/.test(String(hdr[c3 - 1] || '').trim()) &&
        num(hdr[c3 + 3]) === 1 && mapLabel(hdr[c3 + 1]);
      if (marker || missingHjMarker) {
        var pc = c3 + 4, series = null, slot = null;
        var block = pc >= 110 ? 15 + (pc - 110) / 5 : (pc - 13) / 5;
        if (finalPts.indexOf(pc) >= 0) {
          series = 'Final';
          slot = finalPts.indexOf(pc);
        } else if (Number.isInteger(block) && (pc <= (ordered ? 88 : 83) || pc >= 110) && block >= 0 && block < 24 && !(ordered && pc === 110)) {
          series = 1 + Math.floor(block / 2);
          slot = block % 2;
        }
        if (series !== null) {
          if (slot === 0 || !seriesOpp[series]) seriesOpp[series] = opp;
          var number = hv.match(/Map\s+(\d+)$/i);
          blocks.push({ col: c3, opp: seriesOpp[series], series: series, slot: slot, mapName: mapLabel(hdr[c3 + 1]), mapNumber: number ? Number(number[1]) : null });
          c3 += 3; // skip name, logo and count; the next opponent is beyond these
        }
      }
      else if (hv && hv.indexOf("·") < 0 && !/^[\d.]+$/.test(hv)) opp = hv;  // opponent code, e.g. M8G
    }
    var teamN = num((sc[hr + 1] || [])[2]);
    for (var pr = hr + 1; pr < sc.length; pr++) {
      var prow = sc[pr] || [], pname = String(prow[1] || '').trim();
      if (!pname) break;
      var maps = [];
      blocks.forEach(function (b) {
        var k = num(prow[b.col]), dth = num(prow[b.col + 1]), pts = num(prow[b.col + 3]);
        if (k === null && dth === null) return;
        // [opp code, kills, deaths, objective, points, map count or rounds from the header]
        maps.push([b.opp, k, dth, num(prow[b.col + 2]), pts, num(hdr[b.col + 3]), b.series, b.slot, b.mapName, b.mapNumber]);
      });
      var entry = breakdown[key(pname)] || (breakdown[key(pname)] = { player: canon(pname), score: points[key(pname)] ?? null, modes: [] });
      entry.modes.push({ mode: mode, k: num(prow[3]), d: num(prow[4]), obj: num(prow[5]), avg: num(prow[6]), n: teamN, maps: maps });
    }
  }

  return breakdown;
}

function toFeed(s) {
  var key = function (v) { return canon(v).toLowerCase(); };
  var num = function (v) { if (/#/.test(String(v))) return null; var t = String(v || '').replace(/[^0-9.\-]/g, ''); var n = Number(t); return t === '' || !isFinite(n) ? null : n; };
  var slug = function (v) { return key(v).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  var teamId = function (owner) { return key(owner); };
  var teamAssets=Object.create(null);
  (s.teamAssets||[]).forEach(function(r){
    if(r&&r[0]&&/^https:\/\/(?:dfpiiufxcciujugzjvgx\.supabase\.co\/storage\/v1\/object\/public\/teams\/|images\.blz-contentstack\.com\/v3\/assets\/)[A-Za-z0-9_./%()@?&=+~-]+$/i.test(r[1]||'')) teamAssets[key(r[0])]=r[1];
  });
  var proLogo=function(n){return n?(teamAssets[key(n)]||'logos/pro/'+slug(n)+'.png'):null;};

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
  Object.keys(s.periods || {}).forEach(function (k) { if (!known[k]) known[k] = s.periods[k]; });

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
  // Pro-Am players: List2.0 column headed "Pro/AM" (value "AM"). null = the sheet has no such column yet.
  var amCol = (s.roleHead || []).map(function (h) { return String(h || '').trim().toLowerCase(); }).indexOf('pro/am');
  var amPlayers = amCol < 0 ? null : s.roleRows.filter(function (r) { return r[0] && /^am$/i.test(String(r[amCol] || '').trim()); }).map(function (r) { return canon(String(r[0]).trim()); });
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
             proTeam: pro, proTeamLogo: proLogo(pro),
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
  var poCol = hdrIdx(/^playoff status$/), clinchCol = hdrIdx(/^clinch/);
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
                 streak: streakCol >= 0 ? streak(r[streakCol]) : null, waiver: waiverCol >= 0 ? num(r[waiverCol]) : null,
                 playoff: poCol >= 0 ? String(r[poCol] || '').trim() || null : null,
                 clinch: clinchCol >= 0 ? (num(r[clinchCol]) !== null ? num(r[clinchCol]) : String(r[clinchCol] || '').trim() || null) : null });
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
      if (/^AM transfer archive:/i.test(nm) || /\(bench\)/i.test(nm) || num(row[2]) === null) continue;  // no games yet, or a bench note
      var series = [];
      for (var c2 = 12; c2 < row.length; c2++) {
        if (num(row[c2]) === null || !String(tags[c2] || '').trim()) continue;  // only period-tagged series columns
        var opp = proFromFormula(af[h] && af[h][c2]);
        series.push({ periodId: String(tags[c2] || '').trim() || null, opp: opp,
                      oppLogo: proLogo(opp), score: num(row[c2]) });
      }
      var pro = team || pros[key(nm)] || null;
      stats.push({ player: nm, role: lineupRoles[key(nm)] || roles[key(nm)] || null, proTeam: pro, proTeamLogo: proLogo(pro),
        avg: num(row[2]), s1: num(row[3]), s2: num(row[4]), s3: num(row[5]), s4: num(row[6]),
        win: num(row[7]), loss: num(row[8]), online: num(row[9]), lan: num(row[10]), series: series });
    }
  }

  // Scoring tab: per pro team, one section per mode (header row: mode code in D, e.g. HP / SnD / HJ).
  // Player rows: D:F = the sheet's kill, death and objective totals, G = the player's mode score. C on the section's
  // first player row = what the sheet divides by: the team's maps in this mode (HP, HJ) or its rounds (SnD).
  // Header cells to the right name each opponent (e.g. "M8G") and mark each map with "↓";
  // under a "↓" sit kills, deaths, objective, points, and the header cell over points holds that map's count
  // (1 map, or the map's rounds for SnD). Unplayed maps are skipped. Values as the sheet shows them.
  var breakdown = scoringPlayers(s.scoring);

  var pStatus = matchups.length && matchups.every(function (m) { return m.status === 'final'; }) ? 'final' : 'provisional';
  var dates = known[periodId] || {};
  return {
    schema: 1, season: 2027, live: true,
    period: { id: periodId, label: periodLabel, start: dates.start || null, end: dates.end || null, status: pStatus, locked: locked },
    nextPeriod: nextPeriod, updatedAt: s.updatedAt,
    teams: teams, matchups: matchups, lineups: lineups, schedule: schedule, slate: slate, stats: stats, breakdown: breakdown,
    // Transactions tab (Date ET | Owner | Type | Added | Dropped | Note), newest first, shown as logged.
    transactions: (s.transactions || []).filter(function (r) { return r[1] && (r[3] || r[4]); }).map(function (r) {
      return { date: String(r[0] || '').trim(), teamId: teamId(r[1]), type: String(r[2] || '').trim(), added: canon(String(r[3] || '').trim()) || null,
               dropped: canon(String(r[4] || '').trim()) || null, note: String(r[5] || '').trim() }; }).reverse(),
    // Trade Proposals tab, public rows only (Code.gs drops offers that aren't accepted yet), newest first.
    // ID | Proposed | From | To | From gives | To gives | Status | Accepted | Review ends | Vetoes | Note
    amPlayers: amPlayers,
    teamAssets: teamAssets, teamRev: Number(s.teamRev) || 0, playerTeams: pros,
    // Projections, power rankings and playoff odds, worked out by the feed script (Estimates.gs). Passed through as is.
    estimates: s.estimates || null,
    // Weekly manager grades (feed/Grades.gs): finished values for Final weeks, for fun. Only player spellings change here.
    grades: s.grades && s.grades.v ? (function (g) {
      var fix = function (a) { return (a || []).map(canon); };
      (g.weeks || []).forEach(function (w) { (w.teams || []).forEach(function (t) {
        t.bestLineup = fix(t.bestLineup); t.missed = fix(t.missed); t.benchedFor = fix(t.benchedFor);
        [t.waiver, t.trade].forEach(function (x) { ((x || {}).moves || []).forEach(function (m) { m.add = fix(m.add); m.drop = fix(m.drop); }); });
      }); });
      return g;
    })(s.grades) : null,
    // All-play records and schedule luck, worked out by the feed script (AllPlay.gs) from Final weeks. Not official.
    allPlay: s.allPlay || null,
    // Rosters col U (commissioner's Waivers list); null when the feed script doesn't send it yet.
    newAm: (Array.isArray(s.newAm) ? s.newAm : []).filter(function(x){return x && x.name && ['claim','locked','due'].indexOf(x.phase)>=0;}).map(function(x){return {name:canon(x.name),phase:x.phase,deadline:x.deadline||null,reason:x.reason||null};}),
    waivers: s.waivers == null ? null : s.waivers.map(function (n) { return canon(String(n || '').trim()); }).filter(String),
    // Lineup Submissions: owner → last save time as the sheet shows it ("Sat Dec 12, 3:10 PM ET"). No picks. null = script not updated yet.
    lineupSaved: s.lineupSaved == null ? null : s.lineupSaved.reduce(function (o, r) { if (r[0] && r[1]) o[teamId(r[0])] = String(r[1]).trim(); return o; }, {}),
    tradeInbox: Object.keys(s.tradeInbox || {}).reduce(function (o, k) { o[teamId(k)] = Number(s.tradeInbox[k]) || 0; return o; }, {}),
    trades: s.trades == null ? null : s.trades.filter(function (r) { return r[0] && r[2] && r[3]; }).map(function (r) {
      var names = function (v) { return String(v || '').split(',').map(function (x) { return canon(x.trim()); }).filter(String); };
      return { id: String(r[0]).trim(), proposed: String(r[1] || '').trim() || null, from: teamId(r[2]), to: teamId(r[3]),
               give: names(r[4]), get: names(r[5]), status: String(r[6] || '').trim(), accepted: String(r[7] || '').trim() || null,
               ends: String(r[8] || '').trim() || null, vetoes: num(r[9]) || 0, note: String(r[10] || '').trim() }; }).reverse(),
    // Every week's per-owner row from Standings 2.0 that has points (for the weekly recap and its history).
    // The whole season's schedule (every week's pairing), with points/results once the sheet has them.
    weeks: weekly.map(function (w) { return { week: w.week, periodId: w.periodId, owner: w.owner, opp: w.opp, points: w.points, against: w.against,
      status: w.publication === 'final' ? 'final' : 'provisional', result: w.result || null }; }),
    results: weekly.filter(function (w) { return w.points !== null && w.points !== undefined; }).map(function (w) {
      return { week: w.week, periodId: w.periodId, owner: w.owner, opp: w.opp, points: w.points, against: w.against,
               status: w.publication === 'final' ? 'final' : 'provisional', result: w.result || null }; })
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

// Draft board (Draft tab rows 26–32). Row 1 = owners, one per draft slot, in every other column from C.
// Each later row is a round; the sheet writes "Round N" on the left when the round runs left→right and on the
// right when it runs right→left (snake), so the pick order is read from where the sheet put the label.
function toDraft(rows) {
  if (!rows || rows.length < 2) return null;
  var head = rows[0] || [], slots = [];
  for (var c = 2; c < head.length; c += 2) if (String(head[c] || '').trim()) slots.push({ col: c, owner: String(head[c]).trim() });
  if (!slots.length) return null;
  var picks = [], n = 0;
  for (var r = 1; r < rows.length; r++) {
    var row = rows[r] || [], left = String(row[0] || '').trim(), right = String(row[row.length - 1] || '').trim();
    var label = /round/i.test(left) ? left : /round/i.test(right) ? right : '';
    var rm = label.match(/(\d+)/), round = rm ? Number(rm[1]) : r;
    var order = /round/i.test(left) || !label ? slots : slots.slice().reverse();
    order.forEach(function (sl, i) {
      var name = String(row[sl.col] || '').trim(); if (!name) return;
      picks.push({ round: round, inRound: i + 1, pick: ++n, owner: sl.owner, slot: slots.indexOf(sl) + 1, player: canon(name), snakeKnown: !!label });
    });
  }
  return picks.length ? { owners: slots.map(function (s) { return s.owner; }), picks: picks } : null;
}

window.FGBF_TOFEED = toFeed;
window.FGBF_SCORING_PLAYERS = scoringPlayers;
window.FGBF_DRAFT = toDraft;
})();

