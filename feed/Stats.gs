/**
 * Map stats from Breaking Point typed straight into each period's scoring tab (commissioner approved 2026-12-11),
 * so nobody (and no AI) copies numbers by hand. The tab's own formulas still do all the scoring.
 *
 * What it writes, and nothing else: in each team's Hardpoint / S&D / Hijack section, per map block,
 *   K, D and the third stat (hill time for HP, plants + defuses for S&D, data for Hijack) on each player's row,
 *   and on the section's header row: the map name, the map count (HP / Hijack) or the rounds played (S&D), the opponent code
 *   (first map of a series, only if empty) and the opponent logo (only if empty).
 * It never writes over a formula. A blank cell and 0 count as the same, so hand-entered blanks stay blank.
 *
 * Layout it relies on (checked on min1.1, 2026-12-11): a section header has "HP", "SnD" or "HJ" in column D and its
 * players in column B on the rows below. Map block k (0–14) has its points column at M + 5k (15–23: see statsPts_): K = points − 3,
 * D = points − 2, third stat = points − 1, opponent code = points − 4. A team's series s (in date order within the
 * period) uses blocks 2s and 2s + 1. A best-of-7 grand final uses the area on the right (points columns CO, CT, CY).
 *
 * Players Breaking Point lists that have no row in the tab are reported, never guessed. Each run's report is written
 * to the "Stats Fill" tab (approved 2026-12-11). Matches come from sndMatches_() (SnD.gs), periods from Periods.gs.
 *
 * previewStats() logs what would change and writes nothing. refreshStats() writes. setupStats() runs it every 15 min.
 */

var STATS_TAB = 'Stats Fill';
var STATS_MODES = { 1: 'HP', 2: 'SnD', 7: 'HJ' };
var STATS_THIRD = { 1: function (p) { return p.hill_time; },
                    2: function (p) { return (p.plant_count || 0) + (p.defuse_count || 0); },
                    7: function (p) { return p.data_count; } };
var STATS_MAIN_FIRST_PTS = 13;   // column M
var STATS_MAIN_BLOCKS = 15;      // map blocks 0–14 sit side by side from column M (points columns M, R, … CE)
var STATS_OV_FIRST_PTS = 110;    // overflow blocks 15–23 start at column DB; block 15's points column is DF
var STATS_BLOCKS_MAX = 24;       // 12 best-of-5 series per team (a long losers-bracket run can reach 9)
var STATS_MAX_SERIES = STATS_BLOCKS_MAX / 2;
var STATS_GF_PTS = [93, 98, 103]; // CO, CT, CY
var STATS_MAX_COLS = 160;

// Points column of map block k. Blocks 0–14 are the original layout; 15+ sit to the right of the grand-final area.
function statsPts_(k, lay) {
  if (lay && lay.bo7Ordered && k === 15) return 88; // CJ, the second block of series 8
  return k < STATS_MAIN_BLOCKS ? STATS_MAIN_FIRST_PTS + 5 * k : STATS_OV_FIRST_PTS + 5 * (k - STATS_MAIN_BLOCKS);
}
function statsGfPts_(lay) { return lay && lay.bo7Ordered ? [98, 103, 108] : STATS_GF_PTS; }
function statsBo7Ordered_(vals) {
  return /BEST OF 7.*GRAND FINAL/i.test(String((vals[24] || [])[94] || '')); // title moved CL → CQ
}

// Corrections to an already-Final period: a filled K/D/third-stat cell whose value Breaking Point has since changed.
function statsAlertChanges_(r) {
  var props = PropertiesService.getScriptProperties(), by = {};
  r.writes.forEach(function (w) {
    if (!props.getProperty('finalDone:' + w.tab) || w.formula || w.val === '' || w.old === '' || w.old == null || typeof w.old === 'string' && w.old.charAt(0) === '=') return;
    if (isNaN(Number(w.old)) || Number(w.old) === 0 || Number(w.old) === Number(w.val)) return;
    if (/opponent|logo|count|cleared|removed/.test(w.why)) return;
    (by[w.tab] = by[w.tab] || []).push(w.why + ': ' + w.old + ' → ' + w.val);
  });
  Object.keys(by).forEach(function (tab) {
    var l = by[tab];
    post_('✏️ **Breaking Point corrected ' + l.length + ' stat' + (l.length === 1 ? '' : 's') + ' in ' + tab + ' after it went Final.** The sheet and site already have the new numbers; results follow the formulas.\n' +
      l.slice(0, 8).map(function (x) { return '• ' + x; }).join('\n') + (l.length > 8 ? '\n…and ' + (l.length - 8) + ' more' : ''), false);
  });
}

