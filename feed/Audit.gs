/**
 * Weekly audit, auto-sub and handoff (commissioner decisions 2026-12-11).
 *
 * Runs from refreshStats (every 15 min) once a period's lock window has ended (the Monday 12:00 a.m. ET after
 * its last match). For that period it:
 *   1. Checks: every Breaking Point match of the period is finished, the stats fill has nothing left to write
 *      and no issues for the tab, and all 8 lineups have 4 linked starters. Any failure → hold, one Discord
 *      note, retry next run.
 *   2. Auto-sub: a starter who played no maps in the period is swapped for the owner's higher-scoring bench
 *      player who did play (name + score link in the scoring tab), and the owner is told on Discord.
 *      If no bench player played, the starter stays and scores 0.
 *   3. Marks the week Final in Standings 2.0 (column S of the week's first row), re-orders the League table by its
 *      Rank column (Standings.gs), sets the period's Season Setup
 *      status to Complete and the next period's to Active, and points Lineup Center at the next tab.
 *   4. Posts the week's results to Discord, plus roster warnings (more than one AM, or none).
 * Corrections after Final still flow in through the stats fill, and records follow (sheet formulas).
 */

var AUDIT_SINCE = new Date('2026-12-14T00:00:00-05:00');   // first handoff the script runs (Kickoff → Minor 1)
var CDL_DIVISION = 3;                                        // Breaking Point division_id of CDL teams

// Commissioner says "finish the week": run the stats fill, then the audit for real right now, without waiting for Monday 12:00 a.m. ET.
function finishWeekNow() { var r = runStats_(false); logStats_(r); writeStatsReport_(r); var a = auditPeriods_(r, false, true); Logger.log(JSON.stringify(a, null, 1)); return a; }

function previewAudit() { var r = runStats_(true); var a = auditPeriods_(r, true, true); Logger.log(JSON.stringify(a, null, 1)); return a; }

// stats = the result of runStats_ for this run (has states/matches per period). force: preview the current period now.
function auditPeriods_(stats, dryRun, force) {
  var props = PropertiesService.getScriptProperties(), now = new Date(), out = [];
  var periods = seasonPeriods_(), windows = periodWindows_(periods, cachedBp_());
  windows.forEach(function (w) {
    var key = 'finalDone:' + w.periodId;
    if (props.getProperty(key)) return;
    if (!force && (now < w.to || w.to < AUDIT_SINCE)) return;
    if (force && (now < w.from || out.length)) return;
    var r = auditPeriod_(periods, w, stats, dryRun);
    out.push(r);
    if (dryRun) return;
    if (r.ok) {
      props.setProperty(key, new Date().toISOString());
      if (typeof pushQueue_ === 'function') pushQueue_('final',w.periodId,null);
      try { post_(auditMessage_(r), false); } catch (e) { console.error(e); }
      r.subs.forEach(function (s) {
        if (typeof pushQueue_ === 'function') pushQueue_('sub',w.periodId+':'+s.owner+':'+s.out,pushOwners_([s.owner]));
        try { post_('🔁 ' + s.owner + ': ' + s.out + ' played no maps in ' + r.name + ', so ' + s['in'] + ' (bench, ' + s.score + ') was subbed in automatically.',
                    'users', userIds_([{ owner: s.owner }])); } catch (e) { console.error(e); }
      });
    } else {
      var why = r.holds.join(' | '), heldKey = 'auditHeld:' + w.periodId;
      if (props.getProperty(heldKey) !== why) {
        props.setProperty(heldKey, why);
        try { post_('⏸️ ' + r.name + ' is not Final yet. Waiting on:\n' + r.holds.map(function (s) { return '• ' + s; }).join('\n'), false); } catch (e) { console.error(e); }
      }
    }
  });
  return out;
}

