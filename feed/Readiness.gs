/**
 * Manual, read-only period readiness check. No trigger, sheet writes, notifications,
 * score calculation, roster edits, or automatic expansion. Uses the existing public
 * schedule and workbook mappings; a partial/unpublished bracket is never a pass.
 */
function previewMinor1Readiness() { return previewPeriodReadiness_('min1.2'); }

function previewNextPeriodReadiness() {
  var today = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd');
  var p = seasonPeriods_().filter(function (x) {
    return x.end >= today && /^(active|ready)$/i.test(x.status);
  }).sort(function (a, b) { return a.start.localeCompare(b.start); })[0];
  if (!p) throw new Error('No active or ready period in Season Setup.');
  return previewPeriodReadiness_(p.id);
}

function previewPeriodReadiness_(id) {
  var periods = seasonPeriods_(), p = periods.filter(function (x) { return x.id === id; })[0];
  if (!p) throw new Error('Unknown scoring period: ' + id);
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  function sheet(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) throw new Error('Missing tab: ' + name);
    return sh;
  }
  function read(sh, row, col, width) {
    var count = sh.getLastRow() - row + 1;
    return count > 0 ? sh.getRange(row, col, count, width).getDisplayValues() : [];
  }
  var scoring = sheet(p.id), average = sheet('average2.0');
  var maxAvg = Math.min(average.getMaxColumns(), AVG_LAST_COL);
  var schedule;
  try { schedule = fetchBp(); } catch (e) { schedule = null; }
  var matches = (schedule || []).filter(function (m) {
    return periodForMatch_(periods, m.ev, m.start) === p.id;
  });
  var data = {
    period: p.id, scoringRows: read(scoring, 26, 2, 3), scoringColumns: scoring.getMaxColumns(),
    requiredColumns: statsPts_(STATS_BLOCKS_MAX - 1), listRows: read(sheet('List2.0'), 2, 21, 4),
    teamRows: read(sheet('Matchup Center'), 2, 10, 2),
    avgRows: read(average, 1, 2, maxAvg - 1), avgLast: maxAvg, avgFirst: AVG_FIRST_COL,
    logoRows: sheet('Season Setup').getRange(29, 1, 32, 1).getDisplayValues(),
    matches: matches, scheduleAvailable: Array.isArray(schedule) && schedule.length > 0,
    periods: periods.map(function (x) { return x.id; })
  };
  var report = readinessInspect_(data);
  console.log(JSON.stringify(report, null, 2));
  return report;
}

