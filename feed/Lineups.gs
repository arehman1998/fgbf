/**
 * FGBF owner lineups — the site's only write path (commissioner approved, 2026-12-10).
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
 *   2. The time is inside a period's match window: from the period's first
 *      pro match until Monday 12:00 a.m. ET after its last match. Match times
 *      come from the site's data/static.json (Breaking Point).
 *   3. That file can't be read (fail closed: no lock info, no save).
 *
 * Script properties (Project Settings → Script properties):
 *   PIN_AR, PIN_CHIN, … one per owner. Run makePins() once from the editor to
 *   create a unique 3-digit PIN for each owner (running it again replaces them all); read them in View → Logs and send each owner theirs.
 *   STATIC_URL (optional) — defaults to the site's data/static.json.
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

function doPost(e) {
  var out;
  try { out = handleLineup(JSON.parse((e && e.postData && e.postData.contents) || '{}')); }
  catch (err) { out = { ok: false, error: 'Something went wrong. Try again in a minute.' }; console.error(err); }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handleLineup(req) {
  var team = String(req.team || '').toLowerCase();
  if (!LINEUP_FILES[team]) return { ok: false, error: 'Unknown team.' };
  var props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  var pin = props.getProperty('PIN_' + team.toUpperCase());
  if (!pin) return { ok: false, error: 'Lineups are not set up for this team yet. Ask the commissioner.' };
  var triesKey = 'tries:' + team, tries = Number(cache.get(triesKey) || 0);
  if (tries >= MAX_TRIES) return { ok: false, error: 'Too many wrong PINs. The form is paused for this team for a few hours; ask the commissioner if you need in sooner.' };
  if (!sameText(String(req.pin || ''), pin)) {
    cache.put(triesKey, String(tries + 1), TRY_WINDOW);
    return { ok: false, error: 'Wrong PIN.' };
  }
  cache.remove(triesKey);

  var sh = SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup');
  var lock = lockState(new Date());
  if (req.action === 'save') {
    if (lock.locked) return { ok: false, error: lock.reason, lock: lock };
    var picks = (req.starters || []).map(function (v) { return String(v || '').trim(); });
    var guard = LockService.getScriptLock();
    guard.waitLock(20000);
    try {
      var view = readLineup(sh);
      var bad = checkPicks(picks, view.eligible);
      if (bad) return { ok: false, error: bad };
      sh.getRange('C7:C10').setValues(picks.map(function (p) { return [p]; }));
      var when = Utilities.formatDate(new Date(), TZ, "EEE MMM d, h:mm a") + ' ET';
      sh.getRange('A5').setValue('Last saved from the website: ' + when);
      copyToSubmissions(team, picks, when);
      SpreadsheetApp.flush();
    } finally { guard.releaseLock(); }
    console.log('Lineup saved for ' + team + ': ' + picks.join(', '));
    return { ok: true, saved: true, lineup: readLineup(sh), lock: lock };
  }
  return { ok: true, lineup: readLineup(sh), lock: lock };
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
  var v = sh.getRange('A7:D12').getDisplayValues();
  return {
    defaults: v.slice(0, 4).map(function (r) { return r[1]; }),
    changes: v.slice(0, 4).map(function (r) { return r[2]; }),
    eligible: v.map(function (r) { return String(r[3]).trim(); }).filter(String),
    savedNote: String(sh.getRange('A5').getDisplayValue() || '')
  };
}

// Exactly 4 different players, all from the owner's own eligible roster.
function checkPicks(picks, eligible) {
  if (picks.length !== 4 || picks.some(function (p) { return !p; })) return 'Pick 4 starters.';
  var seen = {};
  for (var i = 0; i < 4; i++) {
    if (eligible.indexOf(picks[i]) < 0) return picks[i] + ' is not on your roster.';
    if (seen[picks[i]]) return picks[i] + ' is picked twice.';
    seen[picks[i]] = 1;
  }
  return null;
}

function lockState(now) {
  try {
    var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    var banner = String(SpreadsheetApp.openById(id).getRange("'Lineup Center'!A5").getDisplayValue() || '');
    if (banner.indexOf('🔒') === 0) return { locked: true, reason: 'Lineups are locked: ' + banner.replace(/^🔒\s*/, '') + '.' };
    var url = PropertiesService.getScriptProperties().getProperty('STATIC_URL') || DEFAULT_STATIC_URL;
    var st = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: false }).getContentText());
    var w = matchWindows(st.proSchedule || []);
    for (var i = 0; i < w.length; i++) {
      if (now >= w[i].from && now < w[i].to) return { locked: true, reason: 'Lineups are locked while ' + w[i].periodId + ' is being played.' };
    }
    var next = w.filter(function (x) { return x.from > now; }).sort(function (a, b) { return a.from - b.from; })[0];
    return { locked: false, locksAt: next ? Utilities.formatDate(next.from, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX") : null };
  } catch (e) {
    console.error(e);
    return { locked: true, reason: "Can't confirm the lock time right now, so saving is paused. Try again shortly." };
  }
}

// One window per period: first match start → Monday 12:00 a.m. ET after the last match.
function matchWindows(list) {
  var by = {};
  list.forEach(function (m) {
    var t = new Date(m.start); if (!m.periodId || isNaN(t)) return;
    var w = by[m.periodId] || (by[m.periodId] = { periodId: m.periodId, from: t, last: t });
    if (t < w.from) w.from = t; if (t > w.last) w.last = t;
  });
  return Object.keys(by).map(function (k) { var w = by[k]; w.to = nextMondayEt(w.last); return w; });
}
function nextMondayEt(d) {
  var dow = Number(Utilities.formatDate(d, TZ, 'u'));        // 1 = Mon … 7 = Sun
  var ymd = Utilities.formatDate(new Date(d.getTime() + (8 - dow) * 86400000), TZ, 'yyyy-MM-dd');
  var off = Utilities.formatDate(new Date(ymd + 'T12:00:00Z'), TZ, 'XXX');
  return new Date(ymd + 'T00:00:00' + off);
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