function auditPeriod_(periods, w, stats, dryRun) {
  var pid = w.periodId, ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var r = { period: pid, name: w.name || pid, ok: false, holds: [], subs: [], warnings: [], results: [] };
  var sh = ss.getSheetByName(pid);
  if (!sh) { r.holds.push('no scoring tab ' + pid); return r; }
  var matches = (stats.matches || {})[pid] || [], states = (stats.states || {})[pid] || [];
  if (!matches.length) r.holds.push('no Breaking Point matches found for this period');
  matches.forEach(function (m) {
    if (!(m.status === 'complete' || m.status === 'completed' || m.completed_at)) r.holds.push('match ' + m.id + ' not finished on Breaking Point');
  });
  if (states.length < matches.length) r.holds.push((matches.length - states.length) + ' match page(s) unreachable');
  var pending = stats.writes.filter(function (x) { return x.tab === pid; }).length;
  if (pending && dryRun) r.holds.push(pending + ' stat cells still to fill');
  stats.issues.filter(function (s) { return s.indexOf(pid + ':') === 0 || s.indexOf(pid + '!') === 0; })
    .forEach(function (s) { r.holds.push('stats: ' + s); });

  // Who played: every player tag in any map of the period.
  var played = {}, cdl = {};
  states.forEach(function (st) {
    [st.team1, st.team2].forEach(function (t) { if (t && t.division_id === CDL_DIVISION) cdl[String(t.name).toLowerCase()] = 1; });
    (st.games || []).forEach(function (g) { (g.player_stats || []).forEach(function (p) { if (!p.deleted_at) played[statsKey_(p.player_tag)] = 1; }); });
  });

  // Lineups complete + auto-sub.
  var area = sh.getRange(1, 1, 12, 26).getDisplayValues(), forms = sh.getRange(1, 1, 12, 26).getFormulas();
  var summary = lineupSummary_(sh), totals = auditTotals_(sh), rosters = lineupRosters_(ss), owners = 0;
  LINEUP_SLOTS.forEach(function (slot) {
    var owner = String(area[slot.row - 1][slot.col - 1] || '').trim(); if (!owner) return;
    owners++;
    var starters = [1, 2, 3, 4].map(function (i) { return String(area[slot.row - 1 + i][slot.col - 1] || '').trim(); });
    starters.forEach(function (n, i) {
      if (!n) r.holds.push(owner + ': starter ' + (i + 1) + ' is empty');
      else if (!forms[slot.row + i][slot.scoreCol - 1]) r.holds.push(owner + ': ' + n + "'s score cell isn't linked");
    });
    var keys = starters.map(statsKey_);
    var bench = (rosters[owner.toLowerCase()] || []).filter(function (n) { return keys.indexOf(statsKey_(n)) < 0; });
    var used = {};
    starters.forEach(function (n, i) {
      if (!n || played[statsKey_(n)]) return;
      var pick = bench.filter(function (b) { return played[statsKey_(b)] && !used[statsKey_(b)] && summary[statsKey_(b)]; })
        .sort(function (a, b) { return (totals[statsKey_(b)] || 0) - (totals[statsKey_(a)] || 0); })[0];
      if (!pick) { r.warnings.push(owner + ': ' + n + ' played no maps and no bench player did either, so that slot scores 0'); return; }
      used[statsKey_(pick)] = 1;
      r.subs.push({ owner: owner, out: n, 'in': pick, score: (totals[statsKey_(pick)] || 0).toFixed(2), row: slot.row + 1 + i, col: slot.col, scoreCol: slot.scoreCol });
    });
    // Roster rule (2026-12-11): exactly one AM spot, never more than one AM.
    var roster = rosters[owner.toLowerCase()] || [], ams = auditAms_(ss, roster, cdl);
    if (ams.length > 1) r.warnings.push(owner + ' has ' + ams.length + ' AM players (max 1): ' + ams.join(', '));
    if (Object.keys(cdl).length && roster.length && !ams.length) r.warnings.push(owner + ' has no AM player (the AM spot must be filled with an AM)');
  });
  if (owners < 8) r.holds.push('only ' + owners + ' owners in the lineup area');

  // Week rows in Standings 2.0.
  var st2 = ss.getSheetByName('Standings 2.0'), rows = st2.getRange(2, 13, 199, 8).getDisplayValues(), first = null;
  rows.forEach(function (x, i) {
    if (String(x[1]).trim() !== pid) return;
    if (first === null) first = i + 2;
    r.results.push({ owner: x[2], opp: x[3], pts: x[4], against: x[5], result: x[7] });
  });
  if (first === null) r.holds.push('no Standings 2.0 rows for ' + pid);
  if (r.holds.length) return r;
  r.ok = true;
  if (dryRun) return r;

  r.subs.forEach(function (s) {
    sh.getRange(s.row, s.col).setValue(s['in']);
    sh.getRange(s.row, s.scoreCol).setFormula('=' + summary[statsKey_(s['in'])]);
  });
  SpreadsheetApp.flush();
  st2.getRange(first, 19).setValue('Final');
  SpreadsheetApp.flush();
  gradeAfterFinal_(ss, pid);   // Grades.gs: weekly manager grades (for fun), before the handoff repoints Lineup Center
  auditHandoff_(ss, periods, pid);
  SpreadsheetApp.flush();
  try { r.league = rankLeague_(ss); } catch (e) { console.error(e); }   // Standings.gs: League table in Rank order
  r.results = st2.getRange(first, 13, r.results.length, 8).getDisplayValues()
    .map(function (x) { return { owner: x[2], opp: x[3], pts: x[4], against: x[5], result: x[7] }; });
  return r;
}

