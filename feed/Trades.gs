/**
 * FGBF owner trades with a league veto (commissioner approved, 2026-12-11).
 *
 * The site POSTs here (through doPost in Lineups.gs) with the owner's team and PIN, the same PINs the lineup form
 * uses. This file writes ONLY the workbook's "Trade Proposals" tab. It never moves a player: once a trade is
 * Approved, the commissioner or scorer moves the players on the rosters, logs a "Trade" row in Transactions and
 * sets the trade's Status to "Processed".
 *
 * League rules (commissioner, 2026-12-11):
 *   - Players only, the same number of players on each side, no role limits.
 *   - Trades only while rosters are unlocked (same lock as the lineup form). An accepted trade goes to a 24-hour
 *     league review that must end before the next lock, so offers can be made and accepted until 24 hours before lock.
 *   - The 6 owners not in the trade can each veto once. 4 vetoes stop it. Votes are anonymous: the tab and the
 *     site show only the count (who voted is kept in Script properties, only to stop double votes).
 *   - No trades for a team marked eliminated in Standings 2.0 "Playoff status", and none once the playoffs
 *     (period 4.3) lock.
 *   - Traded players play for their new team from the next period.
 *   - Pro-Am rule (commissioner, 2026-12-11): a roster of 6 is 5 Pro spots + 1 AM spot, never more than one AM.
 *     So a trade must send the same number of AM players each way (an AM only for an AM) and leave each roster
 *     with at most one AM. AM players are marked "AM" in List2.0's "Pro/AM" column; if that column can't be read,
 *     trades are refused (fail closed).
 *
 * Statuses: Proposed (only the two owners see it) → Declined | Cancelled | Expired | Under review →
 *           Vetoed | Approved (→ Processed, set by the commissioner).
 * Only Under review, Vetoed, Approved and Processed rows are sent to the public feed (Code.gs).
 *
 * Time-based steps (review ended → Approved, offers expiring at the accept cutoff) run on every trade call and on
 * the Discord 5-minute trigger (discordTick in Discord.gs).
 */

var TRADES_TAB = 'Trade Proposals';
var TRADES_HEAD = ['ID', 'Proposed (ET)', 'From', 'To', 'From gives', 'To gives', 'Status', 'Accepted (ET)', 'Review ends (ET)', 'Vetoes', 'Note', 'Updated (ET)'];
var TRADE_PUBLIC = ['Under review', 'Vetoed', 'Approved', 'Processed'];
var REVIEW_HOURS = 24, VETOES_NEEDED = 4, MAX_OPEN_OFFERS = 5;
var PLAYOFF_PERIOD = '4.3';   // Season Setup tab id of the first playoff period: no trades from its lock on.
var TRADE_ALIASES = { nemensions: 'Nemi', tjhaly: 'Teej', tjhaley: 'Teej', scrappy: 'Scrap', deceives: 'Decieves' };

function handleTrade(req) {
  var team = String(req.team || '').toLowerCase();
  var bad = checkPin_(team, req.pin);
  if (bad) return { ok: false, error: bad };

  // Opening the tab only reads: no script lock (the 15-minute stats run and the 5-minute Discord tick hold it for up to a
  // minute, and waiting on them made opening slow) and no settling (the 5-minute trigger does that).
  if (String(req.action || '') === 'trade_load') return { ok: true, view: tradeView_(tradeCtxCached_(new Date()), team) };
  // Writes take the user lock, not the script lock: the stats run and the Discord tick hold the script lock for up to a
  // minute, and a send used to queue behind them (2 minutes). Writes still queue behind each other and the tick's settle step.
  var guard = LockService.getUserLock();
  guard.waitLock(45000);
  try {
    var now = new Date(), act = String(req.action || ''), ctx = tradeCtx_(now, true, act !== 'trade_accept');
    settleTrades_(ctx);
    var out;
    if (act === 'trade_propose') out = proposeTrade_(ctx, team, req);
    else if (act === 'trade_accept') out = acceptTrade_(ctx, team, req.id);
    else if (act === 'trade_decline') out = closeOffer_(ctx, team, req.id, 'to', 'Declined');
    else if (act === 'trade_cancel') out = closeOffer_(ctx, team, req.id, 'from', 'Cancelled');
    else if (act === 'trade_veto') out = vetoTrade_(ctx, team, req.id);
    else out = { ok: true };
    SpreadsheetApp.flush();
    snapDrop_('trade:snap');   // the next open rebuilds it
    if (!out.ok) return out;
    CacheService.getScriptCache().remove('raw:n');   // public feed shows the change on its next read
    out.view = tradeView_(ctx, team);   // same copy of the tab, already updated: no second read
    return out;
  } finally { guard.releaseLock(); }
}

