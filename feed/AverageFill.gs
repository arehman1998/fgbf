/**
 * average2.0 series columns (commissioner decision 2026-12-11: scripts, not ChatGPT, keep the workbook current).
 *
 * average2.0 has one column per finished series (M:GR). Row 1 holds the period tab's name, each team block's header
 * row (column C = "Avg") holds the opponent logo, and each player row holds a formula that reads that series'
 * points from the period's scoring tab. The older scorer added these columns by hand; this adds them.
 *
 * Each team block's label row (the row above its "Avg" row) holds the period name per series column, green when that
 * team won the series, red when it lost, white while pending; the Avg row holds the opponent's logo. Both are filled
 * from the Breaking Point schedule, so the next scheduled opponent shows before the series is played.
 *
 * Runs from refreshStats after the stats fill. For every recent period it works out how many series have started
 * (any HP/SnD/HJ map count in that series' two map blocks), adds the missing columns, and writes the same formula
 * the sheet already uses for every player who has a row in both tabs. It never overwrites a cell that has anything
 * in it. Players are matched by name (aliases from Stats.gs), team blocks by majority vote of names, so it works
 * for any period tab, not only min1.1.
 */

var AVG_TAB = 'average2.0', AVG_FIRST_COL = 13, AVG_LAST_COL = 200;   // M … GR (widened Dec 24, 2026)
var AVG_WIN_COL = 8, AVG_LOSS_COL = 9;   // H = Win, I = Loss

function refreshAverage() { var r = averageFill_(false, runStats_(true)); logAverage_(r); return r.writes.length; }
function previewAverage() { var r = averageFill_(true, runStats_(true)); logAverage_(r); return r.writes.length; }

// Stage averages S1–S4 (columns D:G). A label may read "1.1" or, if Sheets made it a number, "1.10": both match.
var AVG_STAGES = ['^(min1[.]|1[.]|Major 1)', '^(Minor 2|Qualifier|Major 2)', '^(Minor 3|3[.]|Major 3)', '^(4[.]|Major 4)'];

function stageAverageFormula_(row, label, stage) {
  var pts = '$M' + row + ':$GR' + row, tags = '$M$' + label + ':$GR$' + label;
  return '=IFERROR(AVERAGE(FILTER(' + pts + ',ISNUMBER(' + pts + '),REGEXMATCH(TO_TEXT(' + tags + '),"' + AVG_STAGES[stage] + '"))),"")';
}

// Run once by hand (Dec 24, 2026): swaps the old S1–S4 formulas, which missed most periods, for the ones above.
// Touches only cells that still hold the exact old formula; running it again changes nothing.
function previewStageAverages() { return stageAverages_(true); }
function fixStageAverages() { return stageAverages_(false); }
function stageAverages_(dryRun) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var sh = ss.getSheetByName(AVG_TAB), forms = sh.getRange(1, 4, sh.getLastRow(), 4).getFormulas(), n = 0;
  var old = /^=IFERROR\(AVERAGEIF\(\$?M\$(\d+):\$?CG\$\1,"(min1\.1|[234]\.\*)",\$?M(\d+):\$?CG\3\),""\)$/;
  forms.forEach(function (cells, i) {
    cells.forEach(function (f, c) {
      var m = String(f).replace(/\s/g, '').match(old);
      if (!m || Number(m[3]) !== i + 1 || m[2] !== ['min1.1', '2.*', '3.*', '4.*'][c]) return;
      n++;
      if (!dryRun) sh.getRange(i + 1, 4 + c).setFormula(stageAverageFormula_(i + 1, Number(m[1]), c));
    });
  });
  Logger.log((dryRun ? 'Would replace ' : 'Replaced ') + n + ' stage average formulas in ' + AVG_TAB);
  return n;
}

