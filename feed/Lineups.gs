/**
 * FGBF owner lineups — one of the site's write paths (commissioner approved, 2026-12-10; trades are in Trades.gs,
 * waiver claims and free agent adds in Moves.gs).
 *
 * An owner picks their 4 starters on the website. The site POSTs here with the
 * owner's team and PIN. This file checks the PIN, checks the lock, checks the
 * picks, then writes them into that owner's own "Private Lineup" file
 * (Lineup!C7:C10, the "Your change" column), and copies the same lineup to one
 * row per owner in the workbook's "Lineup Submissions" tab (commissioner
 * approved, 2026-12-10) so the scorer reads all 8 in one place. It writes
 * nothing else.
 *
 * Locked (saves refused) when ANY of these is true:
 *   1. Lineup Center A5 in the workbook starts with 🔒 (the sheet's own lock).
 *   2. The time is inside a period's window: from the period's first pro match
 *      (Breaking Point; 12:00 a.m. ET on its Season Setup start date until a
 *      time is posted) until Monday 12:00 a.m. ET after its end date or last
 *      match, whichever is later. Periods come from Season Setup (Periods.gs).
 *   3. Season Setup can't be read (fail closed: no lock info, no save).
 *
 * Script properties (Project Settings → Script properties):
 *   PIN_AR, PIN_CHIN, … one per owner. Run makePins() once from the editor to
 *   create a unique 3-digit PIN for each owner (running it again replaces them all); read them in View → Logs and send each owner theirs.
 *   (STATIC_URL, optional, is read by Discord.gs: defaults to the site's data/static.json.)
 * Private picks are returned only to the owner who gives the right PIN.
 */

var LINEUP_FILES = {
  ar:   '1YQlBU70SY0iXreelYWufAJRfnkfZV7lMKIi4TSijlUI',
  chin: '1FQ-cFRpXTF20dv1k_15F9um_FQEmYVP9Z7XSXawWsCM',
  huq:  '1l5n99vHrkUK3uc0x_-np-CmQdoXs53r9mI9CZsBhH6c',
  ilya: '1oNBp29XOn_J-8_wil-WjSkC1chdJxU6DrhBtcoBpPm8',
  lij:  '1l1-gpHLHm2pTyvUu3ULllXh4IV21U14KhI_cb9YdN_g',
  roho: '11dc-G-v_76XWxqqGZO9w2wVwMUury9wKZvbAPS9jGNI',
  shah: '1UGVeb3it6so_hyYbVEbKPTpd7992v_0s5HHZy3lhVqY',
  tan:  '1J5Pb6v1XOLSl4RormuwAttFQR-7QhpNkZsN6F78jJ-Q'
};
var OWNER_NAMES = { ar: 'AR', chin: 'Chin', huq: 'Huq', ilya: 'Ilya', lij: 'Lij', roho: 'Roho', shah: 'Shah', tan: 'Tan' };
var SUBMISSIONS_TAB = 'Lineup Submissions';
var SUBMISSIONS_HEAD = ['Owner', 'Starter 1', 'Starter 2', 'Starter 3', 'Starter 4', 'Saved (ET)'];
var DEFAULT_STATIC_URL = 'https://arehman1998.github.io/fgbf/data/static.json';
var MAX_TRIES = 5, TRY_WINDOW = 21600;  // 5 wrong PINs → that team's form pauses for 6 hours (PINs are only 3 digits).

function ownerLock_(guard, action) {
  var start = Date.now(), acquired = guard.tryLock(1500);
  console.log('Owner lock ' + action + ' wait ms ' + (Date.now()-start) + ' acquired ' + acquired);
  return acquired;
}

