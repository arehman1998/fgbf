/**
 * The new backend and this script: which of the two runs the league, and the copy that keeps the workbook current as a
 * live backup after the switch. Off until the commissioner switches (BACKEND_MODE is empty): until then only backendWatch_ runs, which changes nothing.
 *
 * BACKEND_MODE (script property):
 *   (empty)  The workbook runs the league, as always.
 *   closed   Nobody can change anything here: no saves, claims, trades or chat, and no claim or trade runs. Only for the
 *            minutes of the switch, while the backend takes its last copy. Scoring, the audit and Discord go on.
 *   live     The backend runs the league. This script copies its rosters, moves, waiver order and locked starters into
 *            the workbook, which keeps scoring. The backend sends its own phone alerts, so those are not sent twice.
 * The order of steps, both ways, is in ROLLBACK.md in the fgbf-backend repository.
 *
 * It reads only the backend's public feed. That feed never holds unlocked picks, pending claims or open offers, so those
 * can't be copied: backendClose() refuses while there are any here, and owners enter them again after a switch back.
 */
var BACKEND_FEED = 'https://zjtedgqdhfzacrcpfaap.supabase.co/functions/v1/feed';
// Phone alerts the backend sends itself. Discord posts still come from here.
var BACKEND_PUSH = ['lock','tradeOffer','tradeReview','tradeVeto','tradeProcessed','tradeCancelled','newAmStart','newAmClear','waiver','fa','sub','final','gameDay','roster','chatLeague','chatDirect'];

function backendMode_() {
  var m = String(PropertiesService.getScriptProperties().getProperty('BACKEND_MODE') || '');
  return m === 'closed' || m === 'live' ? m : '';
}

// The answer for an owner action that may not run here now, or null. Opening a tab and signing in or out still work.
function backendBlocks_(action) {
  var mode = backendMode_();
  if (!mode || /^(load|owner_auth|moves_receipt)$|_load$|^owner_session_|^push_unregister$/.test(action)) return null;
  return { ok: false, error: mode === 'closed' ? 'The league is moving to its new system. Nothing was saved. Try again in a little while.'
    : 'The league has moved to its new system. Nothing was saved here. Reload the page.' };
}

// ── Steps, run from the editor ────────────────────────────────────────────

function backendStatus() {
  var props = PropertiesService.getScriptProperties();
  Logger.log('Mode: ' + (backendMode_() || 'workbook runs the league') + ' · last copy: ' + (props.getProperty('BACKEND_COPY') || 'never'));
  var plan = backendPlan_(backendFeed_(), backendBook_());
  Logger.log(plan.error ? 'Copy would stop: ' + plan.error : backendSame_(plan) ? 'The workbook equals the backend.' : 'Would change: ' + JSON.stringify(plan, null, 1));
  return plan;
}

// 1. Before the claims window opens: stop every change here.
function backendClose() {
  if (backendMode_()) throw new Error('Already ' + backendMode_() + '.');
  var guard = LockService.getUserLock();   // the lock every owner write and claim run holds
  if (!guard.tryLock(30000)) throw new Error('The league is busy. Try again.');
  try {
    var ss = backendWorkbook_(), waiting = [];
    var count = function (tab, col, status) {
      var sh = ss.getSheetByName(tab), n = sh && sh.getLastRow() > 1 ? sh.getRange(2, col, sh.getLastRow() - 1, 1).getDisplayValues()
        .filter(function (r) { return String(r[0]).trim() === status; }).length : 0;
      if (n) waiting.push(n + ' ' + tab + ' rows are ' + status);
    };
    count(CLAIMS_TAB, 8, 'Pending'); count(TRADES_TAB, 7, 'Proposed'); count(TRADES_TAB, 7, 'Under review');
    if (waiting.length) throw new Error('Not closed. These would be lost: ' + waiting.join('; ') + '.');
    PropertiesService.getScriptProperties().setProperty('BACKEND_MODE', 'closed');
  } finally { guard.releaseLock(); }
  backendRefreshFeed_();
  Logger.log('Closed. The backend can take its last copy now.');
}