function previewStats() { var r = runStats_(true); logStats_(r); return r.writes.length; }
function refreshStats() {
  var guard = LockService.getScriptLock();
  if (!guard.tryLock(5000)) return 0;
  try {
    // Lineups first (LineupLock.gs): a period that just locked gets its starters before any stats land.
    try { if (typeof lineupLock_ === 'function') lineupLock_(false); } catch (e) { console.error('lineup lock: ' + e); }
    var r = runStats_(false); logStats_(r); writeStatsReport_(r);
    // A number Breaking Point changed after the week went Final: tell Discord (no ping). The sheet already took the new number.
    try { statsAlertChanges_(r); } catch (e) { console.error('change alert: ' + e); }
    // average2.0 (AverageFill.gs): add series columns + per-player formulas for series that have started.
    var avgWrites = 0;
    try { if (typeof averageFill_ === 'function') { var avg = averageFill_(false, r); avgWrites = avg.writes.length + avg.colors.length; } } catch (e) { console.error('average2.0: ' + e); }
    // Weekly audit (Audit.gs): Final + handoff once a period's window has ended.
    try { if (typeof auditPeriods_ === 'function') auditPeriods_(r, false); } catch (e) { console.error('audit: ' + e); }
    // New scores in the sheet → rebuild the site feed now (Code.gs), so the next visitor gets them instantly.
    try { if ((r.writes.length || (r.mapLabels || []).length || avgWrites) && typeof warmFeed_ === 'function') warmFeed_(); } catch (e) { console.error('feed warm: ' + e); }
    return r.writes.length; } finally { guard.releaseLock(); }
}
function setupStats() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'refreshStats') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('refreshStats').timeBased().everyMinutes(15).create();
}
function stopStats() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'refreshStats') ScriptApp.deleteTrigger(t); });
}

function logStats_(r) {
  Logger.log(r.summary);
  r.writes.slice(0, 60).forEach(function (w) { Logger.log(w.tab + '!' + a1_(w.row, w.col) + ': ' + JSON.stringify(w.old) + ' → ' + JSON.stringify(w.val) + '  (' + w.why + ')'); });
  r.issues.slice(0, 40).forEach(function (s) { Logger.log('ISSUE ' + s); });
  (r.mapLabelIssues || []).slice(0, 60).forEach(function (s) { Logger.log('MAP LABEL ISSUE ' + s); });
}

function runStats_(dryRun, onlyPeriod) {
  var out = { writes: [], issues: [], summary: '', states: {}, matches: {}, mapLabels: [], mapColors: [], mapLabelIssues: [] };
  var periods;
  try { periods = seasonPeriods_(); } catch (e) { out.summary = 'Season Setup unreadable: ' + e; return out; }
  var list = sndMatches_(periods);
  if (!list) { out.summary = 'Breaking Point match list unreachable; nothing written.'; return out; }
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var logoRows = statsLogoRows_(ss);
  var byPeriod = {};
  list.forEach(function (m) { var id = periodForMatch_(periods, m.event_id, m.datetime); if (id) (byPeriod[id] = byPeriod[id] || []).push(m); });
  var now = Date.now(), fetched = 0;
  Object.keys(byPeriod).forEach(function (pid) {
    var sh = ss.getSheetByName(pid);
    if (!sh) { out.issues.push(pid + ': no scoring tab with that name'); return; }
    // Only periods with a match in the last 10 days (corrections after Final still apply in that window).
    var recent = byPeriod[pid].some(function (m) { return now - new Date(m.datetime).getTime() < 10 * 86400000; });
    if (onlyPeriod ? pid !== onlyPeriod : !recent) return;
    var lay = statsLayout_(sh);
    // One bounded formatting read, not one request per map. A read failure
    // leaves color comparison unknown; the batch still applies desired colors.
    var lastHeader = 0;
    lay.teams.forEach(function (team) {
      Object.keys(team.sections).forEach(function (mode) {
        lastHeader = Math.max(lastHeader, team.sections[mode].header);
      });
    });
    if (lastHeader) try { lay.mapBackgrounds = sh.getRange(1, 1, lastHeader, lay.nc).getBackgrounds(); }
    catch (e) { console.error('map color read: ' + e); }
    var states = [];
    byPeriod[pid].sort(function (a, b) { return new Date(a.datetime) - new Date(b.datetime); }).forEach(function (m) {
      fetched++; var st = sndMatchState_(String(m.id));
      if (st) states.push(st); else out.issues.push(pid + ': match ' + m.id + ' page unreachable (kept as is)');
    });
    out.states[pid] = states; out.matches[pid] = byPeriod[pid];
    if (!dryRun) { try { statsDividers_(sh, lay); } catch (e) { console.error('dividers: ' + e); } }
    var labelPlan = { writes: [], colors: [], issues: [] };
    statsFillTab_(pid, lay, states, logoRows, out, labelPlan);
    // A missing match page or uncertain block makes subsequent series slots ambiguous.
    if (states.length !== byPeriod[pid].length || labelPlan.issues.some(function (v) { return /ambiguous team-block/.test(v); }) || out.issues.some(function (v) { return v.indexOf(pid + ':') === 0; })) {
      out.mapLabelIssues.push(pid + ': map names skipped due to incomplete match/slot mapping.');
    } else {
      out.mapLabels = out.mapLabels.concat(labelPlan.writes);
      out.mapColors = out.mapColors.concat(labelPlan.colors);
      out.mapLabelIssues = out.mapLabelIssues.concat(labelPlan.issues);
    }
    statsStrayLogos_(pid, lay, out);
    if (!dryRun) {
      statsApply_(sh, out.writes.filter(function (w) { return w.tab === pid; }));
      try {
        statsApply_(sh, out.mapLabels.filter(function (w) { return w.tab === pid; }));
        statsApplyMapColors_(sh, out.mapColors.filter(function (w) { return w.tab === pid; }));
      }
      catch (e) { out.mapLabelIssues.push(pid + ': map label write failed: ' + e); }
    }
  });
  out.summary = (dryRun ? 'PREVIEW ' : '') + out.writes.length + ' cells to change · ' + out.issues.length + ' issues · ' +
    fetched + ' match pages read · ' + out.mapLabels.length + ' map labels · ' + out.mapColors.length + ' map colors · ' + out.mapLabelIssues.length + ' map label issues';
  return out;
}