// ── Actions ────────────────────────────────────────────────────────────────

function proposeTrade_(ctx, team, req) {
  var w = ctx.window; if (!w.canAccept) return { ok: false, error: w.reason };
  var to = String(req.to || '').toLowerCase();
  if (!LINEUP_FILES[to] || to === team) return { ok: false, error: 'Pick another team to trade with.' };
  var elim = eliminatedMsg_(ctx, [team, to]); if (elim) return { ok: false, error: elim };
  var give = cleanList_(req.give), get = cleanList_(req.get);
  if (!give.length || !get.length) return { ok: false, error: 'Pick at least one player on each side.' };
  if (give.length !== get.length) return { ok: false, error: 'Both sides must trade the same number of players.' };
  var open = ctx.rows.filter(function (t) { return t.status === 'Proposed' && t.from === team; }).length;
  if (open >= MAX_OPEN_OFFERS) return { ok: false, error: 'You already have ' + open + ' open offers. Cancel one first.' };
  var a = onRoster_(ctx, team, give); if (a.error) return { ok: false, error: a.error };
  var b = onRoster_(ctx, to, get); if (b.error) return { ok: false, error: b.error };
  var am = amRule_(ctx, team, to, a.names, b.names); if (am) return { ok: false, error: am };
  var id = nextTradeId_(ctx), stamp = iso_(ctx.now);
  ctx.tab.appendRow([id, stamp, OWNER_NAMES[team], OWNER_NAMES[to], a.names.join(', '), b.names.join(', '), 'Proposed', '', '', '', '', stamp]);
  ctx.rows.push({ row: ctx.tab.getLastRow(), id: id, proposed: ctx.now, from: team, to: to, give: a.names, get: b.names, status: 'Proposed', accepted: '', ends: null, vetoes: 0, note: '' });
  console.log('Trade ' + id + ' proposed: ' + team + ' → ' + to);
  return { ok: true, msg: 'Offer ' + id + ' sent to ' + OWNER_NAMES[to] + '. Only the two of you can see it until they accept.' };
}

function acceptTrade_(ctx, team, id) {
  var t = findTrade_(ctx, id);
  if (!t || t.to !== team || t.status !== 'Proposed') return { ok: false, error: 'That offer is no longer open.' };
  var w = ctx.window; if (!w.canAccept) return { ok: false, error: w.reason };
  var elim = eliminatedMsg_(ctx, [t.from, t.to]); if (elim) return { ok: false, error: elim };
  var a = onRoster_(ctx, t.from, t.give), b = onRoster_(ctx, t.to, t.get);
  if (a.error || b.error) { setTrade_(ctx, t, { status: 'Cancelled', note: 'A player is no longer on the roster.' }); return { ok: false, error: (a.error || b.error) + ' The offer was cancelled.' }; }
  var am = amRule_(ctx, t.from, t.to, a.names, b.names);
  if (am) { setTrade_(ctx, t, { status: 'Cancelled', note: am }); return { ok: false, error: am + ' The offer was cancelled.' }; }
  var busy = t.give.concat(t.get).filter(function (p) { return inReview_(ctx, p, t.id); });
  if (busy.length) return { ok: false, error: busy.join(', ') + ' is already in a trade under review. Try again after it ends.' };
  var ends = new Date(ctx.now.getTime() + REVIEW_HOURS * 3600000);
  setTrade_(ctx, t, { status: 'Under review', accepted: iso_(ctx.now), ends: iso_(ends), vetoes: 0 });
  // Any other open offer with one of these players is off right away (the player is tied up in this trade).
  var tied = t.give.concat(t.get).map(key_), dropped = [];
  ctx.rows.forEach(function (o) {
    if (o.id !== t.id && o.status === 'Proposed' && o.give.concat(o.get).some(function (p) { return tied.indexOf(key_(p)) >= 0; })) {
      setTrade_(ctx, o, { status: 'Cancelled', note: 'A player in it is now in ' + t.id + '.' }); dropped.push(o.id);
    }
  });
  notify_('🤝 **Trade under review** (' + t.id + '): ' + tradeLine_(t) + '.\nThe other 6 owners have until ' + fmtEt_(ends) +
    ' to veto. ' + VETOES_NEEDED + ' vetoes stop it. Vote with your PIN: ' + SITE_URL + '#trades', true);
  return { ok: true, msg: 'Accepted. The league has 24 hours to review it (until ' + fmtEt_(ends) + ').' + (dropped.length ? ' Other offers with those players were cancelled: ' + dropped.join(', ') + '.' : '') };
}

