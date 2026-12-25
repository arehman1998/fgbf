/**
 * FGBF public feed — read-only, raw.
 *
 * A standalone Apps Script web app. It opens the league workbook with the
 * deployer's own access and returns the display values of a fixed list of
 * league-facing ranges as JSON. All picking and renaming happens on the site
 * (js/feedmap.js), so site changes never need this script to be redeployed.
 * It never writes to the workbook (the site's lineup and trade POSTs are handled by Lineups.gs/Trades.gs). (Discord.gs, in the same project, adds a 5-minute trigger for Discord pings.)
 *
 * Ranges read: Lineup Center, Standings 2.0, List2.0 U:V (roles), Matchup
 * Center J:K (pro teams), FGBF Status, average2.0 (approved 2026-12-09; its
 * tag-row formulas only, to name pro teams), Season Setup A29:A44 (pro team
 * names only), Season Setup A2:H24 (period name, event id, dates, tab, status), the current scoring tab
 * (named in Lineup Center A2), Transactions, Lineup Submissions A and F (owner + save time, never the picks), the optional Player Status tab
 * (commissioner's roster notes), List2.0 B:C (player season averages, only for the estimates in Estimates.gs), Standings 2.0 M:T unrounded (all-play, AllPlay.gs), and Draft rows 26–32
 * (owner header + picks by round; added 2026-12-14 for the draft recap). Grades.gs adds weekly manager grades (for fun) from
 * Final weeks: scoring-tab summaries, Transactions and processed Trade Proposals rows (all already public).
 * Never read: Commissioner Waivers, Private Lineups, Roster Log, Copy of
 * average2.0, owner emails, waiver responses, Commissioner Desk.
 *
 * Setup: Project Settings → Script properties → add SHEET_ID = <workbook id>.
 */

var TZ = 'America/New_York';
// Speed (2026-12-13): reading the workbook takes many seconds, so a visitor never waits on it if any copy exists.
// The built feed is kept for up to 6 hours. A plain request always gets the kept copy at once (one fast cache read).
// A request with ?fresh=1 rebuilds only if the copy is older than FRESH_SECONDS; the site sends that second request
// in the background and swaps in the result. refreshStats (Stats.gs) also rebuilds right after it writes scores.
var FRESH_SECONDS = 300;  // A ?fresh=1 request re-reads the sheet when the kept copy is older than this (was 60: a 45 s rebuild every minute slowed every other request). Score writes and site writes still force a rebuild.
var KEEP_SECONDS = 21600; // How long a built copy is kept (CacheService maximum, 6 hours).
var CHUNK = 90000;        // Cache entries are capped at 100 KB, so the body is stored in pieces.

function doGet(e) {
  if (e && e.parameter && e.parameter.pushConfig === '1') {
    return json_(JSON.stringify(typeof pushConfig_ === 'function' ? pushConfig_() : {ok:true,available:false}));
  }
  if (e && e.parameter && e.parameter.scoringPeriod) {
    try { return json_(JSON.stringify(finalScoringPeriod_(String(e.parameter.scoringPeriod)))); }
    catch (err) { console.error('Scoring archive: ' + err); return json_('{"ok":false}'); }
  }
  if (e && e.parameter && e.parameter.voteTotals === '1') {
    try { return json_(voteTotals_()); } catch (err) { return json_('{"totals":[]}'); }
  }
  // Owner-chosen team names and logos (Teams.gs).
  if (e && e.parameter && e.parameter.looks === '1') return json_(JSON.stringify(publicTeamLooks_()));
  // Trade analyzer (Trades.gs): a read-only estimate from the kept copy, never a score.
  if (e && e.parameter && e.parameter.trade) {
    var out; try { out = analyzeTrade_(e.parameter); } catch (x) { out = { ok: false, error: 'The analyzer hit an error. Try again.' }; }
    return json_(JSON.stringify(out));
  }
  var cache = CacheService.getScriptCache();
  var fresh = !!(e && e.parameter && e.parameter.fresh);
  var body = readCache(cache), at = Number(cache.get('raw:at') || 0);
  var stale = !body || Date.now() - at > FRESH_SECONDS * 1000;
  // Only one rebuild at a time: while one runs, everyone else gets the kept copy.
  if (body && (!fresh || !stale || cache.get('raw:building'))) return json_(body);
  return json_(warmFeed_(cache) || body);
}