// 2. Once the backend has that copy and is open: follow it from here on.
function backendGoLive() {
  if (backendMode_() !== 'closed') throw new Error('Run backendClose first.');
  var feed = backendFeed_(true);
  if (feed.backend !== true || feed.movesOpen !== true) throw new Error('Still closed: the backend does not say it is open. Run private.open_league first.');
  var book = backendBook_(), plan = backendPlan_(feed, book);
  if (plan.error) throw new Error('Still closed: ' + plan.error);
  // Owners may have moved players there already. Those moves must explain every difference, not just some of them.
  var odd = backendUnexplained_(feed, book, plan);
  if (odd) throw new Error('Still closed: the backend differs without a move that explains it: ' + odd);
  PropertiesService.getScriptProperties().setProperty('BACKEND_MODE', 'live');
  backendRefreshFeed_();
  Logger.log('Live. The workbook now follows the backend.');
}

// Undo step 1 when the switch is called off before the backend opened. Once it was open, backendRollback is the way back.
function backendReopen() {
  if (backendMode_() !== 'closed') throw new Error('Only for a workbook that is closed. To switch back, use backendRollback.');
  var feed = backendFeed_(true);
  if (feed.backend !== true || feed.movesOpen !== false) throw new Error('Still closed: the backend is open, or does not say. Run private.close_league, then backendRollback.');
  // Moves made there while it was open would be lost.
  var plan = backendPlan_(feed, backendBook_());
  if (plan.error) throw new Error('Still closed: the backend can\'t be compared, so moves made there could be missed: ' + plan.error);
  if (plan.log.length) throw new Error('Still closed: the backend has ' + plan.log.length + ' moves this workbook lacks. Run backendRollback.');
  PropertiesService.getScriptProperties().deleteProperty('BACKEND_MODE');
  backendRefreshFeed_();
  Logger.log('The workbook runs the league again.');
}

// Switching back: the backend must be closed first, so nothing changes there after this last copy. Works from live, and from
// closed when the backend was opened but backendGoLive never ran.
function backendRollback() {
  var mode = backendMode_();
  if (!mode) throw new Error('The backend is not live.');
  var guard = LockService.getUserLock();
  if (!guard.tryLock(30000)) throw new Error('The league is busy. Try again.');
  try {
    var feed = backendFeed_(true);
    if (feed.movesOpen !== false) throw new Error('Close the backend first (private.close_league), and wait a minute.');
    if (mode === 'closed') {   // never live: anything but the backend's own moves means its copy is the older one
      var book = backendBook_(), plan = backendPlan_(feed, book);
      if (plan.error) throw new Error('Still closed: ' + plan.error);
      var odd = backendUnexplained_(feed, book, plan);
      if (odd) throw new Error('Still closed: the backend differs without a move that explains it: ' + odd + ' If it was never opened, run backendReopen.');
    }
    backendCopy_(feed);
    SpreadsheetApp.flush();
    var left = backendPlan_(feed, backendBook_());
    if (left.error || !backendSame_(left)) throw new Error('The last copy is not complete, so the workbook stays ' + mode + ': ' + (left.error || JSON.stringify(left)));
    PropertiesService.getScriptProperties().deleteProperty('BACKEND_MODE');
  } finally { guard.releaseLock(); }
  backendRefreshFeed_();
  Logger.log('The workbook runs the league again. Owners must save their lineups and enter claims and offers again.');
}

// ── The copy ──────────────────────────────────────────────────────────────

// From discordTick, holding the user lock, in place of this script's own trade and claim runs.
function backendTick_() {
  var props = PropertiesService.getScriptProperties(), was = {};
  try { was = JSON.parse(props.getProperty('BACKEND_COPY') || '{}'); } catch (e) {}
  var now = new Date(), problem = null, changed = false;
  try { changed = backendCopy_(backendFeed_(true)); } catch (e) { problem = String(e.message || e); console.error('backend copy: ' + problem); }
  // Claims run over there. Without this, free agency would never open here after a switch back.
  try { var p = movesPhase_(now, true); if (p.kind === 'running') props.setProperty('claimsRun:' + p.periodId, iso_(now)); } catch (e) { console.error(e); }
  var fails = problem ? (was.fails || 0) + 1 : 0;
  props.setProperty('BACKEND_COPY', JSON.stringify({ ok: problem ? was.ok || null : now.toISOString(), problem: problem, fails: fails }));
  if (fails === 6) notify_('⚠️ The workbook backup has not followed the new system for 30 minutes: ' + problem, false);   // once, not every 5 minutes
  if (changed) { CacheService.getScriptCache().remove('raw:n'); snapDrop_('moves:v2:snap'); snapDrop_('trade:snap'); }
}

