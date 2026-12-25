/**
 * Lineups at lock (commissioner decision 2026-12-11): when a period's first match starts, copy each owner's
 * saved lineup (Lineup Submissions tab, written by the site's lineup form) into that period's scoring tab
 * lineup area (R1:Z12). An owner with no saved lineup keeps last period's starters.
 *
 * Runs from refreshStats (every 15 min); saving is already closed by Lineups.gs once the lock starts, so a
 * few minutes' delay changes nothing. Each period is done once (Script property lineupsDone:<tab>).
 * Writes only the 4 name cells per owner and their score cells (=<summary total cell> of that player).
 * A pick that is no longer on the owner's Lineup Center roster falls back to last period's starter in
 * that slot, and is reported (Discord to the commissioner channel, plus the execution log).
 */

var LOCK_COPY_SINCE = new Date('2026-12-12T00:00:00-05:00');  // periods that locked before this were set by hand
// Lineup area: owner name cell (row, col) → names in col, score cells in scoreCol, rows +1..+4.
var LINEUP_SLOTS = [
  { row: 1, col: 18, scoreCol: 19 }, { row: 1, col: 21, scoreCol: 20 }, { row: 1, col: 23, scoreCol: 24 }, { row: 1, col: 26, scoreCol: 25 },
  { row: 7, col: 18, scoreCol: 19 }, { row: 7, col: 21, scoreCol: 20 }, { row: 7, col: 23, scoreCol: 24 }, { row: 7, col: 26, scoreCol: 25 }
];

function previewLineupLock() { var r = lineupLock_(true, true); Logger.log(JSON.stringify(r, null, 1)); return r; }

// Called by refreshStats. force=true (preview) ignores the "already done" flag and the time check.
function lineupLock_(dryRun, force) {
  var now = new Date(), props = PropertiesService.getScriptProperties();
  var periods = seasonPeriods_(), windows = periodWindows_(periods, cachedBp_());
  var report = [], live = !force && typeof backendMode_ === 'function' && backendMode_() === 'live';
  windows.forEach(function (w) {
    var key = 'lineupsDone:' + w.periodId;
    if (!force) {
      if (now < w.from || now >= w.to || w.from < LOCK_COPY_SINCE || props.getProperty(key)) return;
    } else if (w.from < LOCK_COPY_SINCE || now >= w.to || report.length) return;  // preview: next lock only
    // On the new backend the picks are over there. Its starters arrive a few minutes after the lock; until then, wait.
    var given = live ? backendStarters_(backendFeed_(), w.periodId) : null;
    if (live && !given) { console.log(w.periodId + ': waiting for the backend to lock its lineups'); return; }
    var r = lineupLockPeriod_(periods, w.periodId, dryRun, given);
    report.push(r);
    if (!dryRun && r.ok) {
      props.setProperty(key, new Date().toISOString());
      try { post_(lineupLockMessage_(r), false); } catch (e) { console.error(e); }
    }
  });
  return report;
}

// given: the backend's locked starters. They are copied exactly or not at all, never replaced by a guess.
function lineupLockPeriod_(periods, pid, dryRun, given) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var out = { period: pid, name: (periods.filter(function (p) { return p.id === pid; })[0] || {}).name || pid,
              ok: false, owners: [], issues: [], writes: 0 };
  var sh = ss.getSheetByName(pid);
  if (!sh) { out.issues.push('No scoring tab named ' + pid + '.'); return out; }
  var ids = []; periods.forEach(function (p) { if (ids.indexOf(p.id) < 0) ids.push(p.id); });
  var prevId = ids[ids.indexOf(pid) - 1], prev = prevId && ss.getSheetByName(prevId);

  var areaRange = sh.getRange(1, 1, 12, 26), area = areaRange.getDisplayValues(), areaForms = areaRange.getFormulas();
  var prevArea = prev ? prev.getRange(1, 1, 12, 26).getDisplayValues() : null;
  var summary = lineupSummary_(sh), rosters = lineupRosters_(ss), subs = given || lineupSubmissions_(ss);

  // Read everything first and write at the end. A read after a write makes Sheets recalculate the whole workbook, and doing
  // that per owner took almost 3 minutes of the 6 a run may use (Minor 1 rehearsal, 2026-12-24).
  var writes = [];
  LINEUP_SLOTS.forEach(function (slot) {
    var owner = String(area[slot.row - 1][slot.col - 1] || '').trim();
    if (!owner) return;
    var key = owner.toLowerCase(), roster = rosters[key] || [];
    var before = lineupNamesAt_(prevArea, owner) || lineupNamesAt_(area, owner) || ['', '', '', ''];
    var saved = subs[key], src = saved ? 'saved' : 'kept last period';
    var picks = (saved || before).slice();
    var onRoster = function (n) { return roster.some(function (x) { return statsKey_(x) === statsKey_(n); }); };
    // A player dropped on the Moves tab is replaced by whoever took their roster spot (Moves.gs), never copied back.
    var swaps = typeof movesSwaps_ === 'function' ? movesSwaps_(ss, owner) : {};
    if (given) {
      var off = picks.filter(function (n) { return !onRoster(n) || !summary[statsKey_(n)]; });
      if (off.length) { out.issues.push(owner + ': ' + off.join(', ') + ' not on the roster or in ' + pid + "'s player list yet"); out.held = true; }
    } else if (roster.length) picks = picks.map(function (n, i) {
      if (onRoster(n)) return n;
      for (var sw = n, hops = 0; sw && hops < 6; hops++) {
        sw = swaps[key_(sw)];
        if (sw && onRoster(sw) && picks.indexOf(sw) < 0) { out.issues.push(owner + ': ' + n + ' was dropped, ' + sw + ' took that slot'); return sw; }
      }
      var alt = before[i] && onRoster(before[i]) && picks.indexOf(before[i]) < 0 ? before[i] : '';
      out.issues.push(owner + ': ' + n + ' is not on the roster' + (alt ? ', kept ' + alt + ' in that slot' : ', slot left for the commissioner'));
      return alt || n;
    });
    var o = { owner: owner, source: src, starters: picks, changed: [] };
    picks.forEach(function (n, i) {
      var r = slot.row + 1 + i, cur = String(area[r - 1][slot.col - 1] || '').trim();
      var total = summary[statsKey_(n)];
      if (!total) out.issues.push(owner + ': ' + n + ' has no row in ' + pid + "'s player list, score cell not linked");
      if (cur !== n) o.changed.push((cur || '—') + ' → ' + n);
      if (dryRun) return;
      writes.push({ row: r, col: slot.col, name: n, scoreCol: slot.scoreCol, total: total });
      out.writes++;
    });
    out.owners.push(o);
  });
  if (out.held) { console.error('Lineups not copied from the backend: ' + out.issues.join('; ')); return out; }
  out.ok = out.owners.length > 0;
  if (!dryRun && out.ok) {
    // The week is now in play: Standings 2.0 shows it as Provisional (its points formula waits for this), and the
    // Lineup Center banner says locked (Lineups.gs also reads that banner).
    var st2 = ss.getSheetByName('Standings 2.0'), weeks = st2.getRange(2, 14, 199, 6).getDisplayValues(), weekRow = 0;
    for (var i = 0; i < weeks.length; i++) if (String(weeks[i][0]).trim() === pid) {
      if (!String(weeks[i][5]).trim()) weekRow = i + 2;
      break;
    }
    var lc = ss.getSheetByName('Lineup Center');
    writes.forEach(function (w) {
      // Cells that already hold the right name or link are left alone: every write here costs about a second.
      if (area[w.row - 1][w.col - 1] !== w.name || areaForms[w.row - 1][w.col - 1]) sh.getRange(w.row, w.col).setValue(w.name);
      if (w.total && areaForms[w.row - 1][w.scoreCol - 1].replace(/\$/g, '') !== '=' + w.total) sh.getRange(w.row, w.scoreCol).setFormula('=' + w.total);
    });
    if (weekRow) st2.getRange(weekRow, 19).setValue('Provisional');
    if (lc) lc.getRange('A5').setValue('🔒 LOCKED · ' + out.name + ' is underway');
  }
  if (!dryRun) SpreadsheetApp.flush();
  return out;
}