function closeOffer_(ctx, team, id, side, status) {
  var t = findTrade_(ctx, id);
  if (!t || t[side] !== team || t.status !== 'Proposed') return { ok: false, error: 'That offer is no longer open.' };
  setTrade_(ctx, t, { status: status });
  return { ok: true, msg: 'Offer ' + t.id + ' ' + status.toLowerCase() + '.' };
}

function vetoTrade_(ctx, team, id) {
  var t = findTrade_(ctx, id);
  if (!t || t.status !== 'Under review') return { ok: false, error: 'That trade is not under review any more.' };
  if (t.from === team || t.to === team) return { ok: false, error: "You can't veto your own trade." };
  if (ctx.now >= t.ends) return { ok: false, error: 'The review window has ended.' };
  var props = PropertiesService.getScriptProperties(), key = 'veto:' + t.id;
  var voters = String(props.getProperty(key) || '').split(',').filter(String);
  if (voters.indexOf(team) >= 0) return { ok: false, error: 'You already vetoed this trade.' };
  voters.push(team);
  props.setProperty(key, voters.join(','));
  if (voters.length >= VETOES_NEEDED) {
    setTrade_(ctx, t, { status: 'Vetoed', vetoes: voters.length, note: 'Vetoed by league vote.' });
    notify_('🚫 **Trade vetoed** (' + t.id + '): ' + tradeLine_(t) + '. ' + voters.length + ' owners voted to veto.', false);
    return { ok: true, msg: 'Veto counted. That was the ' + VETOES_NEEDED + 'th veto, so the trade is off.' };
  }
  setTrade_(ctx, t, { vetoes: voters.length });
  return { ok: true, msg: 'Veto counted (' + voters.length + ' of ' + VETOES_NEEDED + '). Your vote is anonymous.' };
}

// Review ended → Approved (players re-checked) and overlapping offers cancelled; offers past the cutoff expire.
// Caller holds the script lock.
function settleTrades_(ctx) {
  ctx.rows.forEach(function (t) {
    if (t.status === 'Under review' && t.ends && ctx.now >= t.ends) {
      var a = onRoster_(ctx, t.from, t.give), b = onRoster_(ctx, t.to, t.get);
      if (a.error || b.error) { setTrade_(ctx, t, { status: 'Cancelled', note: 'Roster changed during review: ' + (a.error || b.error) }); return; }
      var am = amRule_(ctx, t.from, t.to, a.names, b.names);
      if (am) { setTrade_(ctx, t, { status: 'Cancelled', note: am }); notify_('❌ **Trade cancelled** (' + t.id + '): ' + am, false); return; }
      setTrade_(ctx, t, { status: 'Approved', note: 'Approved: waiting for the commissioner to move the players.' });
      var moved = t.give.concat(t.get).map(key_);
      ctx.rows.forEach(function (o) {
        if (o.status === 'Proposed' && o.give.concat(o.get).some(function (p) { return moved.indexOf(key_(p)) >= 0; }))
          setTrade_(ctx, o, { status: 'Cancelled', note: 'A player in it was traded in ' + t.id + '.' });
      });
      notify_('✅ **Trade approved** (' + t.id + '): ' + tradeLine_(t) + '. The players move once the commissioner processes it.', false);
    } else if (t.status === 'Proposed' && ctx.window.known && !ctx.window.canAccept) {
      setTrade_(ctx, t, { status: 'Expired', note: 'Not accepted before the trade cutoff.' });
    }
  });
}

