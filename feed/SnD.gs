// Search & Destroy plants and defuses from Breaking Point, so nobody types them by hand.
//
// Breaking Point already records plant_count and defuse_count per player per S&D map. They are in the match page's
// embedded data (__NEXT_DATA__), not in the visible text, which is why a chat assistant browsing the page can't see them.
//
// What this does: writes ONE tab, "SnD Objectives", with a row per player per S&D map for every non-Draft period in
// Season Setup (Periods.gs maps each match to its period by event id + date). It never touches a scoring tab, Lineup
// Center, or any other tab. The scorer (or a sheet lookup) copies Obj from here into the scoring tab's Obj column.
//
// Cheap by design (Apps Script allows 90 min/day of trigger time): a finished match whose maps are all Ready is kept
// from the tab and not downloaded again. Live, new or not-yet-Ready matches are fetched every run, and once a day
// (5 a.m. ET) the last 10 days are re-checked so Breaking Point corrections show up in the "Changed" column.
// If Breaking Point or Season Setup can't be read, the tab is left exactly as it was.
//
// Run previewSnD() first: it logs what it would write and changes nothing.
// refreshSnD() writes the tab. setupSnD() refreshes it every 15 minutes (commissioner approved 2026-12-10).

var SND_TAB = 'SnD Objectives';
// Breaking Point tag (lower case) → name used in the scoring tabs. Add new mismatches here and in js/feedmap.js ALIASES.
var SND_ALIASES = { '04': 'O4', 'joedeceives': 'Decieves', 'deceives': 'Decieves', 'tjhaly': 'Teej', 'tjhaley': 'Teej',
  'nemensions': 'Nemi', 'owakening': 'Owake', 'zvik': 'Vik', 'prodah': 'Prodahh', 'scrappy': 'Scrap' };
// Breaking Point team name → opponent code used in the scoring tabs (same as js/config.js proCodes).
var SND_CODES = { 'FaZe Vegas': 'FV', 'Los Angeles Thieves': 'LAT', 'OpTic Texas': 'TX', 'Cloud9 New York': 'C9NY',
  'Paris Gentle Mates': 'M8', 'Toronto KOI': 'TOR', 'Houston Empire': 'HOU', 'M80 Boston': 'M80', 'Carolina Royal Ravens': 'CAR',
  'Vancouver Surge': 'VAN', 'Miami Heretics': 'MIA', 'Riyadh Falcons': 'RYD', 'Huntsmen': 'HUNT', 'OMiT Brooklyn': 'OMTB',
  'Gentle Pink': 'GP', 'Gentle Green': 'M8G' };
var SND_HEADER = ['Period', 'Series (ET)', 'BP match', 'Map #', 'Team', 'Opponent', 'Player', 'BP tag', 'K', 'D',
  'Plants', 'Defuses', 'Obj', 'Rounds', 'Status', 'Changed'];
// Read by the ChatGPT scorer: written next to the table on every refresh.
var SND_NOTE = 'S&D plants and defuses are filled automatically from Breaking Point by Claude. Nobody enters them by hand. ' +
  'Copy Obj into the scoring tab for every row whose Status is Ready (match the row by Period, Team, Opponent, Player, K, D and Rounds). ' +
  'Ready = Breaking Point has posted that map with plants and defuses (0 is a real zero). Waiting = not posted yet; check again next run. ' +
  'If a Ready value later changes, Breaking Point corrected it: the Changed column shows the old Obj and when it changed. ' +
  'A player-map with no row yet is not a zero: treat it as Waiting.';
var SND_MODE = 2; // Breaking Point mode_id for Search & Destroy

function previewSnD() {
  var res = collectSnD_(readSnDTab_(null), true);
  Logger.log(res.rows.length + ' S&D player-map rows · ' + res.fetched + ' match pages fetched · ' + res.failed + ' failed');
  res.rows.slice(-40).forEach(function (r) { Logger.log(r.join(' | ')); });
  return res.rows.length;
}