function doPost(e) {
  var out, t0 = Date.now(), act = '';
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    act = String(req.action || '');
    // Once the league runs on the new backend, nothing is saved here (Backend.gs).
    out = (typeof backendBlocks_ === 'function' && backendBlocks_(act)) || (/^owner_session_(login|resume|logout)$/.test(act) ? ownerSessionAction_(req) : act.indexOf('team_') === 0 ? handleTeam(req) : act.indexOf('chat_') === 0 ? handleChat(req) : act.indexOf('trade') === 0 ? handleTrade(req) : act.indexOf('moves') === 0 ? handleMoves(req) : handleLineup(req));   // team logo/name: Teams.gs, chat: Chat.gs, trades: Trades.gs, moves: Moves.gs
  }
  catch (err) { out = { ok: false, error: 'Request unconfirmed. Reload and check before retrying.' }; console.error(err); }
  if (out && out.ok && act !== 'owner_auth' && act !== 'load' && !/_load$/.test(act)) out.confirmedAt = Date.now();
  console.log('doPost ' + (act || '?') + ' ' + (Date.now() - t0) + ' ms');   // Executions log: where the time goes
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Ownership is always read from Rosters 2.0. Private files supply selections only.
function currentLineup_(team, sh) {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  // Only the read path uses the lightweight Values API. Saves read under lock.
  var rows = sh ? readRosters_(SpreadsheetApp.openById(id), 'Rosters 2.0') :
    ownerStep_('lineup roster', function() {
      return rosterRows_(Sheets.Spreadsheets.Values.get(id, "'Rosters 2.0'!A1:P30").values || []);
    });
  var names = (rows[team] || []).map(function(x){return x.name;});
  var keys = names.map(function(n){return key_(n);});
  if (keys.length !== 6 || new Set(keys).size !== 6 || keys.some(function(k){return !k;})) throw Error('Roster incomplete');
  var v = sh ? readLineup(sh) : ownerStep_('private picks', function() {
    var data = Sheets.Spreadsheets.Values.get(LINEUP_FILES[team], "'Lineup'!A5:D12").values;
    if (!data || data.length < 6) throw Error('Incomplete lineup');
    return parseLineupBlock_(Array.from({length:8}, function(_,i) {
      return (data[i] || []).concat(['','','','']);
    }));
  });
  function owned(n){return n && names[keys.indexOf(key_(n))] || '';}
  v.eligible = names;
  v.defaults = v.defaults.map(owned);
  v.changes = v.changes.map(owned);
  return v;
}

function ownerStep_(label, read) {
  var start = Date.now();
  try { return read(); }
  finally { console.log(label + ' ms ' + (Date.now()-start)); }
}

function handleLineup(req) {
  var team = String(req.team || '').toLowerCase();
  var bad = ownerStep_('PIN verification', function(){ return checkOwnerCredential_(team, req); });
  if (bad) return { ok: false, error: bad };

  if (req.action === 'owner_auth') return {ok:true, verified:true};
  if (req.action === 'push_register' || req.action === 'push_unregister')
    return typeof pushDevice_ === 'function' ? pushDevice_(req,team) : {ok:false,error:'Push notifications are not installed.'};
  // Read current ownership and private selections on every open.
  if (req.action !== 'save') return { ok: true, lineup: currentLineup_(team), lock: ownerStep_('lineup lock', function(){ return lockState(new Date(), true); }) };
  var sh = SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup');
  if (req.action === 'save') {

    var picks = (req.starters || []).map(function (v) { return String(v || '').trim(); });
    var guard = LockService.getUserLock();   // not the script lock: the stats run and Discord tick hold that for up to a minute
    if (!ownerLock_(guard, req.action)) return {ok:false,error:'League busy. Nothing submitted. Try again shortly.'};
    try {
      var view = currentLineup_(team, sh);
      var lock = lockState(new Date());
      if (lock.locked) return { ok: false, error: lock.reason, lock: lock };
      var bad = checkPicks(picks, view.eligible);
      if (bad) return { ok: false, error: bad };
      sh.getRange('C7:C10').setValues(picks.map(function (p) { return [p]; }));
      var when = Utilities.formatDate(new Date(), TZ, "EEE MMM d, h:mm a") + ' ET';
      sh.getRange('A5').setValue('Last saved from the website: ' + when);
      copyToSubmissions(team, picks, when);
      SpreadsheetApp.flush();
    } finally { guard.releaseLock(); }
    console.log('Lineup saved for ' + team + ': ' + picks.join(', '));
    var after = readLineup(sh);
    after.eligible = view.eligible;
    after.defaults = view.defaults;
    snapDrop_('lu:' + team);
    return { ok: true, saved: true, lineup: after, lock: lock };
  }
  return { ok: true, lineup: readLineup(sh), lock: lock };
}