// Bold orange line after every series (right edge of the series' second map block: columns R, AB, AL, AV, BF, BP, BZ) down
// the team blocks, so it is obvious where one matchup ends. Drawn once per tab (Script property dividers:<tab>).
function statsDividers_(sh, lay) {
  var props = PropertiesService.getScriptProperties(), key = 'dividersBo7v2:' + sh.getName() + ':' + !!lay.bo7Ordered;
  if (props.getProperty(key)) return;
  var last = Math.min(377, sh.getMaxRows());
  for (var k = 0; k < STATS_MAX_SERIES; k++) {
    var dc = statsPts_(2 * k + 1, lay);
    if (dc > sh.getMaxColumns()) break;
    sh.getRange(26, dc, last - 25, 1).setBorder(null, null, null, true, null, null, '#ff991a', SpreadsheetApp.BorderStyle.SOLID_THICK);
  }
  var end = statsGfPts_(lay)[2];
  if (end <= sh.getMaxColumns()) sh.getRange(26, end, last - 25, 1).setBorder(null, null, null, true, null, null, '#ff991a', SpreadsheetApp.BorderStyle.SOLID_THICK);
  props.setProperty(key, '1');
}

// Reads the whole tab once: values + formulas, sections and team blocks.
function statsLayout_(sh) {
  var nr = sh.getMaxRows(), nc = Math.min(sh.getMaxColumns(), STATS_MAX_COLS);
  var rng = sh.getRange(1, 1, nr, nc), vals = rng.getValues(), forms = rng.getFormulas();
  var teams = [], cur = null;
  for (var r = 0; r < nr; r++) {
    var mode = String(vals[r][3] || '').trim();
    if (mode !== 'HP' && mode !== 'SnD' && mode !== 'HJ') continue;
    if (mode === 'HP' || !cur) { cur = { sections: {}, names: {} }; teams.push(cur); }
    var players = [];
    for (var i = r + 1; i < Math.min(nr, r + 8); i++) {
      var nm = String(vals[i][1] || '').trim();
      if (!nm) break;
      players.push({ row: i + 1, key: statsKey_(nm) });
      cur.names[statsKey_(nm)] = 1;
    }
    cur.sections[mode] = { header: r + 1, players: players };
  }
  return { vals: vals, forms: forms, teams: teams, nc: nc, bo7Ordered: statsBo7Ordered_(vals) };
}

function statsKey_(name) {
  var t = String(name || '').trim();
  var a = (typeof SND_ALIASES !== 'undefined' && SND_ALIASES[t.toLowerCase()]) || t;
  return a.toLowerCase();
}

// Season Setup A29:A60 (pro team name) → row number, for the opponent logo formula.
function statsLogoRows_(ss) {
  var sh = ss.getSheetByName('Season Setup'), out = {};
  if (!sh) return out;
  sh.getRange(29, 1, 32, 1).getDisplayValues().forEach(function (r, i) { if (r[0]) out[String(r[0]).trim().toLowerCase()] = 29 + i; });
  return out;
}