// Run from the Discord trigger (lock already held there).
function tradeTick_() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  if (!ss.getSheetByName(TRADES_TAB)) return;
  var now = new Date(), ctx = tradeCtx_(now, true);   // the tick just refreshed the lock check
  settleTrades_(ctx);
  tradeSnapPut_(ctx, now);   // what the Trades tab opens from
}

// Opening the Trades tab: the trade rows, window and eliminated teams from a copy (rebuilt after any trade action, and by
// the 5-minute tick), the owner's roster from the cached Private Lineup.
function tradeSnapPut_(ctx, now) {
  var w = ctx.window || {}, until = new Date(now.getTime() + (w.known ? 330000 : 30000));
  [w.lockAt, w.cutoff].forEach(function (d) { if (d && d > now && d < until) until = d; });
  snapPut_('trade:snap', { rows: ctx.rows, window: w, elim: ctx.elim }, until);
}
function tradeCtxCached_(now) {
  var s = snapGet_('trade:snap', now);
  if (!s) { var c = tradeCtx_(now, true); tradeSnapPut_(c, now); s = { rows: c.rows, window: c.window, elim: c.elim }; }
  s.rows.forEach(function (t) { t.proposed = when_(t.proposed); t.ends = when_(t.ends); });   // dates were stored as text
  ['lockAt', 'cutoff'].forEach(function (k) { if (s.window[k]) s.window[k] = when_(s.window[k]); });
  s.now = now;
  s.rosterOf = function (team) { return lineupFor_(team).eligible; };
  return s;
}

// ── What the owner sees after their PIN ────────────────────────────────────

function tradeView_(ctx, team) {
  var voters = PropertiesService.getScriptProperties();
  var pub = function (t) { return { id: t.id, from: t.from, to: t.to, give: t.give, get: t.get, status: t.status,
    proposed: t.proposed ? iso_(t.proposed) : null, ends: t.ends ? iso_(t.ends) : null, vetoes: t.vetoes, note: t.note }; };
  return {
    window: { open: ctx.window.open, canAccept: ctx.window.canAccept, reason: ctx.window.reason || null,
              lockAt: ctx.window.lockAt ? iso_(ctx.window.lockAt) : null, cutoff: ctx.window.cutoff ? iso_(ctx.window.cutoff) : null },
    eliminated: Object.keys(ctx.elim),
    roster: (ctx.rosterOf(team) || []),
    offers: ctx.rows.filter(function (t) { return t.status === 'Proposed' && (t.from === team || t.to === team); }).map(pub),
    reviews: ctx.rows.filter(function (t) { return t.status === 'Under review'; }).map(function (t) {
      var v = pub(t), who = String(voters.getProperty('veto:' + t.id) || '').split(',');
      v.mine = t.from === team || t.to === team; v.voted = who.indexOf(team) >= 0; return v; })
  };
}

// ── Data ───────────────────────────────────────────────────────────────────

// fast = a send/decline/veto: use the short-lived copies of the lock check, the eliminated list and each owner's roster
// (rebuilt by every move, so they stay right) instead of re-reading three spreadsheets. Accepting and the tick read the files.
function tradeCtx_(now, cached, fast) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var tab = ss.getSheetByName(TRADES_TAB);
  if (!tab) { tab = ss.insertSheet(TRADES_TAB); tab.getRange(1, 1, 1, TRADES_HEAD.length).setValues([TRADES_HEAD]); }
  var last = tab.getLastRow(), vals = last > 1 ? tab.getRange(2, 1, last - 1, TRADES_HEAD.length).getDisplayValues() : [];
  var ids = {}; Object.keys(OWNER_NAMES).forEach(function (k) { ids[OWNER_NAMES[k].toLowerCase()] = k; });
  var rows = vals.map(function (r, i) {
    return { row: i + 2, id: String(r[0]).trim(), proposed: when_(r[1]), from: ids[String(r[2]).trim().toLowerCase()] || '',
      to: ids[String(r[3]).trim().toLowerCase()] || '', give: splitNames_(r[4]), get: splitNames_(r[5]), status: String(r[6]).trim(),
      accepted: String(r[7] || '').trim(), ends: when_(r[8]), vetoes: Number(r[9]) || 0, note: String(r[10] || '').trim() };
  }).filter(function (t) { return t.id; });
  var rosters = {};
  var ctx = { now: now, ss: ss, tab: tab, rows: rows, window: tradeWindow_(now, cached), elim: elimFast_(ss, fast),
    rosterOf: function (team) {
      if (!rosters[team]) rosters[team] = fast ? lineupFor_(team).eligible : readLineup(SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup')).eligible;
      return rosters[team];
    } };
  return ctx;
}