// null when the team's PIN is right; otherwise the error to show. Shared by lineups and trades (Trades.gs).
function checkPin_(team, given) {
  if (!LINEUP_FILES[team]) return 'Unknown team.';
  var props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  var pin = props.getProperty('PIN_' + team.toUpperCase());
  if (!pin) return 'PINs are not set up for this team yet. Ask the commissioner.';
  var triesKey = 'tries:' + team, paused = 'Too many wrong PINs. The form is paused for this team for a few hours. Try again later.';
  if (Number(cache.get(triesKey) || 0) >= MAX_TRIES) return paused;
  // Count one guess at a time. Without the lock, guesses sent at the same moment all read the same count and get past the limit.
  // Callers must not already hold the user lock: it is taken and released here.
  var guard = LockService.getUserLock();
  if (!guard.tryLock(5000)) return 'League busy. Try again shortly.';
  try {
    var tries = Number(cache.get(triesKey) || 0);
    if (tries >= MAX_TRIES) return paused;
    if (!sameText(String(given || ''), pin)) {
      cache.put(triesKey, String(tries + 1), TRY_WINDOW);
      return 'Wrong PIN.';
    }
    if (tries) cache.remove(triesKey);
    return null;
  } finally { guard.releaseLock(); }
}

// One row per owner in the workbook's Lineup Submissions tab, replaced on each save.
function copyToSubmissions(team, picks, when) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var tab = ss.getSheetByName(SUBMISSIONS_TAB);
  if (!tab) { tab = ss.insertSheet(SUBMISSIONS_TAB); tab.getRange(1, 1, 1, SUBMISSIONS_HEAD.length).setValues([SUBMISSIONS_HEAD]); }
  var owner = OWNER_NAMES[team], last = Math.max(tab.getLastRow(), 1);
  var names = tab.getRange(1, 1, last, 1).getDisplayValues().map(function (r) { return String(r[0]).trim().toLowerCase(); });
  var row = names.indexOf(owner.toLowerCase()) + 1 || last + 1;
  tab.getRange(row, 1, 1, 6).setValues([[owner].concat(picks, [when])]);
}

// The owner's file: B7:B10 default starters, C7:C10 their change, D7:D12 eligible roster.
function readLineup(sh) {
  return parseLineupBlock_(sh.getRange('A5:D12').getDisplayValues());
}
function parseLineupBlock_(block) {
  var v = block.slice(2);
  return {
    defaults: v.slice(0, 4).map(function (r) { return r[1]; }),
    changes: v.slice(0, 4).map(function (r) { return r[2]; }),
    eligible: v.map(function (r) { return String(r[3]).trim(); }).filter(String),
    savedNote: String(block[0][0] || '')
  };
}

// Exactly 4 different players, all from the owner's own eligible roster, with at most one AM.
function checkPicks(picks, eligible) {
  if (picks.length !== 4 || picks.some(function (p) { return !p; })) return 'Pick 4 starters.';
  var seen = {};
  for (var i = 0; i < 4; i++) {
    if (eligible.indexOf(picks[i]) < 0) return picks[i] + ' is not on your roster.';
    if (seen[picks[i]]) return picks[i] + ' is picked twice.';
    seen[picks[i]] = 1;
  }
  // Pro-Am rule (commissioner, 2026-12-11): never more than one AM player (List2.0 Pro/AM column, Trades.gs).
  var am = amPlayers_();
  if (!am) return "Can't check the Pro/AM list right now, so saving is paused. Try again shortly.";
  var ams = picks.filter(function (p) { return am[key_(p)]; });
  if (ams.length > 1) return 'Only one AM player is allowed: ' + ams.join(' and ') + ' are both AM.';
  return null;
}

