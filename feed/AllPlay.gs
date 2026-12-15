/**
 * All-play records and schedule luck, for the site's League > All-play page. NOT official standings.
 *
 * All-play: every Final week, each team is scored as if it had played all 7 other teams that week. A higher
 * weekly total is a win, a lower one a loss, an exactly equal one a tie (half a win). Totals are the
 * UNROUNDED Points values from Standings 2.0 (column Q, read with getValues), so two teams that show the
 * same score at two decimals can still split a win and a loss, as in the real result.
 *
 * Expected wins = sum over Final weeks of (all-play wins + half the all-play ties) / 7.
 * Schedule luck = actual wins (from Standings 2.0 Result, a tie counts half) minus expected wins.
 * Positive = more wins than the scores alone would suggest (a kind schedule); negative = unlucky.
 *
 * Only weeks where every row is Final and has points are counted, and only regular-season weeks (1–19).
 * Nothing here is written to the workbook and nothing here decides a real result: the site only shows
 * these finished numbers, and the real W–L shown beside them comes straight from Standings 2.0 Result.
 */

var AP_VERSION = 1;
var AP_REG_WEEKS = 19;  // Regular season: weeks 1–19. Playoffs (4.3) are not all-play weeks.

// rows = Standings 2.0 M2:T (getValues, unrounded): week | tab | owner | opponent | points | against | publication | result.
function allPlay_(rows) {
  var key = function (v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  var num = function (v) { if (typeof v === 'number') return isFinite(v) ? v : null;
    var t = String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''); var n = Number(t); return t === '' || !isFinite(n) ? null : n; };
  var r2 = function (n) { return Math.round(n * 100) / 100; };

  // Group the weekly rows by week number.
  var byWeek = {};
  (rows || []).forEach(function (r) {
    var wk = num(r[0]), owner = key(r[2]);
    if (!wk || !owner || !r[3]) return;
    (byWeek[wk] = byWeek[wk] || []).push({ owner: owner, pts: num(r[4]), fin: key(r[6]) === 'final', res: key(r[7]).charAt(0) });
  });

  // A week counts only when it is regular season and every team's row is Final with points.
  var weeks = Object.keys(byWeek).map(Number).filter(function (wk) {
    var ws = byWeek[wk];
    return wk <= AP_REG_WEEKS && ws.length >= 2 && ws.every(function (x) { return x.fin && x.pts != null; });
  }).sort(function (a, b) { return a - b; });

  var tot = {};
  var get = function (id) { return tot[id] = tot[id] || { teamId: id, w: 0, l: 0, t: 0, aw: 0, al: 0, at: 0, exp: 0, pf: 0, weeks: 0 }; };
  var last = null;
  weeks.forEach(function (wk) {
    var ws = byWeek[wk], opps = ws.length - 1, week = [];
    ws.forEach(function (a) {
      var w = 0, l = 0, t = 0;
      ws.forEach(function (b) { if (b === a) return; if (a.pts > b.pts) w++; else if (a.pts < b.pts) l++; else t++; });
      var s = get(a.owner);
      s.w += w; s.l += l; s.t += t; s.exp += (w + t / 2) / opps; s.pf += a.pts; s.weeks++;
      if (a.res === 'w') s.aw++; else if (a.res === 'l') s.al++; else if (a.res === 't') s.at++;
      week.push({ teamId: a.owner, w: w, l: l, t: t, points: r2(a.pts) });
    });
    week.sort(function (x, y) { return (y.w + y.t / 2) - (x.w + x.t / 2); });
    last = { week: wk, rows: week };
  });

  var out = Object.keys(tot).map(function (id) {
    var s = tot[id], games = s.w + s.l + s.t;
    return { teamId: id, w: s.w, l: s.l, t: s.t, pct: games ? r2((s.w + s.t / 2) / games * 100) : null,
      actual: { w: s.aw, l: s.al, t: s.at }, expW: r2(s.exp), luck: r2(s.aw + s.at / 2 - s.exp), weeks: s.weeks, _pf: s.pf };
  });
  // Order: all-play win share, then total points (unrounded). This order is for this page only.
  out.sort(function (x, y) { return (y.w + y.t / 2) - (x.w + x.t / 2) || y._pf - x._pf; });
  out.forEach(function (o, i) { o.rank = i + 1; delete o._pf; });

  return { v: AP_VERSION, weeks: weeks, through: weeks.length ? weeks[weeks.length - 1] : null, rows: out, lastWeek: last };
}