// Names under the owner's header in a 12×26 lineup area (or null).
function lineupNamesAt_(area, owner) {
  if (!area) return null;
  for (var s = 0; s < LINEUP_SLOTS.length; s++) {
    var sl = LINEUP_SLOTS[s];
    if (String(area[sl.row - 1][sl.col - 1] || '').trim().toLowerCase() !== owner.toLowerCase()) continue;
    return [1, 2, 3, 4].map(function (i) { return String(area[sl.row - 1 + i][sl.col - 1] || '').trim(); });
  }
  return null;
}

// Player name → A1 of their period total in the tab's top summary (names in B/E/H/K, totals beside them, rows 2–23).
function lineupSummary_(sh) {
  var v = sh.getRange(2, 1, 22, 12).getDisplayValues(), out = {};
  [2, 5, 8, 11].forEach(function (c) {
    v.forEach(function (row, i) { var n = String(row[c - 1] || '').trim(); if (n) out[statsKey_(n)] = a1_(i + 2, c + 1); });
  });
  return out;
}

// Owner (lower case) → 6 roster names from Lineup Center (owner name in col A/G, "Roster" header below, 6 names).
function lineupRosters_(ss) {
  var sh = ss.getSheetByName('Lineup Center'); if (!sh) return {};
  var v = sh.getRange(1, 1, Math.min(sh.getMaxRows(), 80), 12).getDisplayValues(), out = {};
  var owners = Object.keys(OWNER_NAMES).map(function (k) { return OWNER_NAMES[k].toLowerCase(); });
  for (var r = 0; r < v.length; r++) [0, 6].forEach(function (c) {
    var nm = String(v[r][c] || '').trim().toLowerCase();
    if (owners.indexOf(nm) < 0 || out[nm]) return;
    for (var h = r + 1; h < Math.min(v.length, r + 4); h++) {
      if (String(v[h][c + 1] || '').trim().toLowerCase() !== 'roster') continue;
      out[nm] = v.slice(h + 1, h + 7).map(function (x) { return String(x[c + 1] || '').trim(); }).filter(String);
      return;
    }
  });
  return out;
}

// Owner (lower case) → [4 starters] from the Lineup Submissions tab.
function lineupSubmissions_(ss) {
  var sh = ss.getSheetByName(SUBMISSIONS_TAB), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getDisplayValues().forEach(function (r) {
    var picks = r.slice(1, 5).map(function (x) { return String(x).trim(); });
    if (r[0] && picks.every(String)) out[String(r[0]).trim().toLowerCase()] = picks;
  });
  return out;
}

function lineupLockMessage_(r) {
  var lines = ['**' + r.name + ' lineups are locked.**'];
  r.owners.forEach(function (o) { lines.push(o.owner + ' (' + o.source + '): ' + o.starters.join(', ')); });
  if (r.issues.length) lines.push('', '⚠️ Needs the commissioner:', r.issues.map(function (s) { return '• ' + s; }).join('\n'));
  return lines.join('\n');
}