// From discordTick, in every mode. The backend's own alert can't tell anyone that its database or its scheduler is down, so this
// looks from outside: its address /health says when its checks last ran (every 5 minutes there). One Discord post after about
// 30 minutes without a recent one, and one when it is back.
function backendWatch_() {
  var props = PropertiesService.getScriptProperties(), was = {}, problem = null;
  try { was = JSON.parse(props.getProperty('BACKEND_WATCH') || '{}'); } catch (e) {}
  try {
    var res = UrlFetchApp.fetch(backendUrl_().replace(/\/feed$/, '/health'), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) problem = 'it answered ' + res.getResponseCode();
    else {
      var at = Date.parse(JSON.parse(res.getContentText()).checkedAt);
      if (!(Date.now() - at < 20 * 60000)) problem = 'its scheduled checks stopped' + (at ? ' at ' + fmtEt_(new Date(at)) : '');
    }
  } catch (e) { problem = 'it can\'t be reached'; console.error('backend watch: ' + e); }
  var fails = problem ? (was.fails || 0) + 1 : 0;
  if (fails === 6) notify_('⚠️ Commissioner: the new system needs a look: ' + problem + '. ' + (backendMode_() === 'live' ? 'Moves and lineups may not go through.' : 'The league itself runs as usual.'), false);
  if (!fails && was.fails >= 6) notify_('✅ The new system is running again.', false);
  if (fails || was.fails) props.setProperty('BACKEND_WATCH', JSON.stringify({ fails: fails, problem: problem }));
}

// Everything is worked out first; a feed that doesn't add up changes nothing. The private files and lists are written
// before the rosters, so a run that stops halfway is finished by the next one. Returns whether anything changed.
function backendCopy_(feed) {
  var book = backendBook_(), plan = backendPlan_(feed, book);
  if (plan.error) throw new Error(plan.error);
  if (backendSame_(plan)) return false;
  var ss = book.ss, roster = ss.getSheetByName('Rosters 2.0');
  Object.keys(plan.swaps).forEach(function (team) {
    var sh = SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup'), swap = plan.swaps[team];
    sh.getRange('B7:D12').getDisplayValues().forEach(function (r, i) { r.forEach(function (n, j) {
      if (n && swap[key_(n)]) sh.getRange(7 + i, 2 + j).setValue(swap[key_(n)]);
    }); });
    snapDrop_('lu:' + team);
  });
  if (plan.order) writeWaiverOrder_(ss, plan.order);
  if (plan.agents) writeList_(ss, 18, plan.agents);
  if (plan.waivers) writeList_(ss, 21, plan.waivers);
  var requests = [], cells = function (list) { return { values: list.map(function (v) { return { userEnteredValue: { stringValue: String(v) } }; }) }; };
  var put = function (sh, row, col, v) { requests.push({ updateCells: { start: { sheetId: sh.getSheetId(), rowIndex: row - 1, columnIndex: col - 1 }, rows: [cells([v])], fields: 'userEnteredValue' } }); };
  plan.cells.forEach(function (c) { put(roster, c.row, c.col, c.add); });
  plan.picks.forEach(function (c) { put(ss.getSheetByName(SUBMISSIONS_TAB), c.row, c.col, c.add); });
  if (plan.log.length) requests.push({ appendCells: { sheetId: ss.getSheetByName('Transactions').getSheetId(), rows: plan.log.map(cells), fields: 'userEnteredValue' } });
  SpreadsheetApp.flush();
  if (requests.length) Sheets.Spreadsheets.batchUpdate({ requests: requests }, ss.getId());   // all or nothing
  console.log('backend copy: ' + plan.cells.length + ' roster spots, ' + plan.log.length + ' moves');
  return true;
}

