/**
 * League chat and direct messages (commissioner approved, 2026-12-24).
 *
 * One league room for all 8 owners, plus a private thread for each pair. Every
 * read and write goes through doPost after the owner PIN / session check
 * (Lineups.gs); the public feed (doGet) never touches chat.
 *
 * Messages live in their own private spreadsheet, not the league workbook. It is
 * created on the first message and its id kept in the CHAT_SHEET_ID script
 * property. Whoever owns that file (the commissioner) can read every message,
 * direct ones included, and can delete a row to remove a message.
 *
 * A new message alerts the other owners' enrolled phones (Push.gs), without its text or the sender's name.
 *
 * Actions:
 *   chat_load  {team, session, rev?}                 → view {rev, me, rooms} or {rev, unchanged}
 *   chat_send  {team, session, to, text, requestId}  → view (to: "league" or an owner id)
 */
var CHAT_HEAD = ['Id', 'Sent (ET)', 'Room', 'From', 'Message'];
var CHAT_MAX_TEXT = 500, CHAT_PER_ROOM = 100, CHAT_PER_MINUTE = 15;
// One alert per conversation per phone owner in this many seconds, so a busy room doesn't buzz on every line.
var CHAT_QUIET = { league: 300, direct: 60 };

function handleChat(req) {
  var team = String(req.team || '').toLowerCase();
  var bad = checkOwnerCredential_(team, req);
  if (bad) return { ok: false, error: bad };
  var props = PropertiesService.getScriptProperties();

  if (req.action === 'chat_load') {
    var rev = chatRev_(props);
    if (req.rev === rev) return { ok: true, view: { rev: rev, unchanged: true } };
    return { ok: true, view: chatView_(props, team) };
  }
  if (req.action !== 'chat_send') return { ok: false, error: 'Unknown chat request.' };

  var to = String(req.to || '').toLowerCase();
  var room = chatRoom_(team, to);
  if (!room) return { ok: false, error: 'Pick the league or another owner.' };
  var text = chatText_(req.text);
  if (!text) return { ok: false, error: 'Type a message first.' };
  if (text.length > CHAT_MAX_TEXT) return { ok: false, error: 'Keep it under ' + CHAT_MAX_TEXT + ' characters.' };
  var id = String(req.requestId || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: 'Reload the page and try again.' };

  var added = false;
  var guard = LockService.getUserLock();
  if (!ownerLock_(guard, req.action)) return { ok: false, error: 'League busy. Message not sent. Try again.' };
  try {
    var cache = CacheService.getScriptCache(), seen = 'chat:req:' + team + ':' + id;
    if (!cache.get(seen)) {   // a retry of a message already saved is not saved twice
      var rateKey = 'chat:rate:' + team + ':' + Math.floor(Date.now() / 60000);
      var sent = Number(cache.get(rateKey) || 0);
      if (sent >= CHAT_PER_MINUTE) return { ok: false, error: 'Slow down a moment, then send again.' };
      var seq = Number(props.getProperty('CHAT_SEQ') || 0) + 1;
      // The leading apostrophe keeps every value as plain text, so a message starting with = is never a formula.
      chatSheet_(props, true).appendRow([seq, "'" + Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
        "'" + room, "'" + team, "'" + text]);
      SpreadsheetApp.flush();
      props.setProperty('CHAT_SEQ', String(seq));
      cache.put(seen, '1', 21600);
      cache.put(rateKey, String(sent + 1), 120);
      added = true;
    }
  } finally { guard.releaseLock(); }
  if (added) chatAlert_(props, team, to, room);   // after the lock: a slow alert never holds up anyone's save
  return { ok: true, view: chatView_(props, team) };
}

// Never lets a failed alert fail the message, which is already saved.
function chatAlert_(props, from, to, room) {
  try {
    if (typeof pushSend_ !== 'function') return;
    var settings = pushSettings_(props);
    if (settings.mode !== 'live') return;
    var cache = CacheService.getScriptCache(), quiet = room === 'league' ? CHAT_QUIET.league : CHAT_QUIET.direct;
    var key = function (owner) { return 'chat:ping:' + room + ':' + owner; };
    cache.remove(key(from));   // they just wrote here, so the next reply should reach them
    var owners = (room === 'league' ? Object.keys(OWNER_NAMES) : [to]).filter(function (o) { return o !== from && !cache.get(key(o)); });
    var ids = pushRecipients_(props, owners);
    if (!ids.length) return;
    var result = pushSend_(settings, { kind: room === 'league' ? 'chatLeague' : 'chatDirect', created: Date.now(), uuid: Utilities.getUuid() }, ids);
    if (result === 'accepted') owners.forEach(function (o) { cache.put(key(o), '1', quiet); });
  } catch (e) { console.error('Chat alert not sent; the message is saved.'); }
}

function chatRev_(props) { return String(props.getProperty('CHAT_SEQ') || '0'); }

// "league", or "dm:a:b" with the two owner ids in order. The sender is always the signed-in owner.
function chatRoom_(team, to) {
  if (to === 'league') return 'league';
  if (to === team || !Object.prototype.hasOwnProperty.call(OWNER_NAMES, to)) return null;
  return 'dm:' + [team, to].sort().join(':');
}

function chatText_(v) {
  return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/\n{3,}/g, '\n\n').trim();
}

function chatSheet_(props, create) {
  var id = props.getProperty('CHAT_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id).getSheetByName('Messages');   // never replace a file that fails to open
  if (!create) return null;
  var ss = SpreadsheetApp.create('FGBF Chat (private)');
  var sh = ss.getSheets()[0].setName('Messages');
  sh.appendRow(CHAT_HEAD);
  props.setProperty('CHAT_SHEET_ID', ss.getId());
  return sh;
}

// Only the league room and this owner's own direct threads, newest CHAT_PER_ROOM each.
function chatView_(props, team) {
  var rev = chatRev_(props), sh = chatSheet_(props, false), rooms = { league: [] }, byRoom = { league: 'league' };
  Object.keys(OWNER_NAMES).forEach(function (other) {
    if (other === team) return;
    rooms[other] = [];
    byRoom[chatRoom_(team, other)] = other;
  });
  var last = sh ? sh.getLastRow() : 0;
  (last > 1 ? sh.getRange(2, 1, last - 1, 5).getValues() : []).forEach(function (r) {
    var key = Object.prototype.hasOwnProperty.call(byRoom, r[2]) && byRoom[r[2]];
    if (key) rooms[key].push({ id: Number(r[0]), at: String(r[1]), from: String(r[3]), text: String(r[4]) });
  });
  Object.keys(rooms).forEach(function (k) { rooms[k] = rooms[k].slice(-CHAT_PER_ROOM); });
  return { rev: rev, me: team, rooms: rooms };
}