// Public history is restricted to scoring tabs published Final in Standings 2.0.
function finalScoringPeriod_(periodId) {
  if (!periodId || periodId.length > 48) return {ok:false};
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var standings = ss.getSheetByName('Standings 2.0');
  var rows = standings.getRange(2, 13, Math.min(199,standings.getMaxRows()-1), 8).getDisplayValues().filter(function (r) {
    return String(r[1]).trim() === periodId && r[2] && r[3];
  });
  if (!rows.length || !rows.every(function (r) { return String(r[6]).trim().toLowerCase() === 'final'; })) return {ok:false};
  var tab = ss.getSheetByName(periodId);
  if (!tab) return {ok:false};
  // Only score summaries and stat blocks are needed. The lineup area (R:Z) goes apart: the Final starters, after auto-subs.
  var values = tab.getRange(1, 1, Math.min(420,tab.getMaxRows()), Math.min(160,tab.getMaxColumns())).getDisplayValues();
  var lineup = values.slice(0,12).map(function (r) { return r.slice(17,26); });
  for (var i=0; i<Math.min(25,values.length); i++) values[i] = values[i].slice(0,12);
  return {ok:true, periodId:periodId, scoring:trim(values), lineup:lineup};
}

function json_(body) { return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON); }

// Re-read the sheet and keep the result. Returns the body, or null if the build failed.
function warmFeed_(cache) {
  cache = cache || CacheService.getScriptCache();
  try { cache.put('raw:building', '1', 90); } catch (e) {}
  try {
    var body = JSON.stringify(buildRaw());
    writeCache(cache, body);
    return body;
  } catch (e) { console.error('feed build: ' + e); return null; }
  finally { try { cache.remove('raw:building'); } catch (e) {} }
}

// The one-request reader (FastRead.gs) is much quicker. If it fails for any reason, read the sheet the old way.
function buildRaw() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('Set the SHEET_ID script property.');
  if (typeof fastReader_ === 'function') {
    try { return buildRawFrom_(id, fastReader_(id)); } catch (e) { console.error('fast read: ' + e); }
  }
  return buildRawFrom_(id, sheetReader_(id));
}

// Reads cell by cell through SpreadsheetApp. values/formulas/raw(tab, firstRow, firstCol, rows, cols) return full
// rectangles clamped to the tab's size ([] for a missing tab), so a smaller tab never errors.
function sheetReader_(id) {
  var ss = SpreadsheetApp.openById(id);
  var get = function (method) {
    return function (tab, r, c, nr, nc) {
      var sh = ss.getSheetByName(tab); if (!sh) return [];
      nr = Math.min(nr, sh.getMaxRows() - r + 1); nc = Math.min(nc, sh.getMaxColumns() - c + 1);
      return nr > 0 && nc > 0 ? sh.getRange(r, c, nr, nc)[method]() : [];
    };
  };
  return { name: 'slow', book: ss, prefetch: function () {}, values: get('getDisplayValues'), formulas: get('getFormulas'), raw: get('getValues') };
}