function readinessInspect_(d) {
  var issues = [], notes = [], modes = ['HP', 'SnD', 'HJ'], blocks = [], active;
  var key = function (name) { return statsKey_(String(name || '').replace(/\s*\(bench\)\s*$/i, '')); };
  var teamKey = function (name) { return String(name || '').trim().toLowerCase(); };
  var list = {}, byTeam = {}, avg = {}, logo = {}, locations = {};
  function addIssue(s) { if (issues.indexOf(s) < 0) issues.push(s); }
  d.listRows.forEach(function (r) { if (r[0]) list[key(r[0])] = r[3] || ''; });
  d.teamRows.forEach(function (r) { if (r[0] && r[1]) {
    var t = teamKey(r[1]); (byTeam[t] || (byTeam[t] = {}))[key(r[0])] = r[0];
  } });
  d.logoRows.forEach(function (r) { if (r[0]) logo[teamKey(r[0])] = true; });
  var last = d.avgFirst - 1, occupied = {};
  d.avgRows.forEach(function (r, i) {
    if (String(r[1] || '').trim() !== 'Avg') return;
    var label = d.avgRows[i - 1] || [];
    for (var col = d.avgFirst; col <= d.avgLast; col++) {
      var v = String(label[col - 2] || '').trim();
      if (d.periods.indexOf(v) >= 0) { occupied[col] = true; last = Math.max(last, col); }
    }
    for (var k = i + 1; k < d.avgRows.length; k++) {
      var p = d.avgRows[k]; if (!p[0] || String(p[1] || '').trim() === 'Avg') break;
      avg[key(p[0])] = true;
    }
  });
  d.scoringRows.forEach(function (r, i) {
    var mode = String(r[2] || '').trim();
    if (modes.indexOf(mode) < 0) return;
    if (mode === 'HP' || !active) { active = {}; blocks.push(active); }
    if (active[mode]) addIssue('Duplicate ' + mode + ' section near row ' + (i + 26));
    var players = {};
    for (var j = i + 1; j < Math.min(d.scoringRows.length, i + 8); j++) {
      var n = d.scoringRows[j][0]; if (!n) break;
      var p = key(n);
      if (players[p]) addIssue('Duplicate player ' + n + ' in ' + mode + ' near row ' + (i + 26));
      players[p] = n;
    }
    active[mode] = players;
  });
  blocks.forEach(function (b, i) {
    var ids = Object.keys(b.HP || {});
    modes.forEach(function (m) {
      var players = Object.keys(b[m] || {});
      if (players.length < 4 || ids.slice().sort().join('|') !== players.slice().sort().join('|'))
        addIssue('Block ' + (i + 1) + ': missing or inconsistent ' + m + ' player rows');
    });
    ids.forEach(function (p) {
      if (locations[p] != null) addIssue('Player appears in multiple scoring blocks: ' + b.HP[p]);
      locations[p] = i;
      if (!Object.prototype.hasOwnProperty.call(list, p)) addIssue('Missing List2.0 player: ' + b.HP[p]);
      else if (!/^(pro|am)$/i.test(list[p])) addIssue('Missing/unknown Pro/AM classification: ' + b.HP[p]);
      if (!avg[p]) addIssue('Missing average2.0 player: ' + b.HP[p]);
    });
  });
  if (!blocks.length) addIssue('No scoring blocks detected');
  if (d.scoringColumns < d.requiredColumns) addIssue('Scoring map capacity is below current template requirement');
  var available = Math.max(0, d.avgLast - last);
  if (available === 0) addIssue('No appendable labeled series columns in average2.0');
  else if (available <= 12) notes.push('Low average2.0 labeled-column headroom: ' + available);
  var teams = {}, unresolved = 0;
  d.matches.forEach(function (m) {
    if (!m.t1 || !m.t2) unresolved++;
    [m.t1, m.t2].forEach(function (t) { if (t) teams[teamKey(t)] = t; });
  });
  Object.keys(teams).forEach(function (t) {
    if (!logo[t]) addIssue('Missing Season Setup logo mapping: ' + teams[t]);
    var expected = byTeam[t] || {}, names = Object.keys(expected);
    if (!names.length) { addIssue('Scheduled team absent from Matchup Center: ' + teams[t]); return; }
    var covered = {};
    names.forEach(function (p) {
      if (locations[p] == null) addIssue('Scheduled team player absent from scoring tab: ' + expected[p] + ' (' + teams[t] + ')');
      else covered[locations[p]] = true;
      if (!avg[p]) addIssue('Scheduled team player absent from average2.0: ' + expected[p]);
      if (!Object.prototype.hasOwnProperty.call(list, p)) addIssue('Scheduled team player absent from List2.0: ' + expected[p]);
    });
    if (Object.keys(covered).length !== 1) addIssue('Scheduled team does not map to exactly one scoring block: ' + teams[t]);
  });
  if (!d.scheduleAvailable || !d.matches.length) notes.push('No matching schedule returned; qualification cannot be verified yet.');
  if (unresolved) notes.push(unresolved + ' matches have unresolved opponents.');
  notes.push('Schedule list is capped by the existing feed and Matchup Center is not independent roster evidence. Recheck against the complete published bracket and actual player rosters before lock.');
  notes.push('Headroom counts labels only; existing formulas/content and full-season needs must be checked before expanding or writing.');
  return { period: d.period, status: issues.length ? 'ISSUES' : 'PRELIMINARY_ONLY',
    scoringBlocks: blocks.length, scoringColumns: d.scoringColumns, scheduledMatches: d.matches.length,
    knownScheduledTeams: Object.keys(teams).length, unresolvedMatches: unresolved,
    avgSeriesColumns: d.avgLast - d.avgFirst + 1, usedLabelColumns: Object.keys(occupied).length,
    appendableLabelColumns: available, issues: issues, notes: notes };
}