// Trading window from the lineup lock and Season Setup periods. Fails closed.
function tradeWindow_(now, cached) {
  try {
    var windows = periodWindows_(seasonPeriods_(), cachedBp_());
    var po = windows.filter(function (w) { return w.periodId === PLAYOFF_PERIOD; })[0];
    if (po && now >= po.from) return { known: true, open: false, canAccept: false, reason: 'Trading is closed for the playoffs.' };
    var lock = lockState(now, cached);
    if (lock.locked) return { known: true, open: false, canAccept: false, reason: 'Trades are closed while rosters are locked. ' + (lock.reason || '') };
    var next = windows.filter(function (w) { return w.from > now; })[0];
    var cutoff = next ? new Date(next.from.getTime() - REVIEW_HOURS * 3600000) : null;
    if (cutoff && now >= cutoff) return { known: true, open: true, canAccept: false, lockAt: next.from, cutoff: cutoff,
      reason: 'Offers closed 24 hours before the next lock (' + fmtEt_(next.from) + ') so the league review can finish. Trading reopens after the period.' };
    return { known: true, open: true, canAccept: true, lockAt: next ? next.from : null, cutoff: cutoff };
  } catch (e) {
    console.error(e);
    return { known: false, open: false, canAccept: false, reason: "Can't confirm the lock time right now, so trading is paused. Try again shortly." };
  }
}

function elimFast_(ss, fast) {
  if (fast) { var s = snapGet_('trade:snap'); if (s && s.elim) return s.elim; }
  return eliminated_(ss);
}

// Owners marked eliminated in Standings 2.0 "Playoff status" (found by header). {teamId: true}
function eliminated_(ss) {
  var out = {}, sh = ss.getSheetByName('Standings 2.0'); if (!sh) return out;
  var v = sh.getRange(1, 1, 10, Math.min(40, sh.getMaxColumns())).getDisplayValues();
  var col = v[0].map(function (h) { return String(h).trim().toLowerCase(); }).indexOf('playoff status');
  if (col < 0) return out;
  var ids = {}; Object.keys(OWNER_NAMES).forEach(function (k) { ids[OWNER_NAMES[k].toLowerCase()] = k; });
  v.slice(1).forEach(function (r) { var id = ids[String(r[0]).trim().toLowerCase()]; if (id && /elim/i.test(r[col])) out[id] = true; });
  return out;
}

function eliminatedMsg_(ctx, teams) {
  var out = teams.filter(function (t) { return ctx.elim[t]; });
  return out.length ? OWNER_NAMES[out[0]] + ' is out of playoff contention, so they can\'t trade.' : null;
}

// Names must be on the team's current roster (its Private Lineup "Eligible roster", D7:D12). Returns the roster spelling.
function onRoster_(ctx, team, names) {
  var roster = ctx.rosterOf(team) || [], out = [];
  for (var i = 0; i < names.length; i++) {
    var hit = roster.filter(function (r) { return key_(r) === key_(names[i]); })[0];
    if (!hit) return { error: names[i] + ' is not on ' + OWNER_NAMES[team] + "'s roster." };
    out.push(hit);
  }
  return { names: out };
}

// Pro-Am rule: same number of AM players each way, and at most one AM on each roster afterwards. null = OK.
function amRule_(ctx, from, to, give, get) {
  var am = amPlayers_();
  if (!am) return "Can't read the Pro/AM column in List2.0 right now, so trades are paused. Try again shortly.";
  var n = function (list) { return list.filter(function (p) { return am[key_(p)]; }).length; };
  if (n(give) !== n(get)) return 'An AM player can only be traded for another AM player (each roster keeps 5 Pro spots and 1 AM spot).';
  var after = function (team, out, inn) {
    var outK = out.map(key_);
    return n((ctx.rosterOf(team) || []).filter(function (p) { return outK.indexOf(key_(p)) < 0; }).concat(inn));
  };
  if (after(from, give, get) > 1) return OWNER_NAMES[from] + ' would have more than one AM player.';
  if (after(to, get, give) > 1) return OWNER_NAMES[to] + ' would have more than one AM player.';
  return null;
}