function backendSame_(plan) { return !plan.cells.length && !plan.log.length && !plan.order && !plan.waivers && !plan.agents; }

// What the workbook says now.
function backendBook_() {
  var ss = backendWorkbook_(), rows = function (tab, cols) {
    var sh = ss.getSheetByName(tab), last = sh ? sh.getLastRow() : 0;
    return last > 1 ? sh.getRange(2, 1, last - 1, cols).getDisplayValues() : [];
  };
  return { ss: ss, rosters: readRosters_(ss, 'Rosters 2.0'), order: waiverOrder_(ss), waivers: readList_(ss, 21), agents: readList_(ss, 18),
    am: amPlayers_(), moves: rows('Transactions', 6), picks: rows(SUBMISSIONS_TAB, 5) };
}

// Pure: the changes that make the workbook equal the backend, or { error } and none.
function backendPlan_(feed, book) {
  var teams = Object.keys(OWNER_NAMES), out = { cells: [], swaps: {}, picks: [], log: [], order: null, waivers: null, agents: null };
  var bad = function (why) { return { error: why }; };
  if (!feed || feed.backend !== true || !Array.isArray(feed.lineups) || !Array.isArray(feed.amPlayers) || !Array.isArray(feed.transactions) ||
      !Array.isArray(feed.waivers) || !Array.isArray(feed.teams)) return bad('the backend feed is incomplete');
  if (!book.am) return bad("the workbook's Pro/AM column can't be read");

  // The workbook's own spelling, where it already knows the player.
  var spell = {}, know = function (n) { n = String(n || '').trim(); if (n && !spell[key_(n)]) spell[key_(n)] = n; };
  teams.forEach(function (t) { (book.rosters[t] || []).forEach(function (p) { know(p.name); }); });
  book.agents.concat(book.waivers).forEach(know);
  var name = function (n) { return spell[key_(n)] || String(n).trim(); };
  var isAm = {}; feed.amPlayers.forEach(function (n) { isAm[key_(n)] = 1; });

  var seen = {}, there = {};
  for (var i = 0; i < teams.length; i++) {
    var t = teams[i], l = feed.lineups.filter(function (x) { return x.teamId === t; });
    var list = l.length === 1 ? l[0].starters.concat(l[0].bench).map(function (p) { return p.player; }) : [];
    if (list.length !== 6 || (book.rosters[t] || []).length !== 6) return bad(OWNER_NAMES[t] + ' does not have 6 players on both sides');
    if (list.filter(function (n) { return isAm[key_(n)]; }).length !== 1) return bad(OWNER_NAMES[t] + ' does not have exactly one AM');
    for (var j = 0; j < 6; j++) { if (seen[key_(list[j])]) return bad(list[j] + ' is on two teams'); seen[key_(list[j])] = 1; }
    there[t] = list;
  }
  // The same for the workbook: a player typed into two spots would otherwise pass as six players on each team.
  var typed = {};
  for (var k = 0; k < teams.length; k++) {
    var spots = book.rosters[teams[k]];
    for (var m = 0; m < spots.length; m++) {
      var who = key_(spots[m].name);
      if (typed[who]) return bad(spots[m].name + ' is listed twice on the workbook\'s rosters');
      typed[who] = 1;
    }
  }
  teams.forEach(function (t) {
    var here = book.rosters[t], now = {}, had = {};
    there[t].forEach(function (n) { now[key_(n)] = 1; }); here.forEach(function (p) { had[key_(p.name)] = 1; });
    // The AM spot is refilled by the new AM; the order of the others doesn't matter.
    var gone = here.filter(function (p) { return !now[key_(p.name)]; }).sort(function (a, b) { return (book.am[key_(b.name)] ? 1 : 0) - (book.am[key_(a.name)] ? 1 : 0); });
    var came = there[t].filter(function (n) { return !had[key_(n)]; }).sort(function (a, b) { return (isAm[key_(b)] || 0) - (isAm[key_(a)] || 0); });
    if (!gone.length) return;
    var swap = out.swaps[t] = {};
    gone.forEach(function (p, i) { swap[key_(p.name)] = name(came[i]); out.cells.push({ row: p.row, col: p.col, add: name(came[i]) }); });
    book.picks.forEach(function (r, i) {
      if (String(r[0]).trim().toLowerCase() !== OWNER_NAMES[t].toLowerCase()) return;
      r.slice(1, 5).forEach(function (n, j) { if (n && swap[key_(n)]) out.picks.push({ row: i + 2, col: j + 2, add: swap[key_(n)] }); });
    });
  });

  var order = feed.teams.filter(function (t) { return t.waiver > 0; }).sort(function (a, b) { return a.waiver - b.waiver; }).map(function (t) { return t.id; });
  if (order.length !== teams.length || teams.some(function (t) { return order.indexOf(t) < 0; })) return bad('the waiver order is incomplete');
  if (order.join() !== book.order.join()) out.order = order;

  var logged = {}, id = function (owner, type, add, drop, at) { return [String(owner).trim().toLowerCase(), type, key_(add), key_(drop), backendMinute_(at)].join('|'); };
  book.moves.forEach(function (r) { logged[id(r[1], String(r[2]).trim(), r[3], r[4], r[0])] = 1; });
  feed.transactions.slice().reverse().forEach(function (m) {   // the feed lists the newest first
    var owner = OWNER_NAMES[m.teamId], k = id(owner, m.type, m.added, m.dropped, m.date);
    if (!owner || logged[k]) return;
    logged[k] = 1;
    out.log.push([m.date, owner, m.type, name(m.added), name(m.dropped), 'New system']);
  });

  var keys = function (l) { return l.map(key_).sort().join(); };
  var waivers = feed.waivers.map(name);
  if (keys(waivers) !== keys(book.waivers)) out.waivers = waivers;
  // The free agent list keeps everyone who was ever on it; it only has to hold those who left a roster.
  var agents = book.agents.slice();
  Object.keys(out.swaps).forEach(function (t) { book.rosters[t].forEach(function (p) {
    if (out.swaps[t][key_(p.name)] && !seen[key_(p.name)] && !agents.some(function (n) { return key_(n) === key_(p.name); })) agents.push(p.name);
  }); });
  if (agents.length !== book.agents.length) out.agents = agents;
  return out;
}

