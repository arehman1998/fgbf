// Rehearsal of the backend switch and the way back (ROLLBACK.md in fgbf-backend) on a COPY of the workbook and copies of
// the eight private lineup files. Staging script project only. Nothing is posted to Discord and no live file is written.
// The real league is only read. Going live is rehearsed against the Test league, which the steps say when to close.
var SWR_COPY = '1oZ2IT0maK6eZ4Ppm6dfoN4C7fTub_sXHAkXK7NsxHsA';
var SWR_LINEUPS = {
  ar: '1267H-yTagi-a0Kx_8gLpwQjIW4LooRSJXHPE5M-9V2I', chin: '13ly3nMaN78WBMGuFbW0B1FwzDW_iDKGo6dEEF-WF16M',
  huq: '1aPkcyaGT-CzAIvhmDstevkA1Zoo8qN4b3LcL6XzkHPE', ilya: '11z5E7idbczsbQj-5GnuvXtydtnusTxxsxUTh9ywVqF0',
  lij: '1B7RZJ2vjeuvPzVWtFmNHzO5ItQB8R2GgcpKKA8llCms', roho: '1pphIiySUjyw9y4Tg3SV_22dQ8kPlZw3vynaLwYnqlYw',
  shah: '1qpVwCssZhzlGEJhZp4qsz7UMWZht7I7TDqu-4lT800w', tan: '1vRI4gjvg0GrfgwYk5LTapqt-66U5QIoXD-880ZsL1JA'
};
var SWR_TEST_FEED = 'https://zjtedgqdhfzacrcpfaap.supabase.co/functions/v1/feed/test';
// The scripts rehearsed, pinned so a run can be repeated. Change it only to rehearse newer code.
var SWR_SOURCE = 'ea297480e4bba679d4080b756a0210582c324c37';
var SWR_FILES = ['Periods','Code','SnD','Stats','Lineups','LineupLock','AverageFill','Audit','Standings','Grades','Moves','Roster','Estimates','AllPlay','Discord','Push','Trades','Teams','Chat','Backend'];

// Loads the scripts, points them at the copies, runs one step, and puts this project's own SHEET_ID back.
function swr_(step) {
  console.log('Scripts from fgbf ' + SWR_SOURCE);
  var g = (0, eval)('this'), live = {};
  SWR_FILES.forEach(function (f) {
    (0, eval)(UrlFetchApp.fetch('https://raw.githubusercontent.com/arehman1998/fgbf/' + SWR_SOURCE + '/feed/' + f + '.gs').getContentText());
  });
  Object.keys(g.LINEUP_FILES).forEach(function (t) { live[g.LINEUP_FILES[t]] = 1; });
  g.LINEUP_FILES = SWR_LINEUPS;
  Object.keys(g.OWNER_NAMES).forEach(function (t) { if (!SWR_LINEUPS[t] || live[SWR_LINEUPS[t]]) throw new Error('No safe lineup copy for ' + t); });
  g.post_ = function (text) { console.log('WOULD POST: ' + text); };
  g.notify_ = function (text) { console.log('WOULD POST: ' + text); };
  g.pushQueue_ = function () {};
  var props = PropertiesService.getScriptProperties(), before = props.getProperty('SHEET_ID');
  var clear = function () { CacheService.getScriptCache().removeAll(['fgbf:periods','fgbf:bp','bp:matches','raw:n','raw:at','snap:fgbf:lock','moves:v2:snap','trade:snap']); };
  clear(); props.setProperty('SHEET_ID', SWR_COPY);
  try { step(g, props); }
  finally { if (before) props.setProperty('SHEET_ID', before); else props.deleteProperty('SHEET_ID'); clear(); }
}

// Passes only when f throws the expected refusal: any other error, or none, fails the step.
function swrRefused_(what, expected, f) {
  try { f(); } catch (e) {
    if (e.message.indexOf(expected) !== 0) throw new Error('WRONG refusal: ' + what + ' → ' + e.message);
    console.log('OK, refused: ' + what + ' → ' + e.message); return;
  }
  throw new Error('NOT refused: ' + what);
}

// Passes only when the copy and the backend's feed hold the same rosters, moves and waivers.
function swrEqual_(g, when) {
  var plan = g.backendStatus();
  if (plan.error || !g.backendSame_(plan)) throw new Error('NOT equal ' + when + ': ' + (plan.error || JSON.stringify(plan)));
  console.log('OK, equal ' + when);
}