// {playerKey: true} for every List2.0 player marked "AM" in the column headed "Pro/AM" (U:Z). null if unreadable.
// Cached 10 minutes. Shared with Lineups.gs and Discord.gs.
function amPlayers_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('fgbf:am');
  if (hit) return JSON.parse(hit);
  try {
    var sh = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getSheetByName('List2.0');
    var head = sh.getRange(1, 21, 1, 6).getDisplayValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var col = head.indexOf('pro/am'); if (col < 0) return null;
    var out = {};
    sh.getRange(2, 21, 399, 6).getDisplayValues().forEach(function (r) { if (r[0] && /^am$/i.test(String(r[col]).trim())) out[key_(r[0])] = true; });
    try { cache.put('fgbf:am', JSON.stringify(out), 600); } catch (e) {}
    return out;
  } catch (e) { console.error(e); return null; }
}

function inReview_(ctx, name, exceptId) {
  return ctx.rows.some(function (t) { return t.status === 'Under review' && t.id !== exceptId && t.give.concat(t.get).some(function (p) { return key_(p) === key_(name); }); });
}

function setTrade_(ctx, t, ch) {
  // One write for the row's status..updated columns (G:L) instead of up to six: every write to the big workbook is slow.
  if (ch.status) t.status = ch.status;
  if (ch.accepted) t.accepted = ch.accepted;
  if (ch.ends) t.ends = new Date(ch.ends);
  if (ch.vetoes != null) t.vetoes = ch.vetoes;
  if (ch.note) t.note = ch.note;
  ctx.tab.getRange(t.row, 7, 1, 6).setValues([[t.status, t.accepted || '', t.ends ? iso_(t.ends) : '', String(t.vetoes || 0), t.note || '', iso_(ctx.now)]]);
}