// Pure: replays the backend's new moves on the workbook's rosters, waiver order and waivers list. Returns null when that gives
// exactly what the backend has now, or else every difference no move explains.
function backendUnexplained_(feed, book, plan) {
  var ids = teamIds_(), have = {}, order = book.order.slice(), listed = {}, odd = [], run = null, winners = [];
  Object.keys(OWNER_NAMES).forEach(function (t) { have[t] = {}; book.rosters[t].forEach(function (p) { have[t][key_(p.name)] = p.name; }); });
  book.waivers.forEach(function (n) { listed[key_(n)] = n; });
  plan.log.forEach(function (m) {   // [when, owner, type, added, dropped], oldest first
    var t = ids[m[1].toLowerCase()], add = key_(m[3]), drop = key_(m[4]);
    if (!have[t][drop]) odd.push(m[1] + ' dropped ' + m[4] + ', who was not on that roster');
    delete have[t][drop]; have[t][add] = m[3];
    if (m[2] === 'Trade') return;
    delete listed[add]; listed[drop] = m[4];
    if (m[2] !== 'Waiver') return;
    // One claim run is one moment, and its first winner ends last (runClaims_ in Moves.gs).
    if (m[0] !== run) { run = m[0]; winners = []; }
    if (winners.indexOf(t) < 0) { winners.unshift(t); order = order.filter(function (x) { return winners.indexOf(x) < 0; }).concat(winners); }
  });
  feed.lineups.forEach(function (l) {
    var t = l.teamId, now = {};
    if (!have[t]) return;
    l.starters.concat(l.bench).forEach(function (p) { now[key_(p.player)] = 1; if (!have[t][key_(p.player)]) odd.push(OWNER_NAMES[t] + ' has ' + p.player); });
    Object.keys(have[t]).forEach(function (k) { if (!now[k]) odd.push(OWNER_NAMES[t] + ' lacks ' + have[t][k]); });
  });
  var theirs = plan.order || book.order;
  if (theirs.join() !== order.join()) odd.push('the waiver order is ' + theirs.join(', ') + ', not ' + order.join(', '));
  var waiting = {}; feed.waivers.forEach(function (n) { waiting[key_(n)] = 1; if (!listed[key_(n)]) odd.push(n + ' is on waivers'); });
  // This list is only cleared here during free agency, so a player whose 24 hours are over can still be on it.
  Object.keys(listed).forEach(function (k) { if (!waiting[k] && !backendWaiverOver_(k, book.moves.concat(plan.log))) odd.push(listed[k] + ' is not on waivers'); });
  return odd.length ? odd.join('; ') + '.' : null;
}