// cached: reuse the last lock check (only for showing a form; every write recomputes it). A copy is good until the
// next lock or unlock moment, at most 5.5 minutes; the 5-minute Discord tick refreshes it, so opening is rarely cold.
function lockState(now, cached) {
  if (cached) { var hit = snapGet_('fgbf:lock', now); if (hit) return hit; }
  var out = lockStateFresh_(now);
  if (!/Can't confirm/.test(out.reason || '')) {
    var edge = out.unlocksAt || out.locksAt, until = new Date(now.getTime() + (out.locked && !out.unlocksAt ? 45000 : 330000));
    if (edge && new Date(edge) < until && new Date(edge) > now) until = new Date(edge);
    snapPut_('fgbf:lock', out, until);
  }
  return out;
}

// ── Short-lived copies of sheet reads (CacheService, script only, never sent to anyone but the owner they belong to) ──
// Opening a tab after the PIN reads these instead of opening spreadsheets (each open costs seconds). Anything that
// writes drops the copy it changes; the 5-minute Discord tick refreshes them (warmCaches_).
var LINEUP_KEEP_MS = 20 * 60000;
function snapGet_(key, now) {
  try {
    var hit = CacheService.getScriptCache().get('snap:' + key); if (!hit) return null;
    var s = JSON.parse(hit);
    return s && s.until && new Date(s.until) > (now || new Date()) ? s.data : null;
  } catch (e) { return null; }
}
function snapPut_(key, data, until) {
  try { CacheService.getScriptCache().put('snap:' + key, JSON.stringify({ until: until.toISOString(), data: data }), 1500); } catch (e) {}
}
function snapDrop_(key) { try { CacheService.getScriptCache().remove('snap:' + key); } catch (e) {} }