function buildRawFrom_(id, reader) {
  // Where a rebuild's time goes, one Executions log line per build.
  var last = Date.now(), steps = [];
  var mark = function (name) { var t = Date.now(); steps.push(name + ' ' + (t - last)); last = t; };
  // Weekly grades open the workbook themselves, and only when a week still needs grading.
  var opened = reader.book || null;
  var ss = { getSheetByName: function (n) { return (opened || (opened = SpreadsheetApp.openById(id))).getSheetByName(n); } };
  var read = function (tab, r, c, nr, nc) {
    try { return trim(reader.values(tab, r, c, nr, nc)); } catch (e) { if (reader.name === 'fast') throw e; return []; }
  };
  reader.prefetch({ values: [['Lineup Center', 1, 1, 60, 15]] });
  var lineupSheet = read('Lineup Center', 1, 1, 60, 15);
  var periodTab = String((lineupSheet[1] || [])[0] || '').split('•')[1];
  // Every other range in one request each for text, formulas and unrounded numbers.
  reader.prefetch({
    values: [['Trade Proposals', 2, 1, 299, 12], ['Standings 2.0', 1, 1, 1, 40], ['Standings 2.0', 2, 1, 199, 40], ['average2.0', 1, 1, 500, 200],
      ['List2.0', 2, 2, 399, 2], ['List2.0', 1, 21, 1, 6], ['List2.0', 2, 21, 399, 6], ['Matchup Center', 2, 10, 199, 2], ['FGBF Status', 1, 1, 60, 4],
      ['Season Setup', 29, 1, 32, 1], ['Season Setup', 29, 1, 32, 2], ['Season Setup', 2, 1, 23, 8], ['Transactions', 2, 1, 299, 6],
      ['Lineup Submissions', 2, 1, 20, 6], ['Player Status', 2, 1, 199, 4], ['Draft', 26, 1, 7, 20], ['Rosters 2.0', 2, 21, 199, 1]]
      .concat(periodTab ? [[String(periodTab).trim(), 1, 1, 420, 160]] : []),
    formulas: [['average2.0', 1, 1, 500, 200], ['Season Setup', 29, 1, 32, 2]],
    raw: [['Standings 2.0', 2, 13, 199, 8]]
  });
  mark('lineup');

  var avgVals = reader.values('average2.0', 1, 1, 500, 200), allForms = reader.formulas('average2.0', 1, 1, 500, 200);
  if (!avgVals.length) throw new Error('average2.0 is missing');
  // Only the block tag rows' formulas (they name the pro team / opponent); nothing else.
  var avgForms = avgVals.map(function (r, i) { return String(r[2] || '').trim().toLowerCase() === 'avg' ? allForms[i].map(onlyFormula_) : []; });
  mark('averages');

  var tradeRows = read('Trade Proposals', 2, 1, 299, 12);
  var standingsHead = read('Standings 2.0', 1, 1, 1, 40)[0] || [], standings = read('Standings 2.0', 2, 1, 199, 40);
  // Estimates (Estimates.gs): projections, power rankings, playoff odds. Forecasts only; never a result.
  var estimates = null;
  try { estimates = estimates_({ lineupSheet: lineupSheet, standingsHead: standingsHead, standings: standings }, read('List2.0', 2, 2, 399, 2)); }
  catch (e) { console.error('estimates: ' + e); }
  // All-play records + schedule luck (AllPlay.gs), from Final weekly totals. Standings 2.0 M:T read with getValues so the
  // points are unrounded (ties are decided on unrounded scores). Not official; the site shows it apart from the standings.
  var allPlay = null;
  try { allPlay = allPlay_(reader.raw('Standings 2.0', 2, 13, 199, 8)); }
  catch (e) { console.error('allplay: ' + e); }
  mark('standings');

  var out = {
    schema: 2,
    raw: {
      lineupSheet: lineupSheet,
      standingsHead: standingsHead,
      standings: standings,
      estimates: estimates,
      // Weekly manager grades (Grades.gs): for fun, Final weeks only, finished values kept in Script Properties.
      grades: (function () { try { return gradesFeed_(ss, standings); } catch (e) { console.error('grades: ' + e); return null; } })(),
      allPlay: allPlay,
      // List2.0 U:Z: Player | Role | Role source | Pro/AM (the AM column is found by its header on the site).
      roleHead: read('List2.0', 1, 21, 1, 6)[0] || [],
      roleRows: read('List2.0', 2, 21, 399, 6),
      proRows: read('Matchup Center', 2, 10, 199, 2),
      status: read('FGBF Status', 1, 1, 60, 4),
      avgVals: trim(avgVals), avgForms: trim(avgForms),
      proNames: read('Season Setup', 29, 1, 32, 1).map(function (r) { return r[0]; }),
      // Newly qualified AM logos use approved direct BP/CDL asset URLs. Never
      // publish arbitrary formulas or unrelated workbook data.
      teamRev: Number(PropertiesService.getScriptProperties().getProperty('TEAM_LOOK_REV') || 0),
      teamAssets: (function(){
        if(typeof newAmTrustedLogo_!=='function')return [];
        var v=reader.values('Season Setup',29,1,32,2),f=reader.formulas('Season Setup',29,1,32,2);
        return v.map(function(row,i){
          var match=String(f[i][1]||'').match(/^=IMAGE\("([^"]+)"\)$/i);
          return row[0]&&match&&newAmTrustedLogo_(match[1])?[row[0],match[1]]:null;
        }).filter(Boolean);
      })(),
      // Periods (approved 2026-12-10): name | BP event id | start | end | tab | status. Rows 2–24 only.
      seasonPeriods: read('Season Setup', 2, 1, 23, 8).map(function (r) { return [r[0], r[1], r[2], r[3], r[4], r[7]].map(function (v) { return v == null ? '' : v; }); }),
      scoring: periodTab ? read(String(periodTab).trim(), 1, 1, 420, 160) : [],
      bp: feedBp_(),
      transactions: read('Transactions', 2, 1, 299, 6),
      // Trades (approved 2026-12-11): only rows the whole league may see. Offers not yet accepted stay private.
      trades: tradeRows.filter(function (r) { return TRADE_PUBLIC.indexOf(String(r[6] || '').trim()) >= 0; })
        .map(function (r) { return [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10]]; }),
      // Only a number per owner (open offers sent to them), for the red badge on the Trades tab. No players, no senders.
      tradeInbox: tradeRows.reduce(function (o, r) { if (String(r[6] || '').trim() === 'Proposed' && r[3]) o[String(r[3]).trim()] = (o[String(r[3]).trim()] || 0) + 1; return o; }, {}),
      // Lineup save times (approved for the My Team dashboard, 2026-12-14): Lineup Submissions col A owner and col F "Saved (ET)"
      // only. The starter picks in cols B:E stay private and are never read here.
      lineupSaved: read('Lineup Submissions', 2, 1, 20, 6).filter(function (r) { return r[0] && r[5]; }).map(function (r) { return [r[0], r[5]]; }),
      // Pro roster news (Roster.gs): Breaking Point transfers since TRANSFERS_SINCE, and the commissioner's optional
      // "Player Status" tab (Player | Status | Note | Updated). The site flags rostered players from these.
      transfers: cachedTransfers_(),
      playerStatus: read('Player Status', 2, 1, 199, 4),
      // Waivers list (Rosters 2.0 col U, maintained by Moves): players on waivers right now. Names only.
      // Draft board (Draft tab rows 26–32: owner header row + one row per round, names only). History page draft recap.
      draft: read('Draft', 26, 1, 7, 20),
      newAm: typeof readNewAmPublic_ === 'function' ? readNewAmPublic_() : [],
      waivers: read('Rosters 2.0', 2, 21, 199, 1).map(function (r) { return r[0]; }).filter(String),
      // Who runs the league: empty for this workbook, or closed / live (Backend.gs).
      backendMode: typeof backendMode_ === 'function' ? backendMode_() : '',
      updatedAt: Utilities.formatDate(DriveApp.getFileById(id).getLastUpdated(), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
      // When this copy was read from the sheet (the site uses it to decide whether to ask for a fresher one).
      builtAt: Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX")
    }
  };
  mark('rest');
  console.log('feed build ms (' + reader.name + '): ' + steps.join(', '));
  return out;
}