function statsFillTab_(pid, lay, states, logoRows, out, labels) {
  var seriesNo = {}, matchNo = {}, grandFinalSeen = {};   // team index → series count so far (date order)
  states.forEach(function (st) {
    var names = {}; names[st.team_1_id] = st.team1 || {}; names[st.team_2_id] = st.team2 || {};
    // Which team block belongs to each Breaking Point team: most of its players' names are in that block.
    var blockOf = {}, ambiguousBlock = false;
    [st.team_1_id, st.team_2_id].forEach(function (tid) {
      var votes = {};
      (st.games || []).forEach(function (g) { (g.player_stats || []).forEach(function (p) {
        if (p.team_id !== tid || p.deleted_at) return;
        lay.teams.forEach(function (t, i) { if (t.names[statsKey_(p.player_tag)]) votes[i] = (votes[i] || 0) + 1; });
      }); });
      var best = null; Object.keys(votes).forEach(function (i) { if (best === null || votes[i] > votes[best]) best = i; });
      if (best === null) out.issues.push(pid + ': ' + (names[tid].name || tid) + ' has no team block in this tab (match ' + st.id + ')');
      else {
        blockOf[tid] = Number(best);
        if (Object.keys(votes).filter(function (i) { return votes[i] === votes[best]; }).length > 1) ambiguousBlock = true;
      }
    });
    if (blockOf[st.team_1_id] != null && blockOf[st.team_1_id] === blockOf[st.team_2_id]) ambiguousBlock = true;
    if (labels && ambiguousBlock) labels.issues.push(pid + ': match ' + st.id + ' has ambiguous team-block mapping; no map labels for this match.');
    var bo7 = Number(st.best_of) === 7;
    [st.team_1_id, st.team_2_id].forEach(function (tid) {
      var ti = blockOf[tid]; if (ti == null) return;
      var team = lay.teams[ti], opp = names[tid === st.team_1_id ? st.team_2_id : st.team_1_id] || {};
      var s = bo7 ? null : (seriesNo[ti] = (seriesNo[ti] == null ? 0 : seriesNo[ti] + 1));
      if (bo7 && grandFinalSeen[ti]) { out.issues.push(pid + ': multiple BO7 series for team block ' + ti + '; match ' + st.id + ' requires another BO7 block'); return; }
      if (bo7) grandFinalSeen[ti] = true;
      var chronological = matchNo[ti] = (matchNo[ti] == null ? 0 : matchNo[ti] + 1);
      // Series result per team block (average2.0 Win/Loss columns read this). Only finished series with a winner.
      if ((bo7 || s < STATS_MAX_SERIES) && /^(complete|completed)$/.test(String(st.status || '').toLowerCase()) && st.winner_id != null) {
        out.results = out.results || {};
        (out.results[pid] = out.results[pid] || []).push({ team: ti, series: chronological, won: String(st.winner_id) === String(tid), match: st.id });
      }
      if (!bo7 && s >= STATS_MAX_SERIES) { out.issues.push(pid + ': ' + (names[tid].name || tid) + ' has more than ' + STATS_MAX_SERIES + ' series; match ' + st.id + ' NOT FILLED - needs more map blocks'); return; }
      var occ = {};
      (st.games || []).slice().sort(function (a, b) { return a.game_num - b.game_num; }).forEach(function (g) {
        var mode = STATS_MODES[g.mode_id]; if (!mode) return;
        var j = occ[mode] = (occ[mode] == null ? 0 : occ[mode] + 1);
        var sec = team.sections[mode]; if (!sec) return;
        var pts = bo7 ? statsGfPts_(lay)[j] : statsPts_(2 * s + j, lay);
        if (!pts || (!bo7 && j > 1) || pts > lay.nc) { out.issues.push(pid + ': NO COLUMN for ' + mode + ' map ' + g.game_num + ' of match ' + st.id + (pts > lay.nc ? ' (tab has no map block ' + (2 * s + j) + ' yet - add the extra blocks)' : '') + ' - not filled'); return; }
        var stats = (g.player_stats || []).filter(function (p) { return !p.deleted_at && p.team_id === tid; });
        var all = (g.player_stats || []).filter(function (p) { return !p.deleted_at; });
        var ready = all.length >= 8 && all.every(function (p) { return p.kills != null && p.deaths != null; }) &&
          (g.mode_id !== 2 || all.every(function (p) { return p.plant_count != null && p.defuse_count != null; }));
        if (!ready || g.winner_id == null) return;   // map still being played or not fully posted: next run
        var why = st.id + ' ' + mode + ' map ' + g.game_num;
        // Header: map count / rounds, opponent code (first map of the series), opponent logo.
        var rounds = g.mode_id === 2 ? (stats.filter(function (p) { return p.snd_rounds != null; })[0] || {}).snd_rounds : 1;
        statsSet_(pid, lay, sec.header, pts, rounds, why + ' count', out);
        var code = (typeof SND_CODES !== 'undefined' && SND_CODES[opp.name]) || opp.name_short || '';
        var lr = logoRows[String(opp.name || '').toLowerCase()];
        if (labels && !ambiguousBlock) statsMapLabel_(pid, lay, sec.header, pts, g, why, labels, lr, tid, [st.team_1_id, st.team_2_id]);
        if (j === 0 && code) statsSet_(pid, lay, sec.header, pts - 4, code, why + ' opponent', out, true);
        if (lr) statsSet_(pid, lay, sec.header, pts - 1, "='Season Setup'!$B$" + lr, why + ' logo', out, true, true);
        var seen = {};
        stats.forEach(function (p) {
          var k = statsKey_(p.player_tag), pr = sec.players.filter(function (x) { return x.key === k; })[0];
          if (!pr) { out.issues.push(pid + ': ' + p.player_tag + ' (' + (names[tid].name || '') + ') has no row — ' + why); return; }
          seen[k] = 1;
          statsSet_(pid, lay, pr.row, pts - 3, p.kills, why + ' ' + p.player_tag + ' K', out);
          statsSet_(pid, lay, pr.row, pts - 2, p.deaths, why + ' ' + p.player_tag + ' D', out);
          statsSet_(pid, lay, pr.row, pts - 1, STATS_THIRD[g.mode_id](p), why + ' ' + p.player_tag + ' 3rd', out);
        });
      });
      // A finished series (best of 5: HP, SnD, HJ, HP, SnD) must have nothing in map slots Breaking Point never played:
      // a hand or ChatGPT entry there would be counted twice. Once the series is complete, clear those slots (raw cells only,
      // never formulas) and say so in the report.
      var done = st.status === 'complete' || st.status === 'completed' || !!st.completed_at;
      if (!bo7 && done) Object.keys(team.sections).forEach(function (mode) {
        var sec = team.sections[mode];
        for (var jj = (occ[mode] == null ? 0 : occ[mode] + 1); jj <= 1; jj++) {
          var pc = statsPts_(2 * s + jj, lay);
          var cells = [];
          sec.players.forEach(function (x) {
            [pc - 3, pc - 2, pc - 1].forEach(function (c) { cells.push([x.row, c]); });
          });
          cells.push([sec.header, pc]);   // the map count / rounds
          cells.forEach(function (rc) {
            var v = lay.vals[rc[0] - 1][rc[1] - 1];
            if (rc[1] > lay.nc || v === '' || v == null || lay.forms[rc[0] - 1][rc[1] - 1]) return;
            out.writes.push({ tab: pid, row: rc[0], col: rc[1], old: v, val: '', formula: false, why: 'cleared: ' + (names[tid].name || tid) + ' ' + mode + ' map ' + (jj + 1) + ' of match ' + st.id + ' was not played' });
            lay.vals[rc[0] - 1][rc[1] - 1] = '';
          });
        }
      });
    });
  });
}