function logAverage_(r) {
  (r.colors || []).slice(0, 40).forEach(function (c) { Logger.log(a1_(c.row, c.col) + ' background → ' + c.name + '  (' + c.why + ')'); });
  Logger.log('average2.0: ' + r.writes.length + ' cells to write · ' + r.issues.length + ' issues' + (r.check ? ' · ' + r.check : ''));
  r.writes.slice(0, 60).forEach(function (w) { Logger.log(a1_(w.row, w.col) + ': ' + String(w.val).slice(0, 110) + '  (' + w.why + ')'); });
  r.issues.slice(0, 30).forEach(function (s) { Logger.log('ISSUE ' + s); });
}

function averageFill_(dryRun, stats) {
  var out = { writes: [], colors: [], issues: [], check: '' };
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var av = ss.getSheetByName(AVG_TAB);
  if (!av) { out.issues.push('no ' + AVG_TAB + ' tab'); return out; }
  var periods = seasonPeriods_();
  var nr = Math.max(av.getLastRow(), 130), lastAllowed = Math.min(AVG_LAST_COL, av.getMaxColumns()), rng = av.getRange(1, 1, nr, lastAllowed);
  var vals = rng.getValues(), forms = rng.getFormulas(), bgs = rng.getBackgrounds();

  // Team blocks: header row has "Avg" in column C; player names in column B until a blank.
  var blocks = [];
  for (var r = 0; r < nr; r++) {
    if (String(vals[r][2] || '').trim() !== 'Avg') continue;
    var b = { header: r + 1, players: [], transfer: String((vals[r-1]||[])[0]||'').match(/^AM_TRANSFER:(.+)$/) };
    for (var k = r + 1; k < nr; k++) {
      var nm = String(vals[k][1] || '').trim();
      if (!nm || String(vals[k][2] || '').trim() === 'Avg') break;
      if (/^AM transfer archive:/i.test(nm)) continue;
      b.players.push({ row: k + 1, name: nm, key: statsKey_(nm.replace(/\s*\(bench\)\s*$/i, '')) });
    }
    blocks.push(b);
  }

  // Which pro team each block is: its Avg row's column B points at the team's logo row in Season Setup (A = name).
  var logoRows = statsLogoRows_(ss), nameOfRow = {};
  Object.keys(logoRows).forEach(function (nm) { nameOfRow[logoRows[nm]] = nm; });
  blocks.forEach(function (blk) {
    var m = String(forms[blk.header - 1][1] || '').match(/\$B\$(\d+)/);
    blk.team = m ? nameOfRow[Number(m[1])] || '' : '';
  });

  // Columns already named for each period tab: any block's label row (row above its Avg row) with the period's name.
  var colsFor = {}, lastCol = AVG_FIRST_COL - 1, colSeen = {};
  blocks.forEach(function (blk) {
    for (var c = AVG_FIRST_COL; c <= lastAllowed; c++) {
      var h = String(vals[blk.header - 2][c - 1] || '').trim();
      if (!h) continue;
      if (!colSeen[h + '|' + c]) { colSeen[h + '|' + c] = 1; (colsFor[h] = colsFor[h] || []).push(c); }
      if (c > lastCol) lastCol = c;
    }
  });
  Object.keys(colsFor).forEach(function (k) { colsFor[k].sort(function (a, b) { return a - b; }); });

  // Matches per period: finished and live ones from the stats run, plus the scheduled ones from Breaking Point.
  var sched = avgSchedule_(periods, stats);

  var today = Utilities.formatDate(new Date(), PERIOD_TZ, 'yyyy-MM-dd');
  var cutoff = Utilities.formatDate(new Date(Date.now() - 10 * 86400000), PERIOD_TZ, 'yyyy-MM-dd');
  var seen = {};
  periods.forEach(function (p) {
    if (seen[p.id] || p.start > today || p.end < cutoff) return; seen[p.id] = 1;
    var sh = ss.getSheetByName(p.id); if (!sh) return;
    var lay = statsLayout_(sh);
    var started = 0;
    for (var s = 0; s < STATS_MAX_SERIES; s++) {
      var pa = statsPts_(2 * s, lay), pb = statsPts_(2 * s + 1, lay);
      var any = lay.teams.some(function (t) {
        return ['HP', 'SnD', 'HJ'].some(function (m) {
          var sec = t.sections[m]; if (!sec) return false;
          return [pa, pb].some(function (pc) { return Number(lay.vals[sec.header - 1][pc - 1]) > 0; });
        });
      });
      if (any) started = s + 1;
    }
    var teamMatches = function (blk) {
      var nm = String(blk.team || '').toLowerCase(); if (!nm) return [];
      if(blk.transfer){var cutoffPeriod=periods.filter(function(x){return x.id===blk.transfer[1];})[0];if(!cutoffPeriod||p.start<cutoffPeriod.start)return [];}
      return (sched[p.id] || []).filter(function (m) {
        return ((m.team1 && String(m.team1.name).toLowerCase() === nm) || (m.team2 && String(m.team2.name).toLowerCase() === nm));
      });
    };
    var needed = started;
    blocks.forEach(function (blk) {
      var tm = teamMatches(blk);
      tm.forEach(function (m, i) { if (m.team1 && m.team2 && i <= STATS_MAX_SERIES && i + 1 > needed) needed = i + 1; });
    });
    if (!needed) return;
    var cols = (colsFor[p.id] || []).slice();
    while (cols.length < needed) {
      var next = lastCol + 1;
      if (next > lastAllowed) { out.issues.push(p.id + ': average2.0 has no free column for series ' + (cols.length + 1)); break; }
      cols.push(next); lastCol = next;
    }
    colsFor[p.id] = cols;
    blocks.forEach(function (blk) {
      // Label (period name), opponent logo and win/loss colour for each of this team's series, played or scheduled.
      teamMatches(blk).forEach(function (m, i) {
        if (i > STATS_MAX_SERIES || i >= cols.length || !m.team1 || !m.team2) return;
        var col = cols[i], nm = String(blk.team).toLowerCase();
        var mine = String(m.team1.name).toLowerCase() === nm ? 1 : 2, opp = mine === 1 ? m.team2 : m.team1;
        var emptyAt = function (row) { return (vals[row - 1][col - 1] === '' || vals[row - 1][col - 1] == null) && !forms[row - 1][col - 1]; };
        if (emptyAt(blk.header - 1)) {
          out.writes.push({ row: blk.header - 1, col: col, val: p.id, why: blk.team + ' series ' + (i + 1) + ' label', formula: false });
          vals[blk.header - 2][col - 1] = p.id;
        }
        var lr = logoRows[String(opp.name || '').toLowerCase()];
        if (lr && emptyAt(blk.header)) {
          var lf = "='Season Setup'!$B$" + lr;
          out.writes.push({ row: blk.header, col: col, val: lf, why: blk.team + ' series ' + (i + 1) + ' opponent ' + opp.name, formula: true });
          forms[blk.header - 1][col - 1] = lf;
        }
        var done = /^(complete|completed)$/.test(String(m.status || '').toLowerCase()) && m.winner_id != null;
        if (done) {
          var won = String(m.winner_id) === String(mine === 1 ? m.team_1_id : m.team_2_id);
          var hex = won ? '#d9ead3' : '#f4cccc';
          if (String(bgs[blk.header - 2][col - 1]).toLowerCase() !== hex) {
            out.colors.push({ row: blk.header - 1, col: col, hex: hex, name: won ? 'green (win)' : 'red (loss)', why: blk.team + ' vs ' + opp.name });
            bgs[blk.header - 2][col - 1] = hex;
          }
        }
      });
    });
    blocks.forEach(function (blk) {
      if(blk.transfer&&!teamMatches(blk).length)return;
      var votes = {};
      blk.players.forEach(function (pl) { lay.teams.forEach(function (t, i) { if (t.names[pl.key]) votes[i] = (votes[i] || 0) + 1; }); });
      var best = null; Object.keys(votes).forEach(function (i) { if (best === null || votes[i] > votes[best]) best = i; });
      if (best === null) return;
      var team = lay.teams[Number(best)], hp = team.sections.HP, sd = team.sections.SnD, hj = team.sections.HJ;
      if (!hp || !sd || !hj) return;
      var ordinary = 0, finalSeen = false, matches = teamMatches(blk);
      for (var s = 0; s < Math.min(matches.length, cols.length); s++) {
        var bo7 = Number(matches[s].best_of) === 7;
        if (bo7 && finalSeen) { out.issues.push(p.id + ': multiple BO7 series for ' + blk.team); continue; }
        if (bo7) finalSeen = true;
        var ordinal = bo7 ? 0 : ordinary++;
        if (!bo7 && (ordinal >= started || ordinal >= STATS_MAX_SERIES)) continue;
        var gf = statsGfPts_(lay), col = cols[s], pa = bo7 ? gf[0] : statsPts_(2 * ordinal, lay), pb = bo7 ? gf[1] : statsPts_(2 * ordinal + 1, lay);
        var empty = function (row) { return (vals[row - 1][col - 1] === '' || vals[row - 1][col - 1] == null) && !forms[row - 1][col - 1]; };
        var logo = lay.forms[hp.header - 1][pa - 2];
        if (logo && empty(blk.header)) {   // the "Avg" row itself holds each series' opponent logo
          out.writes.push({ row: blk.header, col: col, val: logo, why: p.id + ' series ' + (s + 1) + ' opponent logo', formula: true });
          forms[blk.header - 1][col - 1] = logo;
        }
        blk.players.forEach(function (pl) {
          var f = function (sec) { return sec.players.filter(function (x) { return x.key === pl.key; })[0]; };
          var a = f(hp), b2 = f(sd), c2 = f(hj);
          if (!a || !b2 || !c2) return;
          var formula = bo7 ? averageBo7Formula_(p.id, hp.header, sd.header, hj.header, a.row, b2.row, c2.row, gf) :
            averageFormula_(p.id, hp.header, sd.header, hj.header, a.row, b2.row, c2.row, pa, pb);
          if (!empty(pl.row)) {
            // Older AverageFill created unused BO5 formulas in the final's position.
            // Only replace an empty-valued formula matching the generated ordinary placeholder.
            var previous = forms[pl.row - 1][col - 1], value = vals[pl.row - 1][col - 1];
            var legacy = averageFormula_(p.id, hp.header, sd.header, hj.header, a.row, b2.row, c2.row,
              statsPts_(2 * ordinary, lay), statsPts_(2 * ordinary + 1, lay));
            var normalize = function (f) { return String(f).replace(/'/g, '').replace(/\s/g, ''); };
            if (!bo7 || (value !== '' && value != null) || normalize(previous) !== normalize(legacy)) {
              if (bo7 && normalize(previous) !== normalize(formula)) out.issues.push(p.id + ': BO7 formula conflict at ' + a1_(pl.row, col));
              return;
            }
          }
          out.writes.push({ row: pl.row, col: col, val: formula, why: p.id + ' series ' + (s + 1) + ' ' + pl.name, formula: true });
          forms[pl.row - 1][col - 1] = formula;
        });
      }
      // Win / Loss columns (H, I): averages of the series cells this team won / lost. Keeps every cell already
      // listed (older periods), moves a cell to the right list if Breaking Point says otherwise, adds new ones.
      var res = ((stats && stats.results) || {})[p.id] || [];
      res.filter(function (x) { return x.team === Number(best) && x.series < cols.length; }).forEach(function (x) {
        blk.players.forEach(function (pl) {
          var cell = a1_(pl.row, cols[x.series]);
          // Only rows kept in the simple per-series form, whose series cell is a formula (skips old-season rows with ranges).
          if (!forms[pl.row - 1][cols[x.series] - 1]) return;
          if ([AVG_WIN_COL, AVG_LOSS_COL].some(function (c) { var f = forms[pl.row - 1][c - 1]; return !f || f.indexOf(':') >= 0; })) return;
          var lists = [AVG_WIN_COL, AVG_LOSS_COL].map(function (c) { return avgRefs_(forms[pl.row - 1][c - 1]); });
          var want = x.won ? 0 : 1, other = 1 - want;
          if (lists[want].indexOf(cell) >= 0 && lists[other].indexOf(cell) < 0) return;
          lists[other] = lists[other].filter(function (c) { return c !== cell; });
          if (lists[want].indexOf(cell) < 0) lists[want].push(cell);
          [AVG_WIN_COL, AVG_LOSS_COL].forEach(function (c, i) {
            var f = lists[i].length ? '=IFERROR(AVERAGE(' + lists[i].join(',') + '),"")' : '=""';
            if (f === forms[pl.row - 1][c - 1]) return;
            out.writes.push({ row: pl.row, col: c, val: f, why: p.id + ' series ' + (x.series + 1) + ' ' + (i ? 'Loss' : 'Win') + ' list ' + pl.name, formula: true });
            forms[pl.row - 1][c - 1] = f;
          });
        });
      });
      // Self-check on the first existing cell: does our formula equal what the sheet already holds?
      if (!out.check && p.id === 'min1.1' && blk.players.length) {
        var pl0 = blk.players[0], hp0 = hp.players.filter(function (x) { return x.key === pl0.key; })[0];
        var sd0 = sd.players.filter(function (x) { return x.key === pl0.key; })[0], hj0 = hj.players.filter(function (x) { return x.key === pl0.key; })[0];
        var c0 = (colsFor['min1.1'] || [])[0];
        if (hp0 && sd0 && hj0 && c0 && av.getRange(pl0.row, c0).getFormula()) {
          var want = averageFormula_(p.id, hp.header, sd.header, hj.header, hp0.row, sd0.row, hj0.row, STATS_MAIN_FIRST_PTS, STATS_MAIN_FIRST_PTS + 5);
          var have = av.getRange(pl0.row, c0).getFormula();
          var norm = function (x) { return x.replace(/'/g, ''); };
          out.check = 'self-check ' + (norm(want) === norm(have) ? 'MATCHES' : 'DIFFERS from') + ' existing ' + a1_(pl0.row, c0);
          if (norm(want) !== norm(have)) out.issues.push('formula differs from the sheet at ' + a1_(pl0.row, c0) + ': ' + have);
        }
      }
    });
  });

  if (!dryRun) out.writes.forEach(function (w) {
    var cell = av.getRange(w.row, w.col);
    // Period names stay text: Sheets would turn '1.1' into the number 1.10, which no longer matches Season Setup.
    if (w.formula) cell.setFormula(w.val); else cell.setNumberFormat('@').setValue(w.val);
  });
  if (!dryRun) out.colors.forEach(function (c) { av.getRange(c.row, c.col).setBackground(c.hex); });
  if (!dryRun) SpreadsheetApp.flush();
  return out;
}

// Same formula the sheet already uses: HP points per map + S&D weighted by rounds + the Hijack map.
function averageFormula_(tab, h1, h2, h3, p1, p2, p3, pa, pb) {
  var T = "'" + tab + "'!", A = function (row) { return T + colLetter_(pa) + row; }, B = function (row) { return T + colLetter_(pb) + row; };
  return '=IFERROR(IF(AND(SUM(' + A(h1) + ',' + B(h1) + ')>0,SUM(' + A(h2) + ',' + B(h2) + ')>0,' + A(h3) + '>0),' +
    'SUM(' + A(p1) + ',' + B(p1) + ')/SUM(' + A(h1) + ',' + B(h1) + ')+' +
    '(IF(' + A(h2) + '>0,' + A(p2) + '*' + A(h2) + ',0)+IF(' + B(h2) + '>0,' + B(p2) + '*' + B(h2) + ',0))/SUM(' + A(h2) + ',' + B(h2) + ')+' +
    A(p3) + ',""),"")';
}

// BO7: HP and Hijack per played map, S&D weighted by actual rounds. Empty slots don't count.
function averageBo7Formula_(tab, h1, h2, h3, p1, p2, p3, pts) {
  var ref = function (c, row) { return "'" + tab + "'!" + colLetter_(c) + row; };
  var sum = function (xs) { return "SUM(" + xs.join(",") + ")"; };
  var mode = function (h, p, cols, weighted) {
    var n = sum(cols.map(function (c) { return ref(c, h); }));
    var total = sum(cols.map(function (c) {
      var count = ref(c, h), val = ref(c, p);
      return "IF(" + count + ">0," + val + (weighted ? "*" + count : "") + ",0)";
    }));
    return { n: n, value: total + "/" + n };
  };
  var modes = [mode(h1,p1,pts.slice(0,2),false),mode(h2,p2,pts,true),mode(h3,p3,pts.slice(0,2),false)];
  return '=IFERROR(IF(AND(' + modes.map(function (x) { return x.n + '>0'; }).join(',') + '),' +
    modes.map(function (x) { return x.value; }).join('+') + ',""),"")';
}

// period id → every Breaking Point match of that period: the stats run's finished/live matches plus upcoming ones.
function avgSchedule_(periods, stats) {
  var today = Utilities.formatDate(new Date(), PERIOD_TZ, 'yyyy-MM-dd');
  var cutoff = Utilities.formatDate(new Date(Date.now() - 10 * 86400000), PERIOD_TZ, 'yyyy-MM-dd');
  var out = {}, seen = {};
  var add = function (pid, m) { if (!pid || seen[m.id]) return; seen[m.id] = 1; (out[pid] = out[pid] || []).push(m); };
  var have = (stats && stats.matches) || {}, detail = {};
  Object.keys((stats && stats.states) || {}).forEach(function (pid) {
    stats.states[pid].forEach(function (st) { detail[String(st.id)] = st; });
  });
  Object.keys(have).forEach(function (pid) { have[pid].forEach(function (m) {
    var st = detail[String(m.id)];
    if (st) m = Object.assign({}, m, {best_of: st.best_of || m.best_of, status: st.status || m.status, winner_id: st.winner_id == null ? m.winner_id : st.winner_id});
    add(pid, m);
  }); });
  var live = periods.filter(function (p) { return p.start <= today && p.end >= cutoff; });
  var events = periodEventIds_(live).map(Number);
  if (events.length) {
    try {
      var q = { seasonId: 2027, status: 'upcoming_live', cdlOnly: false, teamIds: [], eventIds: events, pageSize: 100, slug: 'cod' };
      var res = UrlFetchApp.fetch('https://breakingpoint.gg/api/trpc/cached.matches.fetchMatchesPage?batch=1&input=' +
        encodeURIComponent(JSON.stringify({ '0': { json: q } })), { muteHttpExceptions: true });
      if (res.getResponseCode() === 200) {
        var pg = (((JSON.parse(res.getContentText())[0] || {}).result || {}).data || {}).json || {};
        (pg.data || []).forEach(function (m) { add(periodForMatch_(periods, m.event_id, m.datetime), m); });
      }
    } catch (e) { console.error('schedule: ' + e); }
  }
  Object.keys(out).forEach(function (pid) { out[pid].sort(function (a, b) { return new Date(a.datetime) - new Date(b.datetime); }); });
  return out;
}

// Cell refs inside a Win/Loss formula such as =IFERROR(AVERAGE(M3,N3),"").
function avgRefs_(f) { var m = String(f || '').match(/AVERAGE\(([^)]*)\)/i); return m ? (m[1].match(/\$?[A-Z]{1,3}\$?\d+/g) || []).map(function (c) { return c.replace(/\$/g, ''); }) : []; }
function colLetter_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