function refreshSnD() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var sh = ss.getSheetByName(SND_TAB) || ss.insertSheet(SND_TAB);
  var res = collectSnD_(readSnDTab_(sh), false);
  if (!res) { Logger.log('Breaking Point or Season Setup unreachable; tab left as it was.'); return 0; }
  if (!res.rows.length) { Logger.log('No S&D maps yet; tab left as it was.'); return 0; }
  var n = SND_HEADER.length, now = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd HH:mm') + ' ET';
  // Write first, then clear anything below, so the tab is never empty mid-refresh.
  sh.getRange(1, 1, 1, n).setValues([SND_HEADER]).setFontWeight('bold');
  sh.getRange(2, 1, res.rows.length, n).setValues(res.rows);
  var below = sh.getMaxRows() - res.rows.length - 1;
  if (below > 0) sh.getRange(res.rows.length + 2, 1, below, n).clearContent();
  sh.getRange(1, n + 1, 6, 2).clearContent();
  sh.getRange(1, n + 2, 5, 1).setValues([['Last checked (ET)'], [now], ['How to use this tab'], [SND_NOTE],
    ['This run: ' + res.fetched + ' match pages fetched, ' + res.failed + ' failed (kept previous rows)']]);
  sh.setFrozenRows(1);
  Logger.log('Wrote ' + res.rows.length + ' rows; fetched ' + res.fetched + ', failed ' + res.failed);
  return res.rows.length;
}

// Every 15 minutes, so the tab is always fresher than the scorer's hourly run.
function setupSnD() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'refreshSnD') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('refreshSnD').timeBased().everyMinutes(15).create();
}

// Existing rows grouped by Breaking Point match id (column C).
function readSnDTab_(sh) {
  var by = {};
  if (!sh) {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
    sh = ss.getSheetByName(SND_TAB);
  }
  if (!sh || sh.getLastRow() < 2) return by;
  sh.getRange(2, 1, sh.getLastRow() - 1, SND_HEADER.length).getDisplayValues().forEach(function (r) {
    if (r[2]) (by[r[2]] = by[r[2]] || []).push(r);
  });
  return by;
}

// Builds the full table. Returns null when Season Setup or the Breaking Point match list can't be read.
function collectSnD_(old, dryRun) {
  var periods;
  try { periods = seasonPeriods_(); } catch (e) { console.error(e); return null; }
  var list = sndMatches_(periods);
  if (!list) return null;
  var now = Date.now(), et = new Date(Utilities.formatDate(new Date(), 'America/New_York', "yyyy-MM-dd'T'HH:mm:ss"));
  var dailyPass = et.getHours() === 5 && et.getMinutes() < 15;
  var stamp = Utilities.formatDate(new Date(), 'America/New_York', 'MMM d HH:mm') + ' ET';
  var rows = [], fetched = 0, failed = 0, done = {};
  list.forEach(function (m) {
    var id = String(m.id), prev = old[id] || [], age = now - new Date(m.datetime).getTime();
    done[id] = 1;
    var finished = m.status === 'complete' || m.status === 'completed' || !!m.completed_at;  // Breaking Point says "complete"
    var settled = finished && prev.length && age > 12 * 3600000 &&
      prev.every(function (r) { return r[14] === 'Ready'; });
    if (settled && !(dailyPass && age < 10 * 86400000)) { rows = rows.concat(prev); return; }
    fetched++;
    var st = sndMatchState_(id);
    var fresh = st ? rowsForMatch_(st, periods) : null;
    if (!fresh || (!fresh.length && prev.length)) { if (!st) failed++; rows = rows.concat(prev); return; }
    // Corrections: a Ready Obj that changed keeps a note of the old value; older notes carry over.
    var before = {};
    prev.forEach(function (r) { before[r[3] + '|' + r[7]] = r; });
    fresh.forEach(function (r) {
      var p = before[r[3] + '|' + r[7]];
      if (!p) return;
      if (p[14] === 'Ready' && r[14] === 'Ready' && String(p[12]) !== String(r[12])) r[15] = 'Obj was ' + p[12] + ' · ' + stamp;
      else if (p[15]) r[15] = p[15];
    });
    rows = rows.concat(fresh);
  });
  // Rows for matches Breaking Point no longer lists (older pages, an event set back to Draft) are kept, never dropped.
  Object.keys(old).forEach(function (id) { if (!done[id]) rows = rows.concat(old[id]); });
  rows.sort(function (a, b) { return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : Number(a[3]) - Number(b[3]) || (a[4] < b[4] ? -1 : 1); });
  return { rows: rows, fetched: fetched, failed: failed };
}

