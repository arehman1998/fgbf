/**
 * Fantasy periods, read from the workbook's Season Setup tab (commissioner approved rows 1–24, columns A–H, 2026-12-10).
 * One list for every script in this project (S&D tab, lineup lock, Discord), so nobody keeps event ids by hand.
 *
 *   A Fantasy period | B Breaking Point event id | C Start date ET | D End date ET | E Destination tab | … | H Status
 *
 * A Breaking Point match belongs to the row whose event id matches AND whose start–end dates include the match's
 * date in ET. Some events cover several periods (1247 = 1.1–1.4, 1254 = 3.1–3.4, 1256 = 4.1–4.3), so the id alone
 * is never enough. Draft rows are ignored. Rows 29+ (pro-team logos) are never read.
 */

var PERIOD_TZ = 'America/New_York';
var SETUP_FIRST_ROW = 2, SETUP_LAST_ROW = 24;

// [{ id: 'min1.1', name: 'Kickoff Pro-Am', ev: '1245', start: '2026-12-04', end: '2026-12-13', status: 'Active' }, …]
// Throws if Season Setup can't be read, so callers can fail closed.
function seasonPeriods_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('fgbf:periods');
  if (hit) return JSON.parse(hit);
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var sh = ss.getSheetByName('Season Setup');
  if (!sh) throw new Error('Season Setup tab not found.');
  var rows = sh.getRange(SETUP_FIRST_ROW, 1, SETUP_LAST_ROW - SETUP_FIRST_ROW + 1, 8).getDisplayValues();
  var out = periodsFromRows_(rows);
  if (!out.length) throw new Error('Season Setup has no usable periods.');
  try { cache.put('fgbf:periods', JSON.stringify(out), 600); } catch (e) {}
  return out;
}

// Pure: rows of A:H display values → periods. Shared with the feed (Code.gs sends the same rows to the site).
function periodsFromRows_(rows) {
  var ymd = /^\d{4}-\d{2}-\d{2}$/;
  return rows.map(function (r) {
    return { name: String(r[0] || '').trim(), ev: String(r[1] || '').trim(), start: String(r[2] || '').trim(),
             end: String(r[3] || '').trim(), id: String(r[4] || '').trim(), status: String(r[7] || '').trim() };
  }).filter(function (p) {
    return p.id && p.ev && ymd.test(p.start) && ymd.test(p.end) && p.status.toLowerCase() !== 'draft';
  });
}

// Breaking Point event id + match start → period id (tab name), or null if no row covers it.
function periodForMatch_(periods, eventId, when) {
  var ev = String(eventId), d = new Date(when);
  if (isNaN(d)) return null;
  var day = Utilities.formatDate(d, PERIOD_TZ, 'yyyy-MM-dd');
  var same = periods.filter(function (p) { return p.ev === ev; });
  var hit = same.filter(function (p) { return p.start <= day && day <= p.end; })[0];
  if (hit) return hit.id;
  return same.length === 1 ? same[0].id : null;  // a rescheduled match of a one-period event still belongs to it
}

// Distinct Breaking Point event ids of all non-Draft periods.
function periodEventIds_(periods) {
  var seen = {};
  periods.forEach(function (p) { seen[p.ev] = 1; });
  return Object.keys(seen);
}

// 12:00 a.m. ET on a yyyy-MM-dd date.
function etMidnight_(ymd) {
  var off = Utilities.formatDate(new Date(ymd + 'T12:00:00Z'), PERIOD_TZ, 'XXX');
  return new Date(ymd + 'T00:00:00' + off);
}

// Monday 12:00 a.m. ET after the given moment (a Sunday night match → the next morning).
function mondayAfter_(d) {
  var dow = Number(Utilities.formatDate(d, PERIOD_TZ, 'u'));   // 1 = Mon … 7 = Sun
  return etMidnight_(Utilities.formatDate(new Date(d.getTime() + (8 - dow) * 86400000), PERIOD_TZ, 'yyyy-MM-dd'));
}

// Breaking Point match list (fetchBp in Code.gs), cached 10 minutes for all scripts. [] when unreachable.
function cachedBp_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('fgbf:bp');
  if (hit) return JSON.parse(hit);
  var bp = fetchBp() || [];
  if (bp.length) try { cache.put('fgbf:bp', JSON.stringify(bp), 600); } catch (e) {}
  return bp;
}

// Lock window per period: from its first pro match (Breaking Point; the start date at 12:00 a.m. ET when no time is
// known yet) until the Monday 12:00 a.m. ET after the later of its end date and its last known match.
function periodWindows_(periods, bp) {
  var by = {};
  periods.forEach(function (p) {
    by[p.id] = { periodId: p.id, name: p.name, from: etMidnight_(p.start), firstKnown: false,
                 last: new Date(etMidnight_(p.end).getTime() + 12 * 3600000) };
  });
  (bp || []).forEach(function (m) {
    var id = periodForMatch_(periods, m.ev, m.start), w = id && by[id], t = new Date(m.start);
    if (!w || isNaN(t)) return;
    if (!w.firstKnown || t < w.from) { w.from = t; w.firstKnown = true; }
    if (t > w.last) w.last = t;
  });
  return Object.keys(by).map(function (k) { var w = by[k]; w.to = mondayAfter_(w.last); return w; })
    .sort(function (a, b) { return a.from - b.from; });
}

// Run from the editor: logs every period, its lock window and how many Breaking Point matches map to it.
function previewPeriods() {
  var periods = seasonPeriods_(), bp = cachedBp_();
  periodWindows_(periods, bp).forEach(function (w) {
    var n = bp.filter(function (m) { return periodForMatch_(periods, m.ev, m.start) === w.periodId; }).length;
    console.log(w.periodId + ' (' + w.name + '): locked ' + Utilities.formatDate(w.from, PERIOD_TZ, 'EEE MMM d h:mm a') +
      (w.firstKnown ? '' : ' (start date; no match time yet)') + ' → ' + Utilities.formatDate(w.to, PERIOD_TZ, 'EEE MMM d h:mm a') +
      ' ET · ' + n + ' BP matches in feed');
  });
}