// Presentation only: the cell over deaths (points minus 2) lies between the
// down arrow / BO7 map marker and the opponent logo. Never touch player rows,
// formulas, numeric values, or different existing text.
function statsMapName_(g) {
  // BP embeds its joined map record as "maps" (plural), with map_id
  // on the game. Retain the older singular shapes for compatibility.
  var names = [g.map_name, g.mapName], bad = false;
  function addMap_(m) {
    if (m == null) return;
    if (typeof m === 'string') { names.push(m); return; }
    if (Array.isArray(m)) {
      var matches = m.filter(function (v) {
        return v && typeof v === 'object' && g.map_id != null &&
          String(v.id != null ? v.id : v.map_id) === String(g.map_id);
      });
      if (matches.length === 1) addMap_(matches[0]);
      else if (!matches.length && m.length === 1) addMap_(m[0]);
      else if (m.length) bad = true;
      return;
    }
    if (typeof m !== 'object') return;
    var id = m.id != null ? m.id : m.map_id;
    if (id != null && g.map_id != null && String(id) !== String(g.map_id)) { bad = true; return; }
    names.push(m.name, m.map_name, m.mapName, m.display_name, m.title);
  }
  addMap_(g.map);
  addMap_(g.maps);
  names = names.filter(function (n) { return typeof n === 'string' && n.trim(); })
    .map(function (n) { return n.trim(); });
  if (bad || !names.length || names.some(function (n) { return n.toLowerCase() !== names[0].toLowerCase(); })) return '';
  var name = names[0];
  return /^[A-Za-z][A-Za-z0-9 .’'&()-]{1,59}$/.test(name) && !/^(unknown|tbd|n\/a|map)$/i.test(name) ? name : '';
}
function statsMapLabel_(pid, lay, row, pts, g, why, plan, logoRow, teamId, teamIds) {
  var r = row - 1, c = pts - 3; // zero-indexed points minus two
  var marker = String(lay.vals[r][c - 1] || '').trim();
  var old = lay.vals[r][c], form = lay.forms[r][c], name = statsMapName_(g);
  var where = pid + '!' + a1_(row, c + 1) + ' (' + why + ')';
  if (!name) {
    plan.issues.push(where + ': no unambiguous map name from BP; game fields: ' + Object.keys(g).join(',') + '; map_id=' + String(g.map_id) + '; maps=' + String(JSON.stringify(g.maps)).slice(0, 350));
    return;
  }
  var sameName = String(old).trim() === name && !form;
  // Some played HJ blocks lack the decorative arrow (verified at T129, T173,
  // T305 in Kickoff). A missing marker is safe only on a recognized HJ header
  // with a typed opponent code, one played map and an existing formula for
  // the exact opponent logo independently resolved from the BP team.
  var missingHjMarker = !marker && !lay.forms[r][c - 1] &&
    Number(g.mode_id) === 7 && lay.vals[r][3] === 'HJ' &&
    /^[A-Z0-9]{2,6}$/i.test(String(lay.vals[r][c - 2] || '').trim()) &&
    Number(lay.vals[r][c + 2]) === 1 && logoRow &&
    lay.forms[r][c + 1] === "='Season Setup'!$B$" + logoRow;
  if ((!/^(↓|(?:HP|SnD|S&D|HJ|Hijack|Hardpoint|Search and Destroy)\s*[·•-]\s*Map\s*\d+)$/i.test(marker) && !missingHjMarker) ||
      form || (!sameName && old != null && old !== '' && String(old).trim().toLowerCase() !== 'a')) {
    plan.issues.push(where + ': destination not a verified empty/placeholder header; left unchanged.');
    return;
  }
  if (!sameName) plan.writes.push({tab: pid, row: row, col: c + 1, old: old, val: name, formula: false, why: why + ' map name'});
  if (!plan.colors) return;
  if (g.winner_id == null || teamId == null || !teamIds ||
      !teamIds.some(function (id) { return String(id) === String(g.winner_id); }) ||
      !teamIds.some(function (id) { return String(id) === String(teamId); })) {
    plan.issues.push(where + ': no verified map winner; color left unchanged.');
    return;
  }
  // Match average2.0's existing light green/red color palette; map result,
  // not series result. Never touch the surrounding cells.
  var hex = String(g.winner_id) === String(teamId) ? '#d9ead3' : '#f4cccc';
  var bg = lay.mapBackgrounds && lay.mapBackgrounds[r] && lay.mapBackgrounds[r][c];
  if (String(bg || '').toLowerCase() !== hex)
    plan.colors.push({tab:pid,row:row,col:c+1,old:old,hex:hex});
}
function statsApplyMapColors_(sh, colors) {
  ['#d9ead3','#f4cccc'].forEach(function (hex) {
    var cells = colors.filter(function (w) { return w.hex === hex; }).map(function (w) { return a1_(w.row,w.col); });
    if (cells.length) sh.getRangeList(cells).setBackground(hex);
  });
}

// Explicit Kickoff presentation-only backfill. Reuses the same source/slot
// mapping as live ingestion but refuses to write if the scoring audit would
// change ANY raw data, the BO7 repair is not present, or labels are ambiguous.
function previewKickoffMapNames() { return kickoffMapNames_(true); }
function fillKickoffMapNames() { return kickoffMapNames_(false); }
function kickoffMapNames_(dryRun) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw Error('Stats running; retry after they finish.');
  try {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
    var sh = ss.getSheetByName('min1.1');
    if (!sh || sh.getSheetId() !== 2095002696 || !statsLayout_(sh).bo7Ordered) throw Error('Verify the Kickoff BO7 repair before adding labels.');
    var r = runStats_(true, 'min1.1'), states = r.states['min1.1'] || [], matches = r.matches['min1.1'] || [];
    logStats_(r);
    if (!states.length || states.length !== matches.length ||
        !states.some(function (s) { return String(s.id) === '358270' && s.winner_id != null; }) ||
        r.writes.length || r.issues.length || r.mapLabelIssues.length) throw Error('Kickoff map label verification failed. No labels written; inspect log.');
    r.mapLabels.slice(0, 12).forEach(function (w) { Logger.log(w.tab + '!' + a1_(w.row,w.col) + ': ' + w.val); });
    Logger.log((dryRun ? 'PREVIEW: ' : 'APPLY: ') + r.mapLabels.length + ' map-name headers, ' + r.mapColors.length + ' map-result backgrounds; no scoring edits.');
    if (!dryRun) {
      // Recheck all destination cells before writing any.
      var lay = statsLayout_(sh);
      r.mapLabels.concat(r.mapColors).forEach(function (w) {
        if (lay.forms[w.row-1][w.col-1] || lay.vals[w.row-1][w.col-1] !== w.old) throw Error('Header changed; rerun preview.');
      });
      statsApply_(sh, r.mapLabels);
      statsApplyMapColors_(sh, r.mapColors);
    }
    return {period:'min1.1', labels:r.mapLabels.length, colors:r.mapColors.length, preview:dryRun};
  } finally { lock.releaseLock(); }
}

