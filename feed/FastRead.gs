/**
 * The feed's quick reader: asks the Sheets API for many ranges in one request instead of reading them one at a time
 * through SpreadsheetApp. Read only. Same shapes as sheetReader_ (Code.gs), which is used if this one fails.
 */
function fastReader_(id) {
  var sizes = {}, got = {};
  Sheets.Spreadsheets.get(id, { fields: 'sheets.properties(title,gridProperties(rowCount,columnCount))' }).sheets.forEach(function (s) {
    var g = s.properties.gridProperties || {};
    sizes[s.properties.title] = [g.rowCount || 0, g.columnCount || 0];
  });
  // The range clamped to the tab's size, or null when the tab is missing or smaller than the start cell.
  var area = function (tab, r, c, nr, nc) {
    if (!sizes[tab]) return null;
    nr = Math.min(nr, sizes[tab][0] - r + 1); nc = Math.min(nc, sizes[tab][1] - c + 1);
    return nr > 0 && nc > 0 ? { a1: "'" + tab.replace(/'/g, "''") + "'!R" + r + 'C' + c + ':R' + (r + nr - 1) + 'C' + (c + nc - 1), nr: nr, nc: nc } : null;
  };
  var fetch = function (option, specs) {
    var areas = (specs || []).map(function (s) { return area.apply(null, s); }).filter(Boolean);
    if (!areas.length) return;
    var res = Sheets.Spreadsheets.Values.batchGet(id, { ranges: areas.map(function (a) { return a.a1; }), valueRenderOption: option }).valueRanges;
    areas.forEach(function (a, i) {
      var rows = res[i].values || [];   // the API drops trailing empty rows and cells; put them back
      got[option + a.a1] = Array.apply(null, Array(a.nr)).map(function (_, y) {
        var row = rows[y] || [];
        return Array.apply(null, Array(a.nc)).map(function (_, x) { return row[x] == null ? '' : row[x]; });
      });
    });
  };
  var from = function (option) {
    return function (tab, r, c, nr, nc) {
      var a = area(tab, r, c, nr, nc); if (!a) return [];
      var rows = got[option + a.a1]; if (!rows) throw new Error('not prefetched: ' + a.a1);
      return rows;
    };
  };
  return {
    name: 'fast',
    prefetch: function (p) { fetch('FORMATTED_VALUE', p.values); fetch('FORMULA', p.formulas); fetch('UNFORMATTED_VALUE', p.raw); },
    values: from('FORMATTED_VALUE'), formulas: from('FORMULA'), raw: from('UNFORMATTED_VALUE')
  };
}

// Run from the editor: builds the feed both ways and logs how long each took and whether any part differs. Writes nothing to the sheet.
function compareFeedReads() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var t = Date.now(), slow = buildRawFrom_(id, sheetReader_(id)).raw, slowMs = Date.now() - t;
  t = Date.now();
  var fast = buildRawFrom_(id, fastReader_(id)).raw, fastMs = Date.now() - t;
  var differ = Object.keys(slow).filter(function (k) { return k !== 'builtAt' && JSON.stringify(slow[k]) !== JSON.stringify(fast[k]); });
  console.log('slow ' + slowMs + ' ms, fast ' + fastMs + ' ms, different: ' + (differ.join(', ') || 'nothing'));
  differ.forEach(function (k) {
    var a = JSON.stringify(slow[k]) || '', b = JSON.stringify(fast[k]) || '', i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    console.log(k + ' at ' + i + ': slow …' + a.slice(Math.max(0, i - 60), i + 60) + '… fast …' + b.slice(Math.max(0, i - 60), i + 60) + '…');
  });
}
