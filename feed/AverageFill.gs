/**
 * average2.0 series columns (commissioner decision 2026-12-11: scripts, not ChatGPT, keep the workbook current).
 *
 * average2.0 has one column per finished series (M:CG). Row 1 holds the period tab's name, each team block's header
 * row (column C = "Avg") holds the opponent logo, and each player row holds a formula that reads that series'
 * points from the period's scoring tab. The older scorer added these columns by hand; this adds them.
 *
 * Runs from refreshStats after the stats fill. For every recent period it works out how many series have started
 * (any HP/SnD/HJ map count in that series' two map blocks), adds the missing columns, and writes the same formula
 * the sheet already uses for every player who has a row in both tabs. It never overwrites a cell that has anything
 * in it. Players are matched by name (aliases from Stats.gs), team blocks by majority vote of names, so it works
 * for any period tab, not only min1.1.
 */

var AVG_TAB = 'average2.0', AVG_FIRST_COL = 13, AVG_LAST_COL = 85;   // M … CG
var AVG_WIN_COL = 8, AVG_LOSS_COL = 9;   // H = Win, I = Loss

function refreshAverage() { var r = averageFill_(false, runStats_(true)); logAverage_(r); return r.writes.length; }
function previewAverage() { var r = averageFill_(true, runStats_(true)); logAverage_(r); return r.writes.length; }

function logAverage_(r) {
  Logger.log('average2.0: ' + r.writes.length + ' cells to write · ' + r.issues.length + ' issues' + (r.check ? ' · ' + r.check : ''));
  r.writes.slice(0, 60).forEach(function (w) { Logger.log(a1_(w.row, w.col) + ': ' + String(w.val).slice(0, 110) + '  (' + w.why + ')'); });
  r.issues.slice(0, 30).forEach(function (s) { Logger.log('ISSUE ' + s); });
}

function averageFill_(dryRun, stats) {
  var out = { writes: [], issues: [], check: '' };
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var av = ss.getSheetByName(AVG_TAB);
  if (!av) { out.issues.push('no ' + AVG_TAB + ' tab'); return out; }
  var periods = seasonPeriods_();
  var nr = Math.max(av.getLastRow(), 130), rng = av.getRange(1, 1, nr, AVG_LAST_COL);
  var vals = rng.getValues(), forms = rng.getFormulas();

  // Team blocks: header row has "Avg" in column C; player names in column B until a blank.
  var blocks = [];
  for (var r = 0; r < nr; r++) {
    if (String(vals[r][2] || '').trim() !== 'Avg') continue;
    var b = { header: r + 1, players: [] };
    for (var k = r + 1; k < nr; k++) {
      var nm = String(vals[k][1] || '').trim();
      if (!nm || String(vals[k][2] || '').trim() === 'Avg') break;
      b.players.push({ row: k + 1, name: nm, key: statsKey_(nm.replace(/\s*\(bench\)\s*$/i, '')) });
    }
    blocks.push(b);
  }

  // Columns already named for each period tab (row 1).
  var colsFor = {}, lastCol = AVG_FIRST_COL - 1;
  for (var c = AVG_FIRST_COL; c <= AVG_LAST_COL; c++) {
    var h = String(vals[0][c - 1] || '').trim();
    if (h) { (colsFor[h] = colsFor[h] || []).push(c); lastCol = c; }
  }

  var today = Utilities.formatDate(new Date(), PERIOD_TZ, 'yyyy-MM-dd');
  var cutoff = Utilities.formatDate(new Date(Date.now() - 10 * 86400000), PERIOD_TZ, 'yyyy-MM-dd');
  var seen = {};
  periods.forEach(function (p) {
    if (seen[p.id] || p.start > today || p.end < cutoff) return; seen[p.id] = 1;
    var sh = ss.getSheetByName(p.id); if (!sh) return;
    var lay = statsLayout_(sh);
    var started = 0;
    for (var s = 0; s <= 6; s++) {
      var pa = STATS_MAIN_FIRST_PTS + 10 * s, pb = pa + 5;
      var any = lay.teams.some(function (t) {
        return ['HP', 'SnD', 'HJ'].some(function (m) {
          var sec = t.sections[m]; if (!sec) return false;
          return [pa, pb].some(function (pc) { return Number(lay.vals[sec.header - 1][pc - 1]) > 0; });
        });
      });
      if (any) started = s + 1;
    }
    if (!started) return;
    var cols = (colsFor[p.id] || []).slice();
    while (cols.length < started) {
      var next = lastCol + 1;
      if (next > AVG_LAST_COL) { out.issues.push(p.id + ': average2.0 has no free column for series ' + (cols.length + 1)); break; }
      out.writes.push({ row: 1, col: next, val: p.id, why: p.id + ' series ' + (cols.length + 1) + ' header', formula: false });
      vals[0][next - 1] = p.id; cols.push(next); lastCol = next;
    }
    blocks.forEach(function (blk) {
      var votes = {};
      blk.players.forEach(function (pl) { lay.teams.forEach(function (t, i) { if (t.names[pl.key]) votes[i] = (votes[i] || 0) + 1; }); });
      var best = null; Object.keys(votes).forEach(function (i) { if (best === null || votes[i] > votes[best]) best = i; });
      if (best === null) return;
      var team = lay.teams[Number(best)], hp = team.sections.HP, sd = team.sections.SnD, hj = team.sections.HJ;
      if (!hp || !sd || !hj) return;
      for (var s = 0; s < Math.min(started, cols.length); s++) {
        var col = cols[s], pa = STATS_MAIN_FIRST_PTS + 10 * s, pb = pa + 5;
        var empty = function (row) { return (vals[row - 1][col - 1] === '' || vals[row - 1][col - 1] == null) && !forms[row - 1][col - 1]; };
        var logo = lay.forms[hp.header - 1][pa - 2];
        if (logo && empty(blk.header)) {   // the "Avg" row itself holds each series' opponent logo
          out.writes.push({ row: blk.header, col: col, val: logo, why: p.id + ' series ' + (s + 1) + ' opponent logo', formula: true });
          forms[blk.header - 1][col - 1] = logo;
        }
        blk.players.forEach(function (pl) {
          var f = function (sec) { return sec.players.filter(function (x) { return x.key === pl.key; })[0]; };
          var a = f(hp), b2 = f(sd), c2 = f(hj);
          if (!a || !b2 || !c2 || !empty(pl.row)) return;
          var formula = averageFormula_(p.id, hp.header, sd.header, hj.header, a.row, b2.row, c2.row, pa, pb);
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
    if (w.formula) cell.setFormula(w.val); else cell.setValue(w.val);
  });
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

// Cell refs inside a Win/Loss formula such as =IFERROR(AVERAGE(M3,N3),"").
function avgRefs_(f) { var m = String(f || '').match(/AVERAGE\(([^)]*)\)/i); return m ? (m[1].match(/\$?[A-Z]{1,3}\$?\d+/g) || []).map(function (c) { return c.replace(/\$/g, ''); }) : []; }
function colLetter_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