// The script only writes an opponent logo together with that map's count / rounds. So a logo in a map block whose count
// cell and player cells are all empty (a map that was never played, or one a hand / ChatGPT entry put in the wrong slot)
// is a stray: remove it. Runs after the fill and the unplayed-map clearing, on every tab the run reads.
function statsStrayLogos_(pid, lay, out) {
  var empty = function (r, c) { var v = lay.vals[r - 1][c - 1]; return (v === '' || v == null) && !lay.forms[r - 1][c - 1]; };
  lay.teams.forEach(function (team) {
    Object.keys(team.sections).forEach(function (mode) {
      var sec = team.sections[mode];
      for (var k = 0; k < STATS_BLOCKS_MAX; k++) {
        var pts = statsPts_(k, lay);
        if (pts > lay.nc) break;
        var f = lay.forms[sec.header - 1][pts - 2];
        if (!f || !/Season Setup'!\$?B\$?\d+/.test(f)) continue;
        if (!empty(sec.header, pts)) continue;
        var played = sec.players.some(function (x) { return !empty(x.row, pts - 3) || !empty(x.row, pts - 2) || !empty(x.row, pts - 1); });
        if (played) continue;
        out.writes.push({ tab: pid, row: sec.header, col: pts - 1, old: f, val: '', formula: false, why: 'removed stray logo: ' + mode + ' map block ' + (k + 1) + ' has no map played' });
        lay.forms[sec.header - 1][pts - 2] = ''; lay.vals[sec.header - 1][pts - 2] = '';
      }
    });
  });
}

// Queue one cell. onlyIfEmpty: never replace what's there. Never writes over a formula unless it is a logo cell that is empty.
function statsSet_(pid, lay, row, col, val, why, out, onlyIfEmpty, isFormula) {
  if (val == null || col < 1 || col > lay.nc) return;
  var r = row - 1, c = col - 1, form = lay.forms[r][c], old = lay.vals[r][c];
  if (isFormula) { if (form || (old !== '' && old != null)) return; }
  else {
    if (form) return;
    if (onlyIfEmpty && old !== '' && old != null) return;
    var same = String(old) === String(val) || ((old === '' || old == null) && Number(val) === 0);
    if (same) return;
  }
  out.writes.push({ tab: pid, row: row, col: col, old: form || old, val: val, formula: !!isFormula, why: why });
  if (isFormula) lay.forms[r][c] = val; else lay.vals[r][c] = val;
}

function statsApply_(sh, writes) {
  writes.forEach(function (w) {
    var cell = sh.getRange(w.row, w.col);
    if (w.formula) cell.setFormula(w.val); else cell.setValue(w.val);
  });
}

function writeStatsReport_(r) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var sh = ss.getSheetByName(STATS_TAB) || ss.insertSheet(STATS_TAB);
  var now = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd HH:mm') + ' ET';
  var rows = [['Last run (ET)', now], ['Result', r.summary], ['', ''], ['Issues (need a person)', '']]
    .concat(r.issues.slice(0, 200).map(function (s) { return ['', s]; }))
    .concat([['', ''], ['Cells changed this run', '']])
    .concat(r.writes.slice(0, 300).map(function (w) { return [w.tab + '!' + a1_(w.row, w.col), JSON.stringify(w.old) + ' → ' + JSON.stringify(w.val) + ' (' + w.why + ')']; }));
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange('A1:A4').setFontWeight('bold');
}