// 1. The real workbook's copy against the real league on the backend, which stays closed: compare, close, refuse to go live,
// refuse to reopen while the comparison can't run, then reopen.
function swr1Real() { swr_(function (g, props) {
  props.deleteProperty('BACKEND_MODE'); props.deleteProperty('BACKEND_FEED_URL');
  swrEqual_(g, 'at the start');
  g.backendClose();
  console.log('While closed, a save answers: ' + JSON.stringify(g.backendBlocks_('save')));
  swrRefused_('going live while the backend is closed',
    'Still closed: the backend does not say it is open. Run private.open_league first.', function () { g.backendGoLive(); });
  var sh = SpreadsheetApp.openById(SWR_COPY).getSheetByName('Rosters 2.0'), rosters = g.readRosters_(g.backendWorkbook_(), 'Rosters 2.0');
  var spot = rosters.ar[0], cell = sh.getRange(spot.row, spot.col), was = cell.getValue();
  cell.clearContent(); SpreadsheetApp.flush();   // five players: the comparison can't run
  try { swrRefused_('reopening when the two sides can\'t be compared',
    'Still closed: the backend can\'t be compared, so moves made there could be missed: AR does not have 6 players on both sides', function () { g.backendReopen(); }); }
  finally { cell.setValue(was); SpreadsheetApp.flush(); }
  cell.setValue(rosters.chin[0].name); SpreadsheetApp.flush();
  try { swrRefused_('reopening with a player on two teams',
    'Still closed: the backend can\'t be compared, so moves made there could be missed: ' + rosters.chin[0].name + ' is listed twice on the workbook\'s rosters', function () { g.backendReopen(); }); }
  finally { cell.setValue(was); SpreadsheetApp.flush(); }
  g.backendReopen();
  console.log('Mode now: "' + g.backendMode_() + '"');
  swrEqual_(g, 'at the end');
}); }

// 1b. Before step 2, after moves were tried in the Test league: copies them into the workbook copy, as the 5-minute trigger would,
// so step 2 starts equal. Leaves the mode empty.
function swr1Level() { swr_(function (g, props) {
  props.setProperty('BACKEND_FEED_URL', SWR_TEST_FEED); props.setProperty('BACKEND_MODE', 'live');
  try {
    g.backendTick_();
    swrEqual_(g, 'after the Test league\'s earlier moves were copied');
    var sh = SpreadsheetApp.openById(SWR_COPY).getSheetByName('Transactions'), n = sh.getLastRow();
    console.log('Last moves: ' + JSON.stringify(sh.getRange(Math.max(2, n - 7), 1, Math.min(8, n - 1), 6).getDisplayValues()));
  } finally { props.deleteProperty('BACKEND_MODE'); }
}); }

// 2. Close the copy and go live, following the Test league.
function swr2Live() { swr_(function (g, props) {
  props.setProperty('BACKEND_FEED_URL', SWR_TEST_FEED);
  swrEqual_(g, 'at the start');
  if (!g.backendMode_()) g.backendClose();
  g.backendGoLive();
  console.log('Mode now: "' + g.backendMode_() + '"');
  swrEqual_(g, 'at the end');
}); }

// 3. Copy the backend's moves into the workbook copy, as the 5-minute trigger would.
function swr3Copy() { swr_(function (g, props) {
  g.backendTick_();
  console.log('BACKEND_COPY ' + props.getProperty('BACKEND_COPY'));
  swrEqual_(g, 'after the copy');
  var sh = SpreadsheetApp.openById(SWR_COPY).getSheetByName('Transactions'), n = sh.getLastRow();
  console.log('Last moves: ' + JSON.stringify(sh.getRange(Math.max(2, n - 2), 1, Math.min(3, n - 1), 6).getDisplayValues()));
  console.log('AR lineup copy B7:D12: ' + JSON.stringify(SpreadsheetApp.openById(SWR_LINEUPS.ar).getSheetByName('Lineup').getRange('B7:D12').getDisplayValues()));
}); }

// 4. The way back, after private.close_league on the Test league.
function swr4Back() { swr_(function (g, props) {
  g.backendRollback();
  console.log('Mode now: "' + g.backendMode_() + '", a save answers: ' + JSON.stringify(g.backendBlocks_('save')));
  swrEqual_(g, 'after the way back');
  props.deleteProperty('BACKEND_FEED_URL'); props.deleteProperty('BACKEND_COPY');
}); }