function onlyFormula_(f) { return typeof f === 'string' && f.charAt(0) === '=' ? f : ''; }

// Breaking Point match list (public site data): recent results and upcoming/bracket series, so the site can show
// series wins/losses and fill bracket opponents without anyone editing a file. Fails quietly (site falls back).
function fetchBp() {
  var page = function (status) {
    var input = { '0': { json: { seasonId: 2027, status: status, cdlOnly: false, teamIds: [], eventIds: [], pageSize: 60, slug: 'cod' } } };
    var url = 'https://breakingpoint.gg/api/trpc/cached.matches.fetchMatchesPage?batch=1&input=' + encodeURIComponent(JSON.stringify(input));
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return [];
    return ((JSON.parse(res.getContentText())[0] || {}).result || {}).data.json.data || [];
  };
  try {
    return page('completed').concat(page('upcoming_live')).map(function (m) {
      return { id: String(m.id), ev: m.event_id, start: m.datetime, round: (m.round || {}).name || '', st: m.status,
        t1: (m.team1 || {}).name || null, t2: (m.team2 || {}).name || null, s1: m.team_1_score, s2: m.team_2_score,
        w: m.winner_id == null ? null : (m.winner_id === m.team_1_id ? 1 : 2), lnx: m.loser_next_match_id != null };
    });
  } catch (e) { return null; }
}

// Breaking Point changes slowly next to the sheet, so keep its list for 3 minutes: two web calls fewer per rebuild.
function feedBp_() {
  var c = CacheService.getScriptCache(), hit = c.get('bp:matches');
  if (hit) try { return JSON.parse(hit); } catch (e) {}
  var m = fetchBp();
  if (m && m.length) try { c.put('bp:matches', JSON.stringify(m), 180); } catch (e) {}
  return m;
}

// Drop trailing empty cells and rows to keep the response small.
function trim(rows) {
  var out = rows.map(function (r) { var n = r.length; while (n && (r[n - 1] === '' || r[n - 1] == null)) n--; return r.slice(0, n); });
  var m = out.length; while (m && !out[m - 1].length) m--;
  return out.slice(0, m);
}

function readCache(cache) {
  var n = Number(cache.get('raw:n') || 0);
  if (!n) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push('raw:' + i);
  var got = cache.getAll(keys), out = '';
  for (var j = 0; j < n; j++) { if (got[keys[j]] == null) return null; out += got[keys[j]]; }
  return out;
}
function writeCache(cache, body) {
  var parts = {}, n = Math.ceil(body.length / CHUNK);
  for (var i = 0; i < n; i++) parts['raw:' + i] = body.substr(i * CHUNK, CHUNK);
  parts['raw:n'] = String(n);
  parts['raw:at'] = String(Date.now());
  try { cache.putAll(parts, KEEP_SECONDS); } catch (e) { /* serve uncached */ }
}