function a1_(row, col) {
  var s = ''; for (var c = col; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s;
  return s + row;
}

// Commissioner-requested one-time Kickoff repair. Move the existing second KOI/Paris
// BO5 block, not its raw numbers. Sheets moves the dependent formula references with
// the columns. No scoring inputs, published result, lineup, or trigger is edited here.
function previewKickoffBo7Repair() { return kickoffBo7Repair_(true); }
function repairKickoffBo7() { return kickoffBo7Repair_(false); }
function kickoffTemplateLogo_(value, row, col, logoRows) {
  return col === 88 && logoRows[row] === true &&
    value != null && typeof value === 'object' &&
    value.valueType === SpreadsheetApp.ValueType.IMAGE;
}
function kickoffBo7Repair_(dryRun) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error('Stats are running; retry after they finish.');
  try {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
    var sh = ss.getSheetByName('min1.1');
    if (!sh || sh.getSheetId() !== 2095002696) throw new Error('Unexpected Kickoff sheet; no repair performed.');
    var lay = statsLayout_(sh);
    var oldLayout = !lay.bo7Ordered && /BEST OF 7.*GRAND FINAL/i.test(String(lay.vals[24][89]));
    if (!oldLayout && !lay.bo7Ordered) throw new Error('Unrecognized BO7 layout; no repair performed.');
    var stats = runStats_(true), matches = stats.states['min1.1'] || [];
    var final = matches.filter(function (m) { return String(m.id) === '358270' && Number(m.best_of) === 7; })[0];
    var semi = matches.filter(function (m) { return String(m.id) === '358269'; })[0];
    if (!final || !semi || final.winner_id == null || semi.winner_id == null ||
        stats.issues.some(function (v) { return v.indexOf('min1.1:') === 0; }) ||
        stats.writes.some(function (w) { return w.tab === 'min1.1'; })) {
      throw new Error('Kickoff source verification failed or stats updates are pending. Run previewStats and resolve those first.');
    }
    // The reserved CF:CJ map block was excluded from every aggregate on the old layout.
    // Refuse to hide it if somebody has placed any map inputs or other non-template data in it.
    if (oldLayout) {
      var logoRows = {};
      lay.teams.forEach(function (team) {
        Object.keys(team.sections).forEach(function (mode) {
          logoRows[team.sections[mode].header - 1] = true;
        });
      });
      var templateImages = 0;
      for (var r = 0; r < lay.vals.length; r++) for (var c = 83; c < 88; c++) {
        var v = lay.vals[r][c], f = lay.forms[r][c];
        // Sheets getValues() returns a CellImage object even when the Sheets API
        // exposes no scalar value. Only the team's decorative logo in CJ, one row
        // above a known mode header, is safe to move/hide with this unused template.
        if (kickoffTemplateLogo_(v, r+1, c+1, logoRows)) { templateImages++; continue; }
        if (!f && v !== '' && v != null && v !== '↓') throw new Error('CF:CJ has live data at ' + a1_(r+1,c+1) + '; no columns moved.');
      }
      Logger.log('Unused template verified (' + templateImages + ' decorative team logos; no raw map data).');
      // Ensure the exact known overflow map counts and aggregate references still exist.
      if (Number(lay.vals[114][109]) !== 1 || Number(lay.vals[121][109]) !== 10 ||
          !/\bDF115\b/.test(lay.forms[115][2]) ||
          !/\bDC116\b/.test(lay.forms[115][3])) throw new Error('Unexpected Paris layout; no columns moved.');
    }
    if (dryRun) {
      Logger.log('Verified BP matches 358269 and 358270. ' + (oldLayout ? 'Move DB:DF before CF; hide unused CK:CO; rebuild final series.' : 'Layout already ordered; rebuild final series if needed.'));
      var preview = averageFill_(true, stats); logAverage_(preview);
      if (preview.issues.length) throw new Error('Average preview has issues; inspect execution log before repair.');
      return { ordered: lay.bo7Ordered, pendingAverageWrites: preview.writes.length };
    }
    if (oldLayout) {
      var snapshot = function () {
        // Name/official score cells, all named players, rather than formatted logos.
        return sh.getRange(2, 1, 22, 12).getValues().map(function (row) {
          return [1,4,7,10].map(function (i) { return [String(row[i] || ''), typeof row[i+1] === 'number' ? row[i+1] : String(row[i+1] || '')]; });
        });
      };
      var before = snapshot();
      sh.moveColumns(sh.getRange('DB:DF'), 84); // old overflow slot → CF:CJ, before the BO7
      SpreadsheetApp.flush();
      var after = snapshot(), moved = statsLayout_(sh);
      var unchanged = before.every(function (row,i) { return row.every(function (cell,j) {
        var other = after[i][j];
        return cell[0] === other[0] && (typeof cell[1] === 'number' && typeof other[1] === 'number' ?
          Math.abs(cell[1] - other[1]) < 1e-8 : cell[1] === other[1]);
      }); });
      if (!unchanged || !moved.bo7Ordered || !/\bCJ115\b/.test(moved.forms[115][2])) {
        sh.moveColumns(sh.getRange('CF:CJ'), 111); // restore the original column order
        SpreadsheetApp.flush();
        throw new Error('Layout/score verification failed; original column order restored. No average edits made.');
      }
      lay = moved;
      // The old empty map template shifted to CK:CO. Keep it intact, but out of view.
      sh.hideColumns(89, 5);
    }
    statsDividers_(sh, lay);
    // Check the moved layout against the already fetched BP match states (no second network crawl).
    // Queue hypothetical corrections only: no raw stats are written.
    var check = {writes: [], issues: []};
    statsFillTab_('min1.1', lay, matches, statsLogoRows_(ss), check);
    statsStrayLogos_('min1.1', lay, check);
    if (check.issues.length || check.writes.length) throw new Error('Post-move verification requires attention; average sheet not changed.');

    var planned = averageFill_(true, stats); logAverage_(planned);
    if (planned.issues.length) throw new Error('Average preview has issues; no average edits made.');
    var result = averageFill_(false, stats);
    logAverage_(result);
    if (result.issues.length) throw new Error('Average update reported issues; review execution log.');
    verifyKickoffBo7Averages_(ss, statsLayout_(sh));
    if (typeof warmFeed_ === 'function' && !warmFeed_()) throw new Error('Sheet repaired and verified; public feed refresh failed. Retry warmFeed_.');
    Logger.log('Kickoff BO7 repair complete. Official period scores unchanged; series averages and public feed refreshed.');
    return result.writes.length;
  } finally { lock.releaseLock(); }
}

