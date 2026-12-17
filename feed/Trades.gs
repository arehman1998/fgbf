/**
 * FGBF owner trades with a league veto (commissioner approved, 2026-12-11).
 *
 * The site POSTs here (through doPost in Lineups.gs) with the owner's team and PIN, the same PINs the lineup form
 * uses. Successful reviews automatically update both rosters and transaction history.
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
 *           Vetoed | Processed (Approved is a legacy status).
 * Only Under review, Vetoed, Approved and Processed rows are sent to the public feed (Code.gs).
 *
 * Time-based steps (review ended → Processed, offers expiring at the accept cutoff) run on every trade call and on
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
  var bad = checkOwnerCredential_(team, req);
  if (bad) return { ok: false, error: bad };

  // Opening the tab only reads: no script lock (the 15-minute stats run and the 5-minute Discord tick hold it for up to a
  // minute, and waiting on them made opening slow) and no settling (the 5-minute trigger does that).
  if (String(req.action || '') === 'trade_load') return { ok: true, view: tradeView_(tradeCtxCached_(new Date()), team) };
  // Writes take the user lock, not the script lock: the stats run and the Discord tick hold the script lock for up to a
  // minute, and a send used to queue behind them (2 minutes). Writes still queue behind each other and the tick's settle step.
  var guard = LockService.getUserLock();
  if (!ownerLock_(guard, req.action)) return {ok:false,error:'League busy. Nothing submitted. Try again shortly.'};
  try {
    if (req.action === 'trade_veto') return submitVeto_(team, String(req.id || ''));
    var now = new Date(), act = String(req.action || ''), ctx = tradeCtx_(now, true, act !== 'trade_accept');
    settleTrades_(ctx);
    var out;
    if (act === 'trade_propose') out = proposeTrade_(ctx, team, req);
    else if (act === 'trade_accept') out = acceptTrade_(ctx, team, req.id);
    else if (act === 'trade_decline') out = closeOffer_(ctx, team, req.id, 'to', 'Declined');
    else if (act === 'trade_cancel') out = closeOffer_(ctx, team, req.id, 'from', 'Cancelled');
    else return {ok:false,error:'Unknown trade action.'};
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
  function samePlayers(x,y) { return JSON.stringify(x.map(function(n){return key_(n);}).sort()) === JSON.stringify(y.map(function(n){return key_(n);}).sort()); }
  if (ctx.rows.some(function(t){return t.status === 'Proposed' && t.from === team && t.to === to &&
      samePlayers(t.give,a.names) && samePlayers(t.get,b.names);}))
    return {ok:false,error:'That offer is already pending.'};
  var am = amRule_(ctx, team, to, a.names, b.names); if (am) return { ok: false, error: am };
  var id = nextTradeId_(ctx), stamp = iso_(ctx.now);
  ctx.tab.appendRow([id, stamp, OWNER_NAMES[team], OWNER_NAMES[to], a.names.join(', '), b.names.join(', '), 'Proposed', '', '', '', '', stamp]);
  ctx.rows.push({ row: ctx.tab.getLastRow(), id: id, proposed: ctx.now, from: team, to: to, give: a.names, get: b.names, status: 'Proposed', accepted: '', ends: null, vetoes: 0, note: '' });
  if (typeof pushQueue_ === 'function') pushQueue_('tradeOffer',id,[to]);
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
  SpreadsheetApp.flush();
  var delivery = announceReview_(t) ? '' : ' Discord delivery pending. Automatic retry scheduled.';
  return { ok: true, msg: 'Accepted. The league has 24 hours to review it (until ' + fmtEt_(ends) + ').' + delivery + (dropped.length ? ' Other offers with those players were cancelled: ' + dropped.join(', ') + '.' : '') };
}

function closeOffer_(ctx, team, id, side, status) {
  var t = findTrade_(ctx, id);
  if (!t || t[side] !== team || t.status !== 'Proposed') return { ok: false, error: 'That offer is no longer open.' };
  setTrade_(ctx, t, { status: status });
  return { ok: true, msg: 'Offer ' + t.id + ' ' + status.toLowerCase() + '.' };
}

// Already PIN checked and under the shared user lock. A vote only needs the
// trade record. Avoid loading rosters, schedules and scores or evicting the full feed.
function voteRows_() {
  var book = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var data = Sheets.Spreadsheets.Values.get(book, "'" + TRADES_TAB + "'!A2:L").values || [];
  return {book:book, rows:parseTradeRows_(data)};
}
function publicVote_(t) {
  return {id:t.id, status:t.status, vetoes:t.vetoes};
}
function voteTotals_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('trade:totals');
  if (hit) return hit;
  var totals = JSON.stringify({totals:voteRows_().rows.filter(function(t){
    return TRADE_PUBLIC.indexOf(t.status) >= 0;
  }).map(publicVote_)});
  if (totals.length < 80000) cache.put('trade:totals', totals, 5);
  return totals;
}
function submitVeto_(team, id) {
  var ctx = voteRows_();
  ctx.now = new Date();
  var t = findTrade_(ctx, id);
  if (!t || !t.from || !t.to || !t.ends || t.status !== 'Under review')
    return {ok:false,error:'Review unavailable. Reload Trades.'};
  var out = vetoTrade_(ctx, team, id);
  if (out.ok) {
    snapDrop_('trade:snap');
    CacheService.getScriptCache().remove('trade:totals');
    out.vote = publicVote_(t);
    if (t.status === 'Vetoed') announceResult_(t);
  }
  return out;
}

function vetoTrade_(ctx, team, id) {
  var t = findTrade_(ctx, id);
  if (!t || t.status !== 'Under review') return { ok: false, error: 'That trade is not under review any more.' };
  if (t.from === team || t.to === team) return { ok: false, error: "You can't veto your own trade." };
  if (ctx.now >= t.ends) return { ok: false, error: 'The review window has ended.' };
  var props = PropertiesService.getScriptProperties(), key = 'veto:' + t.id;
  var voters = String(props.getProperty(key) || '').split(',').filter(String);
  if (voters.indexOf(team) >= 0) return { ok: false, error: 'You already vetoed this trade.' };
  if (voters.length !== t.vetoes) return {ok:false,error:'Vote count needs verification. Contact the commissioner.'};
  voters.push(team);
  var finalVote = voters.length >= VETOES_NEEDED;
  props.setProperty(key, voters.join(','));
  try {
    {
      var status = finalVote ? 'Vetoed' : 'Under review';
      var values = [[status,t.accepted,iso_(t.ends),voters.length,finalVote ? 'Vetoed by league vote.' : t.note || '',iso_(ctx.now)]];
      Sheets.Spreadsheets.Values.update({values:values},ctx.book,"'" + TRADES_TAB + "'!G"+t.row+":L"+t.row,{valueInputOption:'RAW'});
      t.status=status; t.vetoes=voters.length;
    }
  } catch (err) {
    // A timeout may have committed. Only revert the private marker after checking the sheet.
    var saved = findTrade_(voteRows_(),id);
    if (saved && saved.vetoes === voters.length-1) props.setProperty(key,voters.slice(0,-1).join(','));
    if (!saved || saved.vetoes !== voters.length) throw err;
    t.status=saved.status; t.vetoes=saved.vetoes;
  }
  if (finalVote) return {ok:true,msg:'Veto counted. Four vetoes blocked this trade.'};
  return { ok: true, msg: 'Veto counted (' + voters.length + ' of ' + VETOES_NEEDED + '). Your vote is anonymous.' };
}

// One key per public event. Only save the delivery marker after Discord accepts the post.
// Existing live reviews get a catch-up notice. Historical results are never replayed.
function tradePost_(t, event, message, ping) {
  var props = PropertiesService.getScriptProperties(), key = 'tradePost:' + t.id + ':' + event;
  try {
    if (props.getProperty(key) === 'sent') return true;
    // A public review/result only, after the existing trade state update. No private offer text.
    if (typeof pushQueue_ === 'function') {
      var kind = {review:'tradeReview',Processed:'tradeProcessed',Vetoed:'tradeVeto',Cancelled:'tradeCancelled'}[event];
      var at = Date.now(), end = t.ends && new Date(t.ends).getTime(), accepted = new Date(t.accepted).getTime();
      // A veto can occur immediately after acceptance, up to 24 hours before the scheduled end.
      if (kind && end && (event==='review' ? at>=accepted && at-accepted<12*3600000 : at>=end-24*3600000 && at<end+12*3600000))
        pushQueue_(kind,t.id,null);
    }
    post_(message, ping);
    props.setProperty(key, 'sent');
    return true;
  } catch (e) {
    try { props.setProperty(key, 'pending'); } catch (ignored) {}
    console.error('Discord delivery unconfirmed: ' + t.id + ' ' + event);
    return false;
  }
}

function announceReview_(t) {
  return tradePost_(t, 'review', '🤝 **TRADE UNDER REVIEW · ' + t.id + '**\n' + tradeLine_(t) +
    '\nOther 6 owners: ' + VETOES_NEEDED + ' anonymous vetoes block the trade. Ends ' + fmtEt_(t.ends) +
    ' (<t:' + Math.floor(t.ends.getTime()/1000) + ':R>).\nReview and vote with your PIN: ' + SITE_URL + '#trades', true);
}

function announceResult_(t) {
  var message = t.status === 'Processed' ? '✅ **Trade processed** · Rosters updated' :
    t.status === 'Vetoed' ? '🚫 **Trade vetoed** · ' + t.vetoes + ' vetoes' : '❌ **Trade cancelled**';
  return tradePost_(t, t.status, message + ' (' + t.id + ')\n' + tradeLine_(t) + '\n' + SITE_URL + '#trades', false);
}

// Both owners, their saved selections, transaction rows and the completion marker commit together.
// The user lock serializes this with pickups, waivers and other trade actions.
function processTrade_(ctx, t) {
  if (t.status !== 'Under review' || !t.ends || ctx.now < t.ends || !ctx.window.open ||
      !ctx.window.known || t.vetoes >= VETOES_NEEDED) return false;
  var names = t.give.concat(t.get);
  if (!t.give.length || t.give.length !== t.get.length || t.from === t.to ||
      new Set(names.map(key_)).size !== names.length) throw Error('Invalid exchange ' + t.id);
  var roster = ctx.ss.getSheetByName('Rosters 2.0'), positions = readRosters_(ctx.ss, 'Rosters 2.0');
  var tx = ctx.ss.getSheetByName('Transactions'), subs = ctx.ss.getSheetByName(SUBMISSIONS_TAB);
  var requests = [], changes = [], logs = [];
  function row(values) {
    return {values:values.map(function(v){return {userEnteredValue:{stringValue:String(v)}};})};
  }
  function put(sheet,r,c,values) {
    requests.push({updateCells:{start:{sheetId:sheet.getSheetId(),rowIndex:r-1,columnIndex:c-1},
      rows:[row(values)],fields:'userEnteredValue'}});
  }
  var saved = subs.getLastRow()>1 ? subs.getRange(2,1,subs.getLastRow()-1,5).getDisplayValues() : [];
  function side(team, outgoing, incoming) {
    var owner = OWNER_NAMES[team], swaps = new Map();
    outgoing.forEach(function(p,i) {
      var hits = positions[team].filter(function(x){return key_(x.name) === key_(p);});
      if (hits.length !== 1 || roster.getRange(hits[0].row,hits[0].col).getFormula()) throw Error('Check roster for '+t.id);
      put(roster,hits[0].row,hits[0].col,[incoming[i]]);
      swaps.set(key_(p),incoming[i]);
      logs.push(row([fmtEt_(ctx.now),owner,'Trade',incoming[i],p,t.id]));
    });
    saved.forEach(function(r,i){
      if (String(r[0]).trim().toLowerCase() !== owner.toLowerCase()) return;
      r.slice(1).forEach(function(p,j){if(swaps.has(key_(p))) put(subs,i+2,j+2,[swaps.get(key_(p))]);});
    });
    changes.push({team:team,swaps:swaps});
  }
  side(t.from,t.give,t.get);
  side(t.to,t.get,t.give);
  requests.push({appendCells:{sheetId:tx.getSheetId(),rows:logs,fields:'userEnteredValue'}});
  put(ctx.tab,t.row,7,['Processed',t.accepted,iso_(t.ends),t.vetoes,'Automatic roster update',iso_(ctx.now)]);
  SpreadsheetApp.flush();
  if (ctx.window.lockAt && Date.now() >= ctx.window.lockAt.getTime()) return false;
  Sheets.Spreadsheets.batchUpdate({requests:requests},ctx.ss.getId());
  t.status='Processed'; t.note='Automatic roster update';
  changes.forEach(function(change){
    var team=change.team;
    ctx.rosters[team]=ctx.rosters[team].map(function(p){return change.swaps.get(key_(p)) || p;});
    try {
      var sh=SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup');
      sh.getRange('B7:D12').getDisplayValues().forEach(function(r,i){
        r.forEach(function(p,j){
          var add=change.swaps.get(key_(p));
          if (add) sh.getRange(i+7,j+2).setValue(add);
        });
      });
      SpreadsheetApp.flush();
    } catch(e) {
      notify_('⚠️ '+t.id+' rosters updated. Check the private lineup for '+OWNER_NAMES[team]+'.',false);
    }
    snapDrop_('lu:'+team);
  });
  snapDrop_('moves:v2:snap');
  snapDrop_('trade:snap');
  CacheService.getScriptCache().remove('raw:n');
  return true;
}

// Never replay old Approved or Processed rows.
function settleTrades_(ctx) {
  ctx.rows.forEach(function (t) {
    if (t.status === 'Under review' && t.ends && ctx.now >= t.ends) {
      if (!ctx.window.known || !ctx.window.open) return;
      var a = onRoster_(ctx, t.from, t.give), b = onRoster_(ctx, t.to, t.get);
      if (!amPlayers_()) return;
      var problem = a.error || b.error || amRule_(ctx, t.from, t.to, a.names, b.names);
      if (problem || t.vetoes >= VETOES_NEEDED) {
        setTrade_(ctx,t,{status:t.vetoes >= VETOES_NEEDED ? 'Vetoed' : 'Cancelled',note:problem || 'Vetoed by league vote.'});
        announceResult_(t);
        return;
      }
      if (!processTrade_(ctx,t)) return;
      var moved = t.give.concat(t.get).map(key_);
      ctx.rows.forEach(function (o) {
        if (o.status === 'Proposed' && o.give.concat(o.get).some(function (p) { return moved.indexOf(key_(p)) >= 0; }))
          setTrade_(ctx, o, { status: 'Cancelled', note: 'A player in it was traded in ' + t.id + '.' });
      });
      announceResult_(t);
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
  ctx.rows.forEach(function(t){
    if (t.status === 'Under review' && t.ends && now < t.ends) announceReview_(t);
    if (t.ends && t.accepted && ['Vetoed','Processed','Cancelled'].indexOf(t.status)>=0 &&
        PropertiesService.getScriptProperties().getProperty('tradePost:'+t.id+':review')) announceResult_(t);
  });
  tradeSnapPut_(ctx, now);   // what the Trades tab opens from
}

// Only reuse the window and eliminated teams. Offers and ownership are always read together on a warm open.
function tradeSnapPut_(ctx, now) {
  var w = ctx.window || {}, until = new Date(now.getTime() + (w.known ? 330000 : 30000));
  [w.lockAt, w.cutoff].forEach(function (d) { if (d && d > now && d < until) until = d; });
  snapPut_('trade:snap', { window: w, elim: ctx.elim }, until);
}
// One fresh public roster snapshot per request, shared by both sides and validation.
// Never cache private lineup selections or use them to establish ownership.
function tradeRosters_(ss, grid) {
  var rows = grid ? rosterRows_(grid) : readRosters_(ss, 'Rosters 2.0'), result = {}, seen = new Set();
  Object.keys(OWNER_NAMES).forEach(function (id) {
    var list = rows[id] || [];
    if (list.length !== 6) throw Error('Incomplete trade roster: ' + id);
    result[id] = list.map(function (entry) {
      var name = entry.name, k = key_(name);
      if (!k || seen.has(k) || name.charAt(0) === '#') throw Error('Invalid trade roster: ' + id);
      seen.add(k);
      return TRADE_ALIASES[name.toLowerCase()] || name;
    });
  });
  return result;
}
function attachTradeRosters_(ctx, ss, grid) {
  ctx.rosters = tradeRosters_(ss, grid);
  ctx.rosterOf = function (team) { return ctx.rosters[team] || []; };
  return ctx;
}

function tradeCtxCached_(now) {
  var s = snapGet_('trade:snap', now);
  if (!s) { var c = tradeCtx_(now, true); tradeSnapPut_(c, now); return c; }
  // Only the window and eligibility may be reused. Read both sides and offers together.
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var data = Sheets.Spreadsheets.Values.batchGet(id, {
    ranges:["'Rosters 2.0'!A1:P30", "'"+TRADES_TAB+"'!A2:L"]
  }).valueRanges;
  s.rows = parseTradeRows_((data[1].values || []).map(function(r){return r.concat(Array(12).fill(''));}));
  ['lockAt', 'cutoff'].forEach(function (k) { if (s.window[k]) s.window[k] = when_(s.window[k]); });
  s.now = now;
  return attachTradeRosters_(s, null, data[0].values || []);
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
    roster: ctx.rosterOf(team), rosters: ctx.rosters,
    offers: ctx.rows.filter(function (t) { return t.status === 'Proposed' && (t.from === team || t.to === team); }).map(pub),
    reviews: ctx.rows.filter(function (t) { return t.status === 'Under review'; }).map(function (t) {
      var v = pub(t), who = String(voters.getProperty('veto:' + t.id) || '').split(',');
      v.mine = t.from === team || t.to === team; v.voted = who.indexOf(team) >= 0; return v; })
  };
}

// ── Data ───────────────────────────────────────────────────────────────────

// Only lock and elimination metadata can use short-lived copies.
function tradeCtx_(now, cached, fast) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var tab = ss.getSheetByName(TRADES_TAB);
  if (!tab) { tab = ss.insertSheet(TRADES_TAB); tab.getRange(1, 1, 1, TRADES_HEAD.length).setValues([TRADES_HEAD]); }
  var last = tab.getLastRow(), vals = last > 1 ? tab.getRange(2, 1, last - 1, TRADES_HEAD.length).getDisplayValues() : [];
  var rows = parseTradeRows_(vals);
  return attachTradeRosters_({ now: now, ss: ss, tab: tab, rows: rows,
    window: tradeWindow_(now, cached), elim: elimFast_(ss, fast) }, ss);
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

// Names must be on the team's current roster (Rosters 2.0). Returns the roster spelling.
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
// Best four of six using current membership and List2.0 averages. Estimate only.
function analyzeTrade_(p) {
  var a = String(p.a || '').toLowerCase(), b = String(p.b || '').toLowerCase();
  if (!OWNER_NAMES[a] || !OWNER_NAMES[b] || a === b) return { ok: false, error: 'Pick two different teams.' };
  var give = splitNames_(p.give).slice(0, 6), get = splitNames_(p.get).slice(0, 6);
  var rosters = analyzerRosters_();
  if (!rosters || !rosters[a] || !rosters[b]) return { ok: false, error: 'Rosters are unavailable. Try again in a minute.' };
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
function analyzerRosters_() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var rosters = tradeRosters_(ss), sheet = ss.getSheetByName('List2.0'), avg = new Map();
  if (!sheet) return null;
  sheet.getRange(2, 2, Math.max(1, sheet.getLastRow() - 1), 2).getDisplayValues().forEach(function (row) {
    var value = String(row[1]).trim();
    if (row[0] && value && isFinite(Number(value))) avg.set(key_(row[0]), Number(value));
  });
  Object.keys(rosters).forEach(function (id) {
    rosters[id] = rosters[id].map(function (name) {
      var k = key_(name);
      return { name: name, avg: avg.has(k) ? avg.get(k) : null };
    });
  });
  return rosters;
}

function parseTradeRows_(vals) {
  var ids = {}; Object.keys(OWNER_NAMES).forEach(function (k) { ids[OWNER_NAMES[k].toLowerCase()] = k; });
  return vals.map(function (r, i) {
    return { row: i + 2, id: String(r[0]).trim(), proposed: when_(r[1]), from: ids[String(r[2]).trim().toLowerCase()] || '',
      to: ids[String(r[3]).trim().toLowerCase()] || '', give: splitNames_(r[4]), get: splitNames_(r[5]), status: String(r[6]).trim(),
      accepted: String(r[7] || '').trim(), ends: when_(r[8]), vetoes: Number(r[9]) || 0, note: String(r[10] || '').trim() };
  }).filter(function (t) { return t.id; });
}