// One Breaking Point match page → table rows (16 columns).
function rowsForMatch_(st, periods) {
  var rows = [];
  var period = periodForMatch_(periods, st.event_id, st.datetime) || '';
  var names = {}; names[st.team_1_id] = (st.team1 || {}).name || ''; names[st.team_2_id] = (st.team2 || {}).name || '';
  var series = Utilities.formatDate(new Date(st.datetime), 'America/New_York', 'yyyy-MM-dd HH:mm');
  (st.games || []).forEach(function (g) {
    if (g.mode_id !== SND_MODE) return;
    var stats = (g.player_stats || []).filter(function (p) { return !p.deleted_at; });
    var ready = stats.length >= 8 && stats.every(function (p) { return p.plant_count != null && p.defuse_count != null; });
    stats.forEach(function (p) {
      var team = names[p.team_id] || '', opp = names[p.team_id === st.team_1_id ? st.team_2_id : st.team_1_id] || '';
      var tag = String(p.player_tag || ''), plants = p.plant_count || 0, defuses = p.defuse_count || 0;
      rows.push([period, series, String(st.id), g.game_num, SND_CODES[team] || team,
        SND_CODES[opp] || opp, SND_ALIASES[tag.toLowerCase()] || tag, tag, p.kills, p.deaths, plants, defuses,
        plants + defuses, p.snd_rounds, ready ? 'Ready' : 'Waiting', '']);
    });
  });
  return rows;
}

// Completed and live Breaking Point matches of every period that has started (all pages), each with its period.
// Returns null if the list can't be read at all.
function sndMatches_(periods) {
  var today = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd');
  var events = periodEventIds_(periods.filter(function (p) { return p.start <= today; })).map(Number);
  if (!events.length) return [];
  var page = function (status, cursor) {
    var q = { seasonId: 2027, status: status, cdlOnly: false, teamIds: [], eventIds: events, pageSize: 100, slug: 'cod' };
    if (cursor) q.cursor = cursor;
    var url = 'https://breakingpoint.gg/api/trpc/cached.matches.fetchMatchesPage?batch=1&input=' +
      encodeURIComponent(JSON.stringify({ '0': { json: q } }));
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    return (((JSON.parse(res.getContentText())[0] || {}).result || {}).data || {}).json || null;
  };
  var out = [], cursor = null;
  for (var i = 0; i < 20; i++) {             // completed, newest first, 100 a page
    var pg = page('completed', cursor);
    if (!pg) { if (i === 0) return null; break; }
    out = out.concat(pg.data || []);
    if (!pg.nextCursor || !(pg.data || []).length) break;
    cursor = pg.nextCursor;
  }
  var live = page('upcoming_live', null);
  var now = Date.now();
  out = out.concat(((live && live.data) || []).filter(function (m) { return new Date(m.datetime).getTime() <= now; }));
  var seen = {};
  return out.filter(function (m) {
    if (seen[m.id]) return false; seen[m.id] = 1;
    return !!periodForMatch_(periods, m.event_id, m.datetime);
  });
}

// The match page's embedded data holds every map's player stats, including plant_count and defuse_count.
function sndMatchState_(id) {
  try {
    var res = UrlFetchApp.fetch('https://breakingpoint.gg/match/' + id, { muteHttpExceptions: true, followRedirects: true });
    if (res.getResponseCode() !== 200) return null;
    var m = res.getContentText().match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) return null;
    return JSON.parse(m[1]).props.pageProps.initialMatchState;
  } catch (e) { return null; }
}
