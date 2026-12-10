// Search & Destroy plants and defuses from Breaking Point, so nobody types them by hand.
//
// Breaking Point already records plant_count and defuse_count per player per S&D map. They are in the match page's
// embedded data (__NEXT_DATA__), not in the visible text, which is why a chat assistant browsing the page can't see them.
//
// What this does: writes ONE tab, "SnD Objectives", with a row per player per S&D map for the events listed in
// SND_EVENT_PERIODS. It never touches a scoring tab, Lineup Center, or any other tab. The scorer (or a sheet lookup)
// copies Obj from here into the scoring tab's Obj column.
//
// Run previewSnD() first: it logs what it would write and changes nothing.
// refreshSnD() writes the tab. setupSnD() refreshes it every 15 minutes (commissioner approved 2026-12-10).

var SND_TAB = 'SnD Objectives';
// Breaking Point event id → fantasy period tab. Add each new event here (same list as static.json "eventPeriods").
var SND_EVENT_PERIODS = { '1245': 'min1.1' };
// Breaking Point tag (lower case) → name used in the scoring tabs. Add new mismatches here and in js/feedmap.js ALIASES.
var SND_ALIASES = { '04': 'O4', 'joedeceives': 'Decieves', 'deceives': 'Decieves', 'tjhaly': 'Teej', 'tjhaley': 'Teej',
  'nemensions': 'Nemi', 'owakening': 'Owake', 'zvik': 'Vik', 'prodah': 'Prodahh', 'scrappy': 'Scrap' };
// Breaking Point team name → opponent code used in the scoring tabs (same as js/config.js proCodes).
var SND_CODES = { 'FaZe Vegas': 'FV', 'Los Angeles Thieves': 'LAT', 'OpTic Texas': 'TX', 'Cloud9 New York': 'C9NY',
  'Paris Gentle Mates': 'M8', 'Toronto KOI': 'TOR', 'Houston Empire': 'HOU', 'M80 Boston': 'M80', 'Carolina Royal Ravens': 'CAR',
  'Vancouver Surge': 'VAN', 'Miami Heretics': 'MIA', 'Riyadh Falcons': 'RYD', 'Huntsmen': 'HUNT', 'OMiT Brooklyn': 'OMTB',
  'Gentle Pink': 'GP', 'Gentle Green': 'M8G' };
var SND_HEADER = ['Period', 'Series (ET)', 'BP match', 'Map #', 'Team', 'Opponent', 'Player', 'BP tag', 'K', 'D',
  'Plants', 'Defuses', 'Obj', 'Rounds', 'Status'];
// Read by the ChatGPT scorer: written next to the table on every refresh.
var SND_NOTE = 'S&D plants and defuses are filled automatically from Breaking Point by Claude. Nobody enters them by hand. ' +
  'Copy Obj into the scoring tab for every row whose Status is Ready (match the row by Period, Team, Opponent, Player, K, D and Rounds). ' +
  'Ready = Breaking Point has posted that map with plants and defuses (0 is a real zero). Waiting = not posted yet; check again next run. ' +
  'If a Ready value later changes, Breaking Point corrected it: use the new value.';
var SND_MODE = 2; // Breaking Point mode_id for Search & Destroy

function previewSnD() {
  var rows = buildSnDRows_();
  Logger.log(rows.length + ' S&D player-map rows');
  rows.slice(0, 40).forEach(function (r) { Logger.log(r.join(' | ')); });
  return rows.length;
}

function refreshSnD() {
  var rows = buildSnDRows_();
  if (!rows.length) { Logger.log('Nothing from Breaking Point; tab left as it was.'); return 0; }
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var sh = ss.getSheetByName(SND_TAB) || ss.insertSheet(SND_TAB);
  var now = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd HH:mm') + ' ET';
  sh.clearContents();
  sh.getRange(1, 1, 1, SND_HEADER.length).setValues([SND_HEADER]).setFontWeight('bold');
  sh.getRange(2, 1, rows.length, SND_HEADER.length).setValues(rows);
  sh.getRange(1, SND_HEADER.length + 2, 4, 1).setValues([['Last checked (ET)'], [now], ['How to use this tab'], [SND_NOTE]]);
  sh.setFrozenRows(1);
  Logger.log('Wrote ' + rows.length + ' rows to ' + SND_TAB);
  return rows.length;
}

// Every 15 minutes, so the tab is always fresher than the scorer's hourly run.
function setupSnD() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'refreshSnD') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('refreshSnD').timeBased().everyMinutes(15).create();
}

function buildSnDRows_() {
  var rows = [];
  sndMatches_().forEach(function (m) {
    var st = sndMatchState_(m.id);
    if (!st) return;
    var names = {}; names[st.team_1_id] = (st.team1 || {}).name || ''; names[st.team_2_id] = (st.team2 || {}).name || '';
    var series = Utilities.formatDate(new Date(st.datetime), 'America/New_York', 'yyyy-MM-dd HH:mm');
    (st.games || []).forEach(function (g) {
      if (g.mode_id !== SND_MODE) return;
      var stats = (g.player_stats || []).filter(function (p) { return !p.deleted_at; });
      var ready = stats.length >= 8 && stats.every(function (p) { return p.plant_count != null && p.defuse_count != null; });
      stats.forEach(function (p) {
        var team = names[p.team_id] || '', opp = names[p.team_id === st.team_1_id ? st.team_2_id : st.team_1_id] || '';
        var tag = String(p.player_tag || ''), plants = p.plant_count || 0, defuses = p.defuse_count || 0;
        rows.push([SND_EVENT_PERIODS[String(st.event_id)], series, String(st.id), g.game_num, SND_CODES[team] || team,
          SND_CODES[opp] || opp, SND_ALIASES[tag.toLowerCase()] || tag, tag, p.kills, p.deaths, plants, defuses,
          plants + defuses, p.snd_rounds, ready ? 'Ready' : 'Waiting']);
      });
    });
  });
  rows.sort(function (a, b) { return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[3] - b[3] || (a[4] < b[4] ? -1 : 1); });
  return rows;
}

// Completed and live Breaking Point matches in the listed events (live ones so each map shows up as soon as it's posted).
function sndMatches_() {
  var page = function (status) {
    var input = { '0': { json: { seasonId: 2027, status: status, cdlOnly: false, teamIds: [],
      eventIds: Object.keys(SND_EVENT_PERIODS).map(Number), pageSize: 100, slug: 'cod' } } };
    var url = 'https://breakingpoint.gg/api/trpc/cached.matches.fetchMatchesPage?batch=1&input=' + encodeURIComponent(JSON.stringify(input));
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return [];
    var list = (((JSON.parse(res.getContentText())[0] || {}).result || {}).data || {}).json;
    return (list && list.data) || [];
  };
  var now = Date.now();
  return page('completed').concat(page('upcoming_live')).filter(function (m) {
    return SND_EVENT_PERIODS[String(m.event_id)] && (m.status === 'completed' || new Date(m.datetime).getTime() <= now);
  });
}

// The match page's embedded data holds every map's player stats, including plant_count and defuse_count.
function sndMatchState_(id) {
  var res = UrlFetchApp.fetch('https://breakingpoint.gg/match/' + id, { muteHttpExceptions: true, followRedirects: true });
  if (res.getResponseCode() !== 200) return null;
  var m = res.getContentText().match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]).props.pageProps.initialMatchState; } catch (e) { return null; }
}