// Player key → period total (number) from the tab's top summary.
function auditTotals_(sh) {
  var v = sh.getRange(2, 1, 22, 12).getValues(), out = {};
  [2, 5, 8, 11].forEach(function (c) {
    v.forEach(function (row) { var n = String(row[c - 1] || '').trim(); if (n) out[statsKey_(n)] = Number(row[c]) || 0; });
  });
  return out;
}

// AM players on a roster: their pro team (List2.0 B → J) is not a CDL team seen this period.
function auditAms_(ss, roster, cdl) {
  if (!Object.keys(cdl).length) return [];
  var sh = ss.getSheetByName('List2.0'); if (!sh) return [];
  var v = sh.getRange(2, 2, Math.min(sh.getMaxRows() - 1, 999), 9).getDisplayValues(), team = {};
  v.forEach(function (x) { if (x[0]) team[statsKey_(x[0])] = String(x[8] || '').trim().toLowerCase(); });
  return roster.filter(function (n) { var t = team[statsKey_(n)]; return t && !cdl[t]; });
}

// Season Setup: this period Done, the next one Active. Lineup Center: point at the next tab, unlock the banner.
function auditHandoff_(ss, periods, pid) {
  var setup = ss.getSheetByName('Season Setup'), ids = setup.getRange(2, 5, 23, 1).getDisplayValues().map(function (x) { return String(x[0]).trim(); });
  var i = ids.indexOf(pid); if (i < 0) return;
  setup.getRange(2 + i, 8).setValue('Complete');   // the status average2.0's formulas count (Active|Ready|Complete)
  var next = null;
  for (var j = i + 1; j < ids.length; j++) {
    var st = String(setup.getRange(2 + j, 8).getDisplayValue()).trim().toLowerCase();
    if (ids[j] && st !== 'draft') { next = ids[j]; setup.getRange(2 + j, 8).setValue('Active'); break; }
  }
  if (!next) return;
  var name = (periods.filter(function (p) { return p.id === next; })[0] || {}).name || next;
  var lc = ss.getSheetByName('Lineup Center'); if (!lc) return;
  var rng = lc.getRange(1, 1, Math.min(lc.getMaxRows(), 80), Math.min(lc.getMaxColumns(), 20)), f = rng.getFormulas();
  var esc = pid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  var quoted = new RegExp("'" + esc + "'!", 'g'), bare = new RegExp("(^|[^A-Za-z0-9_.'])" + esc + '!', 'g');
  for (var r = 0; r < f.length; r++) for (var c = 0; c < f[r].length; c++) {
    if (!f[r][c]) continue;
    var nf = f[r][c].replace(quoted, "'" + next + "'!").replace(bare, "$1'" + next + "'!");
    if (nf !== f[r][c]) lc.getRange(r + 1, c + 1).setFormula(nf);
  }
  lc.getRange('A5').setValue('Lineups open for ' + name + ' until its first match');
  lc.createTextFinder('🔒 .* starters').useRegularExpression(true).matchEntireCell(true).replaceAllWith('🔒 ' + name + ' starters');
}

function auditMessage_(r) {
  var seen = {}, lines = ['✅ **' + r.name + ' is Final.**'];
  r.results.forEach(function (x) {
    if (seen[x.owner] || !x.owner) return; seen[x.owner] = seen[x.opp] = 1;
    var win = x.result === 'W' ? x.owner : x.result === 'L' ? x.opp : null;
    lines.push(x.owner + ' ' + x.pts + ' – ' + x.against + ' ' + x.opp + (win ? '  → ' + win + ' wins' : x.result === 'T' ? '  → tie' : ''));
  });
  if (r.subs.length) lines.push('', 'Auto-subs: ' + r.subs.map(function (s) { return s.owner + ' ' + s.out + ' → ' + s['in']; }).join(', '));
  if (r.warnings.length) lines.push('', '⚠️ ' + r.warnings.join('\n⚠️ '));
  return lines.join('\n');
}