// Check all eight player's series totals against their map points and actual rounds,
// as well as the expected 6/9 series counts. The official weekly score is a different aggregation.
function verifyKickoffBo7Averages_(ss, lay) {
  var av = ss.getSheetByName('average2.0'), pts = statsGfPts_(lay);
  function mode(header, row, pcs, weighted) {
    var n = 0, total = 0;
    pcs.forEach(function (c) {
      var count = Number(lay.vals[header - 1][c - 1]) || 0;
      if (!count) return;
      var score = lay.vals[row - 1][c - 1];
      if (typeof score !== 'number') throw new Error('Missing BO7 points at ' + a1_(row,c));
      n += count; total += score * (weighted ? count : 1);
    });
    if (!n) throw new Error('No BO7 maps in mode on row ' + header);
    return total / n;
  }
  [[27,3,6],[115,39,9]].forEach(function (g) {
    var actual = av.getRange(g[1],13,4,g[2]).getValues();
    for (var i = 0; i < 4; i++) {
      var h = g[0], r = h+i+1;
      var expected = mode(h,r,pts.slice(0,2),false)+mode(h+7,r+7,pts,true)+mode(h+14,r+14,pts.slice(0,2),false);
      var v = actual[i][g[2]-1];
      if (actual[i].filter(function (x) { return typeof x === 'number'; }).length !== g[2] ||
          typeof v !== 'number' || Math.abs(v-expected) > 1e-8) {
        throw new Error('Grand final series failed verification on average2.0 row ' + (g[1]+i));
      }
      Logger.log(lay.vals[r-1][1] + ': final series ' + v + ' · ' + g[2] + ' series');
    }
  });
}