function findTrade_(ctx, id) { return ctx.rows.filter(function (t) { return t.id === String(id || '').trim(); })[0]; }
function nextTradeId_(ctx) {
  var n = ctx.rows.reduce(function (m, t) { return Math.max(m, Number(String(t.id).replace(/\D/g, '')) || 0); }, 0) + 1;
  return 'T-' + ('00' + n).slice(-3);
}
function tradeLine_(t) { return OWNER_NAMES[t.from] + ' sends ' + t.give.join(', ') + ' to ' + OWNER_NAMES[t.to] + ' for ' + t.get.join(', '); }
function cleanList_(v) {
  var seen = {}, out = [];
  (Array.isArray(v) ? v : []).slice(0, 6).forEach(function (x) { var s = String(x || '').trim(); if (s && !seen[key_(s)]) { seen[key_(s)] = 1; out.push(s); } });
  return out;
}
function splitNames_(v) { return String(v || '').split(',').map(function (s) { return s.trim(); }).filter(String); }
function key_(n) { var s = String(n || '').trim(); return (TRADE_ALIASES[s.toLowerCase()] || s).toLowerCase(); }
function when_(v) { var d = v ? new Date(String(v).trim()) : null; return d && !isNaN(d) ? d : null; }
function iso_(d) { return Utilities.formatDate(d, 'America/New_York', "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function fmtEt_(d) { return Utilities.formatDate(d, 'America/New_York', "EEE MMM d, h:mm a") + ' ET'; }

// Discord (Discord.gs post_). Never blocks a trade: a missing webhook or a Discord error is only logged.
function notify_(text, ping) { try { post_(text, ping); } catch (e) { console.error(e); } }

// ── Trade analyzer (commissioner chose the method, 2026-12-14) ─────────────────────────────────────────────────────────
// Public and read-only: GET <feed>/exec?trade=1&a=<team>&b=<team>&give=Name,Name&get=Name,Name (Code.gs doGet routes it).
// Lineup strength = the best 4 of a team's 6 rostered players by the sheet's own "2.0 Avg" (Lineup Center, the number the
// site shows as "proj"). No role limits, like the league's lineup rule. Players without an average count 0 and are listed.
// The answer is an estimate for comparing rosters, never a score, record or result. It reads only the feed's kept copy of
// Lineup Center (already public), never the workbook itself unless no copy exists, and writes nothing.
function analyzeTrade_(p) {
  var a = String(p.a || '').toLowerCase(), b = String(p.b || '').toLowerCase();
  if (!OWNER_NAMES[a] || !OWNER_NAMES[b] || a === b) return { ok: false, error: 'Pick two different teams.' };
  var give = splitNames_(p.give).slice(0, 6), get = splitNames_(p.get).slice(0, 6);
  var rosters = analyzerRosters_();
  if (!rosters || !rosters[a] || !rosters[b]) return { ok: false, error: 'Rosters are not in the feed right now. Try again in a minute.' };
  var has = function (list, n) { return list.some(function (x) { return key_(x.name) === key_(n); }); };
  var missA = give.filter(function (n) { return !has(rosters[a], n); }), missB = get.filter(function (n) { return !has(rosters[b], n); });
  if (missA.length || missB.length) return { ok: false, error: 'Not on that roster: ' + missA.concat(missB).join(', ') + '.' };
  var avgOf = {}; Object.keys(rosters).forEach(function (t) { rosters[t].forEach(function (x) { avgOf[key_(x.name)] = x; }); });
  var swap = function (list, out, inn) {
    var outK = out.map(key_);
    return list.filter(function (x) { return outK.indexOf(key_(x.name)) < 0; }).concat(inn.map(function (n) { return avgOf[key_(n)]; }));
  };
  var side = function (team, before, after) {
    var s0 = best4_(before), s1 = best4_(after);
    return { team: team, before: s0, after: s1, change: r2_(s1.total - s0.total) };
  };
  return { ok: true, method: 'Best 4 of 6 by the sheet\'s 2.0 Avg (estimate, not a score)',
    give: give, get: get,
    sides: [side(a, rosters[a], swap(rosters[a], give, get)), side(b, rosters[b], swap(rosters[b], get, give))],
    noAvg: Object.keys(avgOf).filter(function (k) { return avgOf[k].avg == null; }).map(function (k) { return avgOf[k].name; })
      .filter(function (n) { return give.concat(get).some(function (x) { return key_(x) === key_(n); }); }) };
}
function best4_(list) {
  var sorted = list.slice().sort(function (x, y) { return (y.avg == null ? -1 : y.avg) - (x.avg == null ? -1 : x.avg); });
  var top = sorted.slice(0, 4);
  return { total: r2_(top.reduce(function (s, x) { return s + (x.avg || 0); }, 0)),
    starters: top.map(function (x) { return { name: x.name, avg: x.avg }; }),
    bench: sorted.slice(4).map(function (x) { return { name: x.name, avg: x.avg }; }) };
}
function r2_(n) { return Math.round(n * 100) / 100; }
// Team → [{ name, avg }] from the feed's kept copy of Lineup Center (same blocks js/feedmap.js reads: header row with the
// owner in A/G and "(W–L)" in C/I, then 2 rows, then 6 players: name in D/J, 2.0 Avg in C/I). Kept 10 minutes on its own,
// because a trade or lineup save clears the feed copy.
function analyzerRosters_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('ana:rosters');
  var body = readCache(cache);
  if (!body && hit) try { return JSON.parse(hit); } catch (e) {}
  if (!body) body = warmFeed_(cache);
  if (!body) return null;
  var rows = ((JSON.parse(body).raw || {}).lineupSheet) || [], ids = {}, out = {};
  Object.keys(OWNER_NAMES).forEach(function (k) { ids[OWNER_NAMES[k].toLowerCase()] = k; });
  for (var i = 0; i < rows.length; i++) [0, 6].forEach(function (c) {
    var r = rows[i] || [], id = ids[String(r[c] || '').trim().toLowerCase()];
    if (!id || !/\(\s*\d+\s*[–-]\s*\d+/.test(r[c + 2] || '')) return;
    var list = [];
    for (var j = i + 3; j < i + 9 && j < rows.length; j++) {
      var name = String((rows[j] || [])[c + 3] || '').trim(); if (!name) continue;
      var v = Number(String((rows[j] || [])[c + 2] || '').replace(/[^\d.\-]/g, ''));
      list.push({ name: TRADE_ALIASES[name.toLowerCase()] || name, avg: String((rows[j] || [])[c + 2] || '').trim() !== '' && isFinite(v) ? v : null });
    }
    out[id] = list;
  });
  try { cache.put('ana:rosters', JSON.stringify(out), 600); } catch (e) {}
  return out;
}
