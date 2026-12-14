/**
 * League table order (Standings 2.0, top table A2:L9 + U:V).
 *
 * The ranking rule lives in the sheet, not here: column "Rank" (W) is a formula that ranks every owner on
 * Final results only: win % (a tie counts as half a win), then Final Points For (unrounded), then head-to-head wins.
 * This file only moves the owner-bound cells so the rows read top-down in that order:
 *   - column A (owner name, its colour fill, font and note)
 *   - the typed "Waiver" column (so waiver priority stays with its owner)
 *   - the Streak colour (green for W, red for L), recoloured from its text.
 * Every other column in the table is a formula keyed on the owner name in column A, so it follows by itself.
 * The weekly results (M:T) and the Schedule section are never touched.
 *
 * Runs after the Monday audit marks a week Final (Audit.gs), so the order only changes on Final results.
 * rankLeagueNow() does it by hand (for example after a hand-marked Final).
 */

function rankLeagueNow() { var r = rankLeague_(SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'))); Logger.log(JSON.stringify(r)); return r; }

function rankLeague_(ss) {
  var sh = ss.getSheetByName('Standings 2.0'); if (!sh) return { moved: false, why: 'no Standings 2.0' };
  SpreadsheetApp.flush();
  var lastCol = sh.getLastColumn(), head = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0]
    .map(function (h) { return String(h).trim().toLowerCase(); });
  var rankCol = head.indexOf('rank') + 1, waiverCol = 0, streakCol = head.indexOf('streak') + 1;
  head.forEach(function (h, i) { if (!waiverCol && h.indexOf('waiver') >= 0) waiverCol = i + 1; });
  if (!rankCol) return { moved: false, why: 'no Rank column' };

  var FIRST = 2, N = 8;
  var aRng = sh.getRange(FIRST, 1, N, 1);
  var names = aRng.getValues().map(function (x) { return x[0]; });
  var ranks = sh.getRange(FIRST, rankCol, N, 1).getValues().map(function (x) { return Number(x[0]); });
  if (names.some(function (n) { return !String(n).trim(); })) return { moved: false, why: 'blank owner in A2:A9' };
  if (ranks.some(function (r) { return !(r >= 1 && r <= N); })) return { moved: false, why: 'Rank not ready: ' + ranks.join(',') };

  // New order: by rank, keeping the current order for equal ranks.
  var order = names.map(function (_, i) { return i; }).sort(function (a, b) { return ranks[a] - ranks[b] || a - b; });
  var moved = order.some(function (src, i) { return src !== i; });

  if (moved) {
    var pick = function (rows) { return order.map(function (src) { return rows[src]; }); };
    var bg = aRng.getBackgrounds(), fc = aRng.getFontColors(), fw = aRng.getFontWeights(), notes = aRng.getNotes();
    var wRng = waiverCol ? sh.getRange(FIRST, waiverCol, N, 1) : null, wv = wRng ? wRng.getValues() : null;
    aRng.setValues(pick(names.map(function (n) { return [n]; })));
    aRng.setBackgrounds(pick(bg)); aRng.setFontColors(pick(fc)); aRng.setFontWeights(pick(fw)); aRng.setNotes(pick(notes));
    if (wRng) wRng.setValues(pick(wv));
    SpreadsheetApp.flush();
  }

  // Streak colour follows its text (it used to be typed by hand and would not move with the owner).
  if (streakCol) {
    var sRng = sh.getRange(FIRST, streakCol, N, 1);
    sRng.setFontColors(sRng.getDisplayValues().map(function (x) {
      var t = String(x[0]).toUpperCase();
      return [/W$/.test(t) ? '#34a853' : /L$/.test(t) ? '#ff0000' : null];
    }));
  }
  return { moved: moved, order: order.map(function (src) { return names[src]; }) };
}
