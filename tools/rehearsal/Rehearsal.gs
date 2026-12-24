// Minor 1 game-week rehearsal. Runs main's script code against a COPY of the workbook with fake match data.
// Staging only. Nothing is posted to Discord and no live file is opened.
var REH_COPY = '1k7KU-IocrD1gOMuTcCU3CVD3qWh2yQTfZd4oPa2UyXY';
var REH_FILES = ['Periods','Code','SnD','Stats','Lineups','LineupLock','AverageFill','Audit','Standings','Grades','Moves','Roster','Estimates','AllPlay','Discord','Push','Trades','Teams'];

function reh1Lock() { reh_('lock'); }
function reh2Live() { reh_('live'); }
function reh3All() { reh_('all'); }
function reh4Hold() { reh_('hold'); }
function reh5Final() { reh_('final'); }

function reh_(stage) {
  var g = (0, eval)('this');
  REH_FILES.forEach(function (f) {
    var res = UrlFetchApp.fetch('https://raw.githubusercontent.com/arehman1998/fgbf/' + (g.REH_REF || 'main') + '/feed/' + f + '.gs');
    (0, eval)(res.getContentText());
  });
  var props = PropertiesService.getScriptProperties(), before = props.getProperty('NEW_AM_STAGING_SHEET_ID');
  var cache = CacheService.getScriptCache();
  cache.removeAll(['fgbf:periods','fgbf:bp','bp:matches','raw:n','raw:at','snap:fgbf:lock']);
  props.setProperty('SHEET_ID', REH_COPY);
  try {
    var posts = [];
    g.post_ = function (t) { posts.push(t); console.log('WOULD POST: ' + t); };
    g.pushQueue_ = function () {};
    var periods = g.seasonPeriods_();
    // Real Kickoff first-weekend matches, moved 18 days later so they stand in for Minor 1 (Dec 22-24 in the copy).
    var realList = g.sndMatches_(periods), realState = g.sndMatchState_;
    var src = realList.filter(function (m) { var d = Utilities.formatDate(new Date(m.datetime), 'America/New_York', 'yyyy-MM-dd'); return String(m.event_id) === '1245' && d >= '2026-12-04' && d <= '2026-12-06'; })
      .sort(function (a, b) { return new Date(a.datetime) - new Date(b.datetime); });
    var states = src.map(function (m) { return realState(String(m.id)); });
    // Ethan's team sits out, so the auto-sub has something to do.
    var keep = [], dropped = [];
    states.forEach(function (st, i) {
      var has = (st.games || []).some(function (gm) { return (gm.player_stats || []).some(function (p) { return p.player_tag === 'Ethan'; }); });
      (has ? dropped : keep).push({ m: src[i], st: st });
    });
    var half = Math.ceil(keep.length / 2);
    var list = keep.map(function (k, i) {
      var when = new Date(new Date(k.m.datetime).getTime() + 18 * 86400000).toISOString();
      var state = JSON.parse(JSON.stringify(k.st)), done = true;
      if (stage === 'lock') { state.games = []; state.winner_id = null; state.status = 'upcoming'; state.completed_at = null; done = false; }
      if (stage === 'live' && i >= half) { state.games = []; state.winner_id = null; state.status = 'upcoming'; state.completed_at = null; done = false; }
      if ((stage === 'live' && i === half) || (stage === 'hold' && i === keep.length - 1)) {
        // one series in progress: map 1 final, map 2 still being played
        state = JSON.parse(JSON.stringify(k.st));
        state.games = state.games.sort(function (a, b) { return a.game_num - b.game_num; }).slice(0, 2);
        state.games[1].winner_id = null; state.winner_id = null; state.status = 'live'; state.completed_at = null; done = false;
      }
      state.datetime = when;
      return { m: { id: k.m.id, event_id: 1246, datetime: when, status: state.status, completed_at: state.completed_at, winner_id: state.winner_id, best_of: state.best_of,
        team_1_id: k.m.team_1_id, team_2_id: k.m.team_2_id, team1: k.m.team1, team2: k.m.team2, team_1_score: done ? k.m.team_1_score : null, team_2_score: done ? k.m.team_2_score : null, round: k.m.round }, st: state };
    });
    var byId = {}; list.forEach(function (x) { byId[String(x.m.id)] = x.st; });
    var feed = list.map(function (x) { var m = x.m; return { id: String(m.id), ev: 1246, start: m.datetime, round: (m.round || {}).name || '', st: m.status,
      t1: (m.team1 || {}).name || null, t2: (m.team2 || {}).name || null, s1: m.team_1_score, s2: m.team_2_score,
      w: m.winner_id == null ? null : (m.winner_id === m.team_1_id ? 1 : 2), lnx: false }; });
    g.sndMatches_ = function () { return list.map(function (x) { return x.m; }); };
    g.sndMatchState_ = function (id) { return byId[id] || null; };
    g.avgSchedule_ = function (p, stats) { return (stats && stats.matches) || {}; };   // no real upcoming matches in the copy
    g.cachedBp_ = function () { return feed; };
    g.fetchBp = function () { return feed; };
    g.feedBp_ = function () { return feed; };
    ['lineupLock_','runStats_','writeStatsReport_','averageFill_','auditPeriods_','warmFeed_','statsApply_','statsApplyMapColors_','statsDividers_','rankLeague_','gradeAfterFinal_','auditHandoff_'].forEach(function (n) {
      var f = g[n]; if (!f) { console.log('no ' + n); return; }
      g[n] = function () { var t = Date.now(); try { var r = f.apply(null, arguments); SpreadsheetApp.flush(); return r; } finally { var d = Date.now() - t; if (d > 500) console.log('TIME ' + n + ' ' + (d / 1000).toFixed(1) + 's' + (n === 'statsApply_' ? ' for ' + arguments[1].length + ' cells' : '')); } };
    });
    console.log('stage ' + stage + ': ' + list.length + ' matches kept, ' + dropped.length + ' dropped (Ethan\'s team)');
    if (stage === 'lock') { props.deleteProperty('lineupsDone:min1.2'); props.deleteProperty('finalDone:min1.2'); props.deleteProperty('auditHeld:min1.2'); }
    props.setProperty('finalDone:min1.1', 'rehearsal');
    if (stage === 'hold' || stage === 'final') { var a = g.finishWeekNow(); console.log('AUDIT ' + JSON.stringify(a)); }
    else { var n = g.refreshStats(); console.log('refreshStats wrote ' + n); }
    console.log('LOCK ' + JSON.stringify(g.lockState(new Date())));
    var raw = g.buildRaw().raw;
    console.log('FEED scoring rows ' + raw.scoring.length + ', A5 ' + JSON.stringify(raw.lineupSheet[4]) + ', A2 ' + JSON.stringify(raw.lineupSheet[1]));
  } finally { props.setProperty('SHEET_ID', before || ''); cache.removeAll(['fgbf:periods','fgbf:bp','bp:matches','raw:n','raw:at','snap:fgbf:lock']); }
}