// Whether the player's last drop is on record and at least 24 hours ago.
function backendWaiverOver_(k, moves) {
  var minute = function (at, year) {
    var m = backendMinute_(at).match(/^(\d+)\/(\d+) (\d+):(\d\d) ([AP])M$/);
    return m ? Date.UTC(year, m[1] - 1, m[2], m[3] % 12 + (m[5] === 'P' ? 12 : 0), m[4]) : NaN;
  };
  var text = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd h:mm a'), year = Number(text.slice(0, 4)), now = minute(text, year), last = null;
  moves.forEach(function (r) {
    if (key_(r[4]) !== k || String(r[2]).trim() === 'Trade') return;
    var at = minute(r[0], year);
    if (at > now) at = minute(r[0], year - 1);   // December, read in January
    if (last === null || !(at <= last)) last = at;
  });
  return last !== null && now - last >= WAIVER_HOURS * 3600000;
}

// "2026-12-15 12:03 AM" and "Tue Dec 15, 12:03 AM ET" are the same minute.
function backendMinute_(at) {
  var s = String(at || '').trim(), m = s.match(/^\d{4}-(\d\d)-(\d\d) (\d+:\d\d [AP]M)/);
  if (m) return Number(m[1]) + '/' + Number(m[2]) + ' ' + m[3];
  m = s.match(/^\w{3} (\w{3}) (\d+), (\d+:\d\d [AP]M)/);
  return m ? ('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3 + 1) + '/' + Number(m[2]) + ' ' + m[3] : s;
}

// The starters the backend locked for this period, {owner in lower case: [4 names]}, or null while it hasn't yet.
function backendStarters_(feed, pid) {
  if (!feed || feed.backend !== true || !feed.period || feed.period.id !== pid || feed.lineupsLocked !== true) return null;
  var out = {}, teams = Object.keys(OWNER_NAMES);
  teams.forEach(function (t) {
    var l = feed.lineups.filter(function (x) { return x.teamId === t; })[0];
    if (l && l.starters.length === 4) out[OWNER_NAMES[t].toLowerCase()] = l.starters.map(function (p) { return p.player; });
  });
  return Object.keys(out).length === teams.length ? out : null;
}

// fresh: straight from the backend's database, for the steps and the backup, which must not act on its 30-second copy.
function backendFeed_(fresh) {
  var res = UrlFetchApp.fetch(backendUrl_() + (fresh ? '?fresh=1' : ''), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('the backend feed answered ' + res.getResponseCode());
  var feed = JSON.parse(res.getContentText());
  // The backend answers with its last good copy while its database is down. Fine for a visitor, but not a backup.
  if (!(Date.now() - Date.parse(feed.builtAt) < 10 * 60000)) throw new Error('the backend feed is an old copy (built ' + (feed.builtAt || 'at an unknown time') + ')');
  return feed;
}
function backendUrl_() { return PropertiesService.getScriptProperties().getProperty('BACKEND_FEED_URL') || BACKEND_FEED; }
function backendWorkbook_() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')); }
// The public feed carries the mode, and the backend's own copy looks at it.
function backendRefreshFeed_() { if (!warmFeed_()) throw new Error('The mode is set, but the public feed did not rebuild. Run warmFeed_ again before the next step.'); }