// An owner's Private Lineup file (defaults, picks, eligible roster), cached up to 20 minutes; saves and moves refresh it.
function lineupFor_(team) {
  var hit = snapGet_('lu:' + team); if (hit) return hit;
  var v = readLineup(SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup'));
  snapPut_('lu:' + team, v, new Date(Date.now() + LINEUP_KEEP_MS));
  return v;
}

// Called by the Discord tick (lock held): keep the lock check fresh and warm up to 3 owners' files that have no copy.
function warmCaches_() {
  lockState(new Date());
  var n = 0;
  Object.keys(LINEUP_FILES).forEach(function (t) { if (n < 3 && !snapGet_('lu:' + t)) { lineupFor_(t); n++; } });
}

function lockStateFresh_(now) {
  try {
    var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    var banner = String(SpreadsheetApp.openById(id).getRange("'Lineup Center'!A5").getDisplayValue() || '');
    if (banner.indexOf('🔒') === 0) return { locked: true, reason: 'Lineups are locked: ' + banner.replace(/^🔒\s*/, '') + '.' };
    // Periods from Season Setup (Periods.gs); match times from Breaking Point. Throws → fail closed below.
    var w = periodWindows_(seasonPeriods_(), cachedBp_());
    for (var i = 0; i < w.length; i++) {
      if (now >= w[i].from && now < w[i].to) return { locked: true, unlocksAt: w[i].to.toISOString(), reason: 'Lineups are locked while ' + (w[i].name || w[i].periodId) + ' is being played.' };
    }
    var next = w.filter(function (x) { return x.from > now; })[0];
    return { locked: false, locksAt: next ? Utilities.formatDate(next.from, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX") : null };
  } catch (e) {
    console.error(e);
    return { locked: true, reason: "Can't confirm the lock time right now, so saving is paused. Try again shortly." };
  }
}

function sameText(a, b) {
  var x = 0; if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

// Run once from the editor: gives every owner a unique random 3-digit PIN, replacing any old ones.
// Then read them in the Execution log and send each owner only their own.
function makePins() {
  var props = PropertiesService.getScriptProperties(), used = {};
  Object.keys(LINEUP_FILES).forEach(function (t) {
    var pin;
    do { pin = String(100 + parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 900); } while (used[pin]);
    used[pin] = 1;
    props.setProperty('PIN_' + t.toUpperCase(), pin);
    console.log(t.toUpperCase() + ': ' + pin);
  });
}

 
// Persistent owner sessions. The browser supplies Web Crypto entropy, the server adds
// its own UUID. Only a PIN-bound digest is stored; every action rechecks owner/expiry.
function ownerSessionDigest_(team, token, pin) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    team + ':' + token + ':' + pin, Utilities.Charset.UTF_8));
}
function ownerSessionRows_(props, team) {
  return JSON.parse(props.getProperty('owner:sessions:' + team) || '[]').filter(function(row) {
    return row.until > Date.now();
  });
}
function checkOwnerCredential_(team, req) {
  if (!Object.prototype.hasOwnProperty.call(OWNER_NAMES, team)) return 'Unknown team.';
  if (!Object.prototype.hasOwnProperty.call(req, 'session')) return checkPin_(team, req.pin);
  var token = String(req.session || '');
  if (!/^[a-f0-9]{96}$/.test(token)) return 'Session expired. Sign in again.';
  var props = PropertiesService.getScriptProperties(), pin = props.getProperty('PIN_' + team.toUpperCase());
  if (!pin) return 'Session expired. Sign in again.';
  var digest = ownerSessionDigest_(team, token, pin);
  return ownerSessionRows_(props, team).some(function(row){return sameText(row.digest, digest);})
    ? null : 'Session expired. Sign in again.';
}
function ownerSessionAction_(req) {
  var team = String(req.team || '').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(OWNER_NAMES, team)) return {ok:false,error:'Unknown team.'};
  var props = PropertiesService.getScriptProperties(), key = 'owner:sessions:' + team;
  if (req.action === 'owner_session_resume') {
    var bad = checkOwnerCredential_(team, {session:req.session});
    if (bad) return {ok:false,error:bad};
    var digest = ownerSessionDigest_(team, req.session, props.getProperty('PIN_' + team.toUpperCase()));
    var row = ownerSessionRows_(props, team).find(function(r){return sameText(r.digest,digest);});
    return row ? {ok:true,verified:true,until:row.until} : {ok:false,error:'Session expired. Sign in again.'};
  }
  if (req.action === 'owner_session_login') {
    if (!/^[a-f0-9]{64}$/.test(String(req.entropy || ''))) return {ok:false,error:'Invalid sign-in request.'};
    var wrong = checkPin_(team, req.pin);   // before the lock below: checkPin_ takes it itself
    if (wrong) return {ok:false,error:wrong};
  }
  var guard = LockService.getUserLock();
  if (!ownerLock_(guard, req.action)) return {ok:false,error:'League busy. Try again shortly.'};
  try {
    var rows = ownerSessionRows_(props, team);
    if (req.action === 'owner_session_logout') {
      if (!/^[a-f0-9]{96}$/.test(String(req.session || ''))) return {ok:false,error:'Invalid session.'};
      var pin = props.getProperty('PIN_' + team.toUpperCase());
      var digest = ownerSessionDigest_(team, req.session, pin);
      var kept = rows.filter(function(r){return !sameText(r.digest,digest);});
      if (kept.length !== rows.length) props.setProperty(key, JSON.stringify(kept));
      return {ok:true,verified:true};
    }
    if (req.action !== 'owner_session_login') return {ok:false,error:'Invalid sign-in request.'};
    var token = req.entropy + Utilities.getUuid().replace(/-/g,'').toLowerCase();
    var until = Date.now() + (req.remember === true ? 14 * 86400000 : 1800000);
    var digest = ownerSessionDigest_(team, token, props.getProperty('PIN_' + team.toUpperCase()));
    rows.push({digest:digest,until:until});
    props.setProperty(key, JSON.stringify(rows.slice(-6)));
    return {ok:true,verified:true,session:token,until:until};
  } finally { guard.releaseLock(); }
}
