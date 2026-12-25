/**
 * FGBF Moves: waiver claims and free agent pickups from the site (commissioner approved, 2026-12-14).
 * Design and rules: feed/MOVES.md. Replaces the Google waiver form.
 *
 * The site POSTs here (through doPost in Lineups.gs) with the owner's team and PIN, the same PINs as the lineup
 * and trade forms. Fails closed: if the phase, the rosters or the Pro/AM list can't be read, nothing changes.
 *
 * Phases (from Season Setup, Breaking Point match times and the weekly audit's handoff):
 *   locked  – a period is being played, or the last one isn't Final yet.
 *   claims  – 24 hours from the handoff (normally Mon 12:00 a.m. → Tue 12:00 a.m. ET). Owners enter ranked,
 *             private add/drop claims. Every player on no roster is on waivers.
 *   running – the claims window has closed and the run hasn't happened yet (a few minutes at most).
 *   fa      – after the run until the next lock. Free agents are added instantly, first come first served.
 *   form    – a claims window that started before MOVES_SINCE: claims still go through the old Google Form.
 *
 * The claim run uses a rolling waiver order (commissioner, 2026-12-14): a team that wins a claim drops to the back,
 * and when several teams win in one run the first winner ends up last (8th), the next 7th, and so on.
 *
 * Writes (approved): the private "Waiver Claims" tab, the dropped player's cell in "Rosters 2.0",
 * the Waivers (U) and F/A (R) lists in "Rosters 2.0", the owner's Private Lineup (Lineup!B7:D12), their row in
 * "Lineup Submissions", "Transactions", and the waiver order (Standings 2.0 "Waiver", Rosters 2.0
 * "Waiver Order" list). Never scores, scoring tabs, Lineup Center or "FGBF 2027 — Commissioner Waivers".
 * The public feed (Code.gs) never reads the Waiver Claims tab.
 */

var CLAIMS_TAB = 'Waiver Claims';
var CLAIMS_HEAD = ['ID', 'Entered (ET)', 'Owner', 'Period', 'Rank', 'Add', 'Drop', 'Status', 'Note', 'Processed (ET)', 'Waivers until (ET)'];
var MAX_CLAIMS = 10, WAIVER_HOURS = 24, CLAIM_HOURS = 24;
// Claims windows that start before this used the Google Form. Kickoff's window (Mon Dec 14) runs here too
// (commissioner, 2026-12-14); claims already sent on the form are copied into the Waiver Claims tab.
var MOVES_SINCE = new Date('2026-12-13T00:00:00-05:00');
var ROSTER_TABS = ['Rosters 2.0'];
var ROSTER_COLS = [2, 6, 10, 14];   // owner blocks B / F / J / N; the owner's name is the header, 6 players below it

function handleMoves(req) {
  var team = String(req.team || '').toLowerCase();
  var bad = checkOwnerCredential_(team, req);
  if (bad) return { ok: false, error: bad };
  if (req.action === 'moves_receipt') return pickupReceipt_(team,req) || {pending:true};
  // Opening the tab only reads: no script lock (the 15-minute stats run and the 5-minute Discord tick hold it for up to a
  // minute, and waiting on them made opening slow) and no settling (the 5-minute trigger runs claims and clears waivers).
  if (String(req.action || '') === 'moves_load') return { ok: true, view: movesView_(movesOpen_(new Date()), team) };
  var guard = LockService.getUserLock();   // not the script lock: the stats run and Discord tick hold that for up to a minute
  var pickup=req.action==='moves_add', started=Date.now();
  if (!ownerLock_(guard, req.action)) return {ok:false,error:'League busy. Nothing submitted. Try again shortly.'};
  try {
    if (pickup) {
      if (typeof newAmAssertClaimClear_ === 'function') {
        var claimProps=PropertiesService.getScriptProperties();
        if(claimProps.getProperty('newAm:claimUnconfirmed:'+claimProps.getProperty('SHEET_ID')))
          return {ok:false,error:'Waiver recovery pending commissioner review. No move was submitted.'};
      }
      var done=pickupReceipt_(team,req);
      if (done) return done;
      var fast=pickupSnapshot_();
      fast.started=started;
      console.log('Pickup read ms '+(Date.now()-started));
      if (req.requestId && fast.rows.some(function(c){return c.team===team && c.status==='Done' && c.note==='Free agent add '+req.requestId;}))
        return {ok:true,msg:'Already recorded. Reload Moves to refresh.',view:movesView_(fast,team)};
      var result=freeAgentAdd_(fast,team,req);
      if (!result.uncertain) pickupReceipt_(team,req,{ok:result.ok,msg:result.msg,error:result.error});
      try { result.view=movesView_(fast,team); } catch(e) {console.error('Pickup view unavailable');}
      return result;
    }
    var now = new Date(), act = String(req.action || ''), ctx = movesCtx_(now);
    settleMoves_(ctx);
    snapDrop_('moves:v2:snap');   // any write changes what the tab shows; the next open rebuilds it
    var out;
    if (act === 'moves_claim') out = enterClaim_(ctx, team, req);
    else if (act === 'moves_cancel') out = cancelClaim_(ctx, team, req.id);
    else if (act === 'moves_reorder') out = reorderClaims_(ctx, team, req.ids);
    else if (act === 'moves_setdrop') out = setDrop_(ctx, team, req.id, req.drop);
    else return {ok:false,error:'Unknown move.'};
    SpreadsheetApp.flush();
    snapDrop_('moves:v2:snap');
    if (!out.ok) { out.view = movesView_(ctx, team); return out; }
    if (out.changed) CacheService.getScriptCache().remove('raw:n');   // public feed rebuilds on its next read
    out.view = movesView_(ctx, team);   // same copy, already updated: no second read
    return out;
  } finally { guard.releaseLock(); }
}

// Run from discordTick (lock already held): claim run once the window closes, then expired waivers → free agents.
function movesTick_() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  if (!ss.getSheetByName(CLAIMS_TAB)) return;
  var now = new Date(), ctx = movesCtx_(now, true);   // the tick just refreshed the lock check
  settleMoves_(ctx, true);
  movesSnapPut_(ctx, now);   // what the Moves tab opens from
  if (typeof newAmPublish_ === 'function') newAmPublish_(ctx);
  if (typeof newAmNotify_ === 'function') newAmNotify_(ctx);
}

// Opening the Moves tab: phase, rosters, waivers, claims, player list and waiver order from a copy (rebuilt after any
// move or claim, and by the 5-minute tick). It's good until the next phase change, at most 5.5 minutes. Claims in it
// stay private: movesView_ only returns the asking owner's.
function movesSnapPut_(ctx, now) {
  var p = ctx.phase, k = p.kind;
  if (k === 'unknown') return;   // failed closed: never keep it
  var until = new Date(now.getTime() + (k === 'running' || (k === 'locked' && !p.changeAt) ? 60000 : 330000));
  [p.changeAt, p.claimsFrom, p.claimsTo, p.lockAt].forEach(function (d) { d = d && new Date(d); if (d && d > now && d < until) until = d; });
  if (typeof newAmPublic_ === 'function') newAmPublic_(ctx).forEach(function(x){var d=x.deadline && new Date(x.deadline);if(d && d>now && d<until) until=d;});
  snapPut_('moves:v2:snap', { rows: ctx.rows, phase: p, rosters: ctx.rosters, waivers: ctx.waivers,
    pool: k === 'claims' || k === 'fa' ? ctx.pool : [], order: waiverOrder_(ctx.ss) }, until);
}
function movesCtxCached_(now) {
  var s = snapGet_('moves:v2:snap', now);
  if (!s) {
    var c = movesCtx_(now, true); movesSnapPut_(c, now);
    s = { rows: c.rows, phase: c.phase, rosters: c.rosters, waivers: c.waivers, pool: (c.phase.kind === 'claims' || c.phase.kind === 'fa') ? c.pool : [], order: waiverOrder_(c.ss) };
  }
  s.rows.forEach(function (r) { r.entered = when_(r.entered); r.processed = when_(r.processed); r.until = when_(r.until); });   // dates were stored as text
  ['claimsFrom', 'claimsTo', 'lockAt', 'changeAt'].forEach(function (k) { if (s.phase[k]) s.phase[k] = when_(s.phase[k]); });
  s.now = now;
  return s;
}

// Run from the editor: shows the phase, the waiver order and what the claim run would do, without writing.
function previewMoves() {
  var ctx = movesCtx_(new Date());
  var p = ctx.phase;
  Logger.log('Phase: ' + p.kind + (p.reason ? ' (' + p.reason + ')' : '') + (p.claimsTo ? ' · claims close ' + fmtEt_(p.claimsTo) : '') +
             (p.lockAt ? ' · next lock ' + fmtEt_(p.lockAt) : ''));
  Logger.log('Waiver order: ' + waiverOrder_(ctx.ss).map(function (t) { return OWNER_NAMES[t]; }).join(', '));
  if (p.periodId) Logger.log('Claim run would do: ' + JSON.stringify(simulateRun_(ctx), null, 1));
}

// Run from the editor after processing a waiver-form claims window (Kickoff only): opens free agency on the site.
function formClaimsDone() {
  var p = movesPhase_(new Date());
  if (p.kind !== 'running' || !p.periodId) { Logger.log('Nothing to open: phase is ' + p.kind + '.'); return; }
  PropertiesService.getScriptProperties().setProperty('claimsRun:' + p.periodId, iso_(new Date()));
  CacheService.getScriptCache().remove('raw:n');
  Logger.log('Free agency is open on the site for ' + p.name + '.');
}

// ── Phase ─────────────────────────────────────────────────────────────────

function movesPhase_(now, cached) {
  try {
    var lock = lockState(now, cached);   // Lineups.gs: Lineup Center 🔒 banner or a period being played. Fails closed.
    if (lock.locked) return { kind: 'locked', changeAt: lock.unlocksAt || null, reason: lock.reason.replace(/^Lineups are locked/, 'Rosters are locked') };
    var periods = seasonPeriods_(), w = periodWindows_(periods, cachedBp_());
    if (w.some(function(x){return now>=x.from && now<x.to;})) return {kind:'locked',reason:'Rosters are locked during matches.'};
    var prev = w.filter(function (x) { return x.to <= now; }).pop(), next = w.filter(function (x) { return x.from > now; })[0];
    var lockAt = next ? next.from : null;
    if (!prev) return { kind: 'locked', reason: 'Moves open after the first period of the season.', lockAt: lockAt };
    var props = PropertiesService.getScriptProperties(), done = props.getProperty('finalDone:' + prev.periodId);
    var row = periods.filter(function (p) { return p.id === prev.periodId; })[0] || {};
    if (!done && String(row.status || '').toLowerCase() === 'active')
      return { kind: 'locked', reason: (prev.name || prev.periodId) + ' is not Final yet. Waiver claims open once it is.', lockAt: lockAt };
    var from = prev.to;   // the Monday 12:00 a.m. ET handoff, or later if late stats held the audit
    if (done && new Date(done).getTime() - prev.to.getTime() > 3600000) from = new Date(done);
    var to = new Date(from.getTime() + CLAIM_HOURS * 3600000);
    if (lockAt && lockAt < to) to = lockAt;
    var base = { periodId: prev.periodId, name: prev.name || prev.periodId, claimsFrom: from, claimsTo: to, lockAt: lockAt, firstKnown: !!(next && next.firstKnown) };
    if (from < MOVES_SINCE) {   // the commissioner processes the form's claims, then runs formClaimsDone()
      if (now < to) return merge_(base, { kind: 'form', form: true, reason: 'Claims for this window go on the waiver form. Free agency opens here once the commissioner has processed them (after ' + fmtEt_(to) + ').' });
      if (!props.getProperty('claimsRun:' + prev.periodId)) return merge_(base, { kind: 'running', form: true, reason: 'Waiting for the commissioner to process the waiver form claims. Free agency opens right after.' });
      return merge_(base, { kind: 'fa' });
    }
    if (now < to) return merge_(base, { kind: 'claims' });
    if (!props.getProperty('claimsRun:' + prev.periodId)) return merge_(base, { kind: 'running', reason: 'Waiver claims are being processed. Try again in a few minutes.' });
    return merge_(base, { kind: 'fa' });
  } catch (e) {
    console.error(e);
    return { kind: 'unknown', reason: "Can't confirm the waiver window right now, so moves are paused. Try again shortly." };
  }
}

// ── Actions ───────────────────────────────────────────────────────────────

function enterClaim_(ctx, team, req) {
  var add = String(req.add || '').trim(), drop = String(req.drop || '').trim();
  var special = typeof newAmAvailable_ === 'function' && newAmAvailable_(ctx,add);
  if (special ? special.phase !== 'claim' || ['claims','fa'].indexOf(ctx.phase.kind)<0 : ctx.phase.kind !== 'claims')
    return {ok:false,error:special ? 'This new AM is not accepting claims right now.' : phaseError_(ctx.phase,'claims')};
  var chk = moveCheck_(ctx, team, add, drop, false); if (chk.error) return { ok: false, error: chk.error };
  var mine = pendingFor_(ctx, team);
  if (mine.length >= MAX_CLAIMS) return { ok: false, error: 'You already have ' + MAX_CLAIMS + ' claims. Cancel one first.' };
  if (mine.some(function (c) { return key_(c.add) === key_(chk.add) && key_(c.drop) === key_(chk.drop); }))
    return { ok: false, error: 'You already have that claim.' };
  var id = nextId_(ctx, 'W'), rank = mine.length + 1;
  logClaim_(ctx, team, { id: id, rank: rank, add: chk.add, drop: chk.drop, status: 'Pending', note: '', period: special ? newAmRecord_(ctx,add).id : ctx.phase.periodId });
  return { ok: true, msg: 'Claim ' + rank + ' saved: add ' + chk.add + ', drop ' + chk.drop + '. Only you can see it. Claims run ' + fmtEt_(special ? special.deadline : ctx.phase.claimsTo) + '.' };
}

function cancelClaim_(ctx, team, id) {
  if (['claims','fa'].indexOf(ctx.phase.kind) < 0) return { ok: false, error: phaseError_(ctx.phase, 'claims') };
  var c = pendingFor_(ctx, team).filter(function (x) { return x.id === String(id || '').trim(); })[0];
  if (!c) return { ok: false, error: 'That claim is no longer pending.' };
  setClaim_(ctx, c, { status: 'Cancelled' });
  pendingFor_(ctx, team).forEach(function (x, i) { if (x.rank !== i + 1) setClaim_(ctx, x, { rank: i + 1 }); });
  return { ok: true, msg: 'Claim cancelled.' };
}

// A claim copied from the old waiver form has no drop yet: the owner picks one before the run.
function setDrop_(ctx, team, id, drop) {
  if (['claims','fa'].indexOf(ctx.phase.kind) < 0) return { ok: false, error: phaseError_(ctx.phase, 'claims') };
  var c = pendingFor_(ctx, team).filter(function (x) { return x.id === String(id || '').trim(); })[0];
  if (!c) return { ok: false, error: 'That claim is no longer pending.' };
  var chk = moveCheck_(ctx, team, c.add, String(drop || '').trim(), false); if (chk.error) return { ok: false, error: chk.error };
  ctx.tab.getRange(c.row, 7).setValue(chk.drop); c.drop = chk.drop;
  return { ok: true, msg: 'Claim saved: add ' + chk.add + ', drop ' + chk.drop + '.' };
}

function reorderClaims_(ctx, team, ids) {
  if (['claims','fa'].indexOf(ctx.phase.kind) < 0) return { ok: false, error: phaseError_(ctx.phase, 'claims') };
  var mine = pendingFor_(ctx, team), want = (Array.isArray(ids) ? ids : []).map(function (x) { return String(x).trim(); });
  if (want.length !== mine.length || mine.some(function (c) { return want.indexOf(c.id) < 0; }))
    return { ok: false, error: 'Your claims changed. Reload and try again.' };
  mine.forEach(function (c) { var r = want.indexOf(c.id) + 1; if (c.rank !== r) setClaim_(ctx, c, { rank: r }); });
  return { ok: true, msg: 'Claim order saved.' };
}

// Free agency only. The caller holds the same user lock as discordTick.
// One Sheets request commits every change in the league workbook. Never fall
// back to sequential writes, even if the Advanced Sheets service is disabled.
// One live read under the owner lock. All data stays local to this invocation.
// Google enforces protected ranges on the atomic write. Never retry a write on timeout.
function pickupSnapshot_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var book = Sheets.Spreadsheets.get(id, {
    ranges:["'Rosters 2.0'!A1:U200","'List2.0'!B1:C1000","'List2.0'!J1:J1000",
      "'List2.0'!U1:Z1000","'Lineup Center'!A5","'Standings 2.0'!A1:W10",
      "'Transactions'!A1:F1","'Lineup Submissions'!A1:E","'Waiver Claims'!A1:K"],
    fields:'sheets(properties(sheetId,title),merges,data(startRow,startColumn,rowData(values(effectiveValue,userEnteredValue(formulaValue)))))'
  });
  var tabs = {};
  book.sheets.forEach(function(s) {
    var cells = [], title = s.properties.title;
    (s.data || []).forEach(function(g) {
      (g.rowData || []).forEach(function(row,i) {
        var n = (g.startRow || 0)+i, dest = cells[n] || (cells[n]=[]);
        (row.values || []).forEach(function(cell,j) {
          dest[(g.startColumn || 0)+j] = cell;
        });
      });
    });
    function at(r,c) { return (cells[r-1] || [])[c-1] || {}; }
    function value(r,c) {
      var v = at(r,c).effectiveValue || {};
      return v.numberValue != null ? v.numberValue : v.stringValue || '';
    }
    if (title==='Lineup Center' && (at(5,1).effectiveValue || {}).errorValue) throw Error('Lock banner error');
    function values(r,c,h,w) {
      return Array.from({length:h},function(_,i) {
        return Array.from({length:w},function(_,j){return value(r+i,c+j);});
      });
    }
    tabs[title] = {id:s.properties.sheetId || 0, title:title, value:value, values:values, length:cells.length,
      check:function(r,c) {
        var cell = at(r,c);
        if ((cell.userEnteredValue || {}).formulaValue || (cell.effectiveValue || {}).errorValue)
          throw Error('Formula or error in '+title);
        (s.merges || []).forEach(function(m) {
          var top = m.startRowIndex || 0, left = m.startColumnIndex || 0;
          if (r<=top || r>m.endRowIndex || c<=left || c>m.endColumnIndex) return;
          if (title!=='Rosters 2.0' || ROSTER_COLS.indexOf(c)<0 || r!==top+1 || c!==left+1 ||
              m.endRowIndex!==r || m.endColumnIndex-left>3) throw Error('Unsupported merge');
        });
      }};
  });
  var roster=tabs['Rosters 2.0'], list=tabs['List2.0'], hist=tabs[CLAIMS_TAB], subs=tabs[SUBMISSIONS_TAB];
  if (!roster || !list || !subs || !hist || !hist.value(1,1) || !tabs.Transactions.value(1,1) ||
      !tabs['Lineup Center'].length || !tabs['Standings 2.0']) throw Error('Missing pickup data');
  var banner = tabs['Lineup Center'].value(5,1);
  if (typeof banner !== 'string') throw Error('Invalid lock banner');
  var now=new Date(), phase=movesPhase_(now,true);
  if (String(tabs['Lineup Center'].value(5,1)).indexOf('🔒')===0 ||
      (phase.lockAt && now>=new Date(phase.lockAt))) phase={kind:'locked',reason:'Rosters are locked.'};
  var pro=list.values(1,21,1,6)[0].map(function(x){return String(x).trim().toLowerCase();}).indexOf('pro/am');
  if (pro<0) throw Error('Missing Pro/AM');
  var am={}, stats=[], roles=[];
  for (var i=2;i<=list.length;i++) {
    var info=[list.value(i,2),list.value(i,3)];
    info[8]=list.value(i,10); stats.push(info);
    roles.push([list.value(i,21),list.value(i,22)]);
    if (/^am$/i.test(String(list.value(i,21+pro)).trim())) am[key_(list.value(i,21))]=true;
  }
  function names(col) {return roster.values(2,col,199,1).map(function(r){return String(r[0]).trim();}).filter(Boolean);}
  var waivers=names(21);
  return {bookId:id, tabs:tabs, now:now, phase:phase, am:am, waivers:waivers,
    rows:claimRows_(hist.values(2,1,hist.length-1,11)),
    order:orderRows_(tabs['Standings 2.0'].values(1,1,10,23)),
    rosters:rosterRows_(roster.values(1,1,30,16)),
    pool:poolRows_(stats,roles,names(18),waivers)};
}

function pickupReceipt_(team, req, result) {
  if (!/^[a-f0-9-]{32,36}$/i.test(String(req.requestId || ''))) return null;
  var k='fa:receipt:'+team+':'+req.requestId;
  try {
    var cache=CacheService.getScriptCache();
    if (result) {cache.put(k,JSON.stringify(result),600);return result;}
    var v=cache.get(k);
    return v ? JSON.parse(v) : null;
  } catch(e) {return null;}
}

function previewPickupSpeed() {
  var start=Date.now(), ctx=pickupSnapshot_();
  if (ctx.order.length!==Object.keys(OWNER_NAMES).length ||
      Object.keys(OWNER_NAMES).some(function(t){return !ctx.rosters[t] || ctx.rosters[t].length!==6;}))
    throw Error('Check roster or waiver order');
  console.log('Read and validate: '+(Date.now()-start)+' ms. Phase '+ctx.phase.kind+'. No writes or notifications.');
}

function freeAgentAdd_(ctx, team, req) {
  if (ctx.phase.kind !== 'fa') return { ok: false, error: phaseError_(ctx.phase, 'fa') };
  var chk = moveCheck_(ctx, team, String(req.add || '').trim(), String(req.drop || '').trim(), true);
  if (chk.error) return { ok: false, error: chk.error };
  var add = chk.add, drop = chk.drop, owner = OWNER_NAMES[team];
  var until = new Date(ctx.now.getTime() + WAIVER_HOURS * 3600000);
  var id = nextId_(ctx, 'F'), plan;
  try {
    ctx.requestId=/^[a-f0-9-]{32,36}$/i.test(req.requestId || '') ? req.requestId : '';
    plan = freeAgentPlan_(ctx, team, add, drop, until, id);
  } catch (e) {
    console.error('Free agent preflight failed: ' + e.message);
    return { ok: false, error: 'Pickup blocked before saving. Ask the commissioner to check the roster and move settings.' };
  }
  try {
    if (ctx.phase.lockAt && Date.now()>=new Date(ctx.phase.lockAt).getTime()) return {ok:false,error:'Rosters are locked.'};
    Sheets.Spreadsheets.batchUpdate({requests: plan.requests}, ctx.bookId || ctx.ss.getId());
  } catch (e) {
    // Transport timeouts are ambiguous. Do not retry a potentially committed append.
    console.error('Free agent batch failed: ' + String(e.message).split('\n')[0].slice(0,180));
    try { snapDrop_('moves:v2:snap'); CacheService.getScriptCache().remove('raw:n'); } catch (ignored) {}
    return {ok:false, uncertain:true, error:'Could not confirm pickup. Check Transactions and reload before trying again.'};
  }
  ctx.waivers.push(drop);
  ctx.rosters[team].forEach(function(p) { if (key_(p.name) === key_(drop)) p.name = add; });
  var msg = add + ' is on your roster. ' + drop + ' is on waivers for 24 hours.';
  pickupReceipt_(team,req,{ok:true,msg:msg});
  try { snapDrop_('moves:v2:snap'); CacheService.getScriptCache().remove('raw:n'); } catch(ignored) {}
  console.log('Pickup committed ms '+(Date.now()-ctx.started));
  // Discord and the separate private workbook cannot be part of the Sheets batch.
  try {
    post_('🆕 ' + owner + ' added **' + add + '** (free agent) and dropped ' + drop + '. ' + drop + ' is on waivers until ' + fmtEt_(until) + '.', true);
  } catch (e) {
    console.error('Discord delivery unconfirmed for ' + id);
    msg += ' Discord delivery unconfirmed. Tell the commissioner. Do not resubmit.';
  }
  try {
    var sh = SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup');
    sh.getRange('B7:D12').getDisplayValues().forEach(function(r, ri) {
      r.forEach(function(x, ci) {
        if (x && key_(x) === key_(drop)) sh.getRange(7 + ri, 2 + ci).setValue(add);
      });
    });
    SpreadsheetApp.flush();
    snapDrop_('lu:' + team);
  } catch (e) {
    console.error('Private lineup sync unconfirmed for ' + id);
    msg += ' Private lineup sync needs commissioner review. Do not resubmit.';
  }
  console.log('Pickup complete ms '+(Date.now()-ctx.started));
  return {ok:true, changed:true, msg:msg};
}

function freeAgentPlan_(ctx, team, add, drop, until, id) {
  var ss = ctx.ss, owner = OWNER_NAMES[team], requests = [], tabs=ctx.tabs;
  function sheet(name){return tabs ? tabs[name] : ss.getSheetByName(name);}
  function sheetId(sh){return tabs ? sh.id : sh.getSheetId();}
  var tx = sheet('Transactions'), subs = sheet(SUBMISSIONS_TAB);
  var roster = sheet('Rosters 2.0');
  if (!tx || (!tabs && !tx.getLastRow()) || !subs || !roster || (!tabs && !ctx.tab) || !ctx.phase.periodId ||
      typeof Sheets === 'undefined') throw Error('Required sheet, period or Sheets service missing');
  function row(values) {
    return {values:values.map(function(x) { return {userEnteredValue:{stringValue:String(x)}}; })};
  }
  function put(sh, r, c, value) {
    if (tabs) sh.check(r,c);
    else {
    var cell = sh.getRange(r,c);
    var label = sh.getName() + '!' + cell.getA1Notation();
    if (cell.getFormula()) throw Error(label + ' contains a formula');
    if (!cell.canEdit()) throw Error(label + ' is not editable by the executing account');
    if (cell.isPartOfMerge()) {
      var block = cell.getMergedRanges()[0];
      if (!block || block.getRow() !== r || block.getColumn() !== c || block.getNumRows() !== 1 ||
          ROSTER_TABS.indexOf(sh.getName()) < 0 || ROSTER_COLS.indexOf(c) < 0 || block.getNumColumns() > 3)
        throw Error(label + ' has an unsupported merge');
      if (!block.canEdit()) throw Error(label + ' merged range is not editable');
      console.log(label + ' is the editable anchor of ' + block.getA1Notation());
    }
    }
    requests.push({updateCells:{start:{sheetId:sheetId(sh),rowIndex:r-1,columnIndex:c-1},
      rows:[row([value])],fields:'userEnteredValue'}});
  }
  function append(sh, values) {
    requests.push({appendCells:{sheetId:sheetId(sh),rows:[row(values)],fields:'userEnteredValue'}});
  }
  ROSTER_TABS.forEach(function(name) {
    var all = tabs ? ctx.rosters : readRosters_(ss, name), hits = [];
    Object.keys(OWNER_NAMES).forEach(function(t) {
      if (!all[t] || all[t].length !== 6) throw Error('Incomplete roster in ' + name);
      all[t].forEach(function(p) {
        if (key_(p.name) === key_(add)) throw Error('Already rostered in ' + name);
        if (key_(p.name) === key_(drop)) {
          if (t !== team) throw Error('Different owner in ' + name);
          hits.push(p);
        }
      });
    });
    if (hits.length !== 1) throw Error('Roster mismatch in ' + name);
    put(sheet(name), hits[0].row, hits[0].col, add);
  });
  // R is the underlying pool, including rostered names. U is the waiver list.
  [21,18].forEach(function(col) {
    var range = tabs ? null : roster.getRange(2,col,199,1), names = tabs ? roster.values(2,col,199,1) : range.getDisplayValues(), formulas = tabs ? null : range.getFormulas();
    var free = -1, found = false;
    names.forEach(function(r,i) {
      var n = String(r[0]).trim();
      if (n && key_(n) === key_(drop)) found = true;
      if (col === 21 && n && key_(n) === key_(add)) throw Error('Player now on waivers');
      if (!n && (tabs || !formulas[i][0]) && free < 0) free = i;
    });
    if (found && col === 21) throw Error('Drop already on waivers');
    if (found) return;
    if (free < 0) throw Error('Player list full');
    put(roster,free+2,col,drop);
  });
  var end=tabs ? subs.length : subs.getLastRow();
  if (end > 1) {
    (tabs ? subs.values(2,1,end-1,5) : subs.getRange(2,1,end-1,5).getDisplayValues()).forEach(function(r,i) {
      if (String(r[0]).trim().toLowerCase() !== owner.toLowerCase()) return;
      r.slice(1).forEach(function(x,j) { if (x && key_(x) === key_(drop)) put(subs,i+2,j+2,add); });
    });
  }
  var now = iso_(ctx.now);
  append(tx,[Utilities.formatDate(ctx.now,'America/New_York','yyyy-MM-dd h:mm a'),owner,'Free agent',add,drop,'Free agent add (site)']);
  append(tabs ? tabs[CLAIMS_TAB] : ctx.tab,[id,now,owner,ctx.phase.periodId,'',add,drop,'Done',ctx.requestId ? 'Free agent add '+ctx.requestId : 'Free agent add',now,iso_(until)]);
  return {requests:requests};
}

// Editor-only read check. No pickup, settlement, private lineup read or webhook call.
function previewFreeAgentSetup() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  if (!ss.getSheetByName(CLAIMS_TAB)) throw Error('Missing move history');
  Sheets.Spreadsheets.get(ss.getId(), {fields:'spreadsheetId'});
  var ctx = movesCtx_(new Date());
  if (ctx.phase.kind !== 'fa') throw Error('Free agency is not open: ' + ctx.phase.kind);
  var chk = moveCheck_(ctx, 'ar', 'Spart', 'Skyz', true);
  if (chk.error) throw Error(chk.error);
  freeAgentPlan_(ctx,'ar',chk.add,chk.drop,new Date(ctx.now.getTime()+86400000),'PREVIEW');
  if (!PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK')) throw Error('Discord is not configured');
  console.log('PASS: AR pickup preflight. No changes or Discord messages. Delivery not tested.');
}

// ── Claim run ─────────────────────────────────────────────────────────────

// Caller holds the script lock. Runs the claims when the window has closed, then clears expired waivers.
function settleMoves_(ctx, scheduled) {
  if (scheduled && typeof newAmRecoverClearance_ === 'function') newAmRecoverClearance_(ctx);
  else if (typeof newAmAssertClaimClear_ === 'function') newAmAssertClaimClear_(ctx);
  var props = PropertiesService.getScriptProperties();
  if (ctx.phase.kind === 'running' && !ctx.phase.form) {
    var due = typeof newAmDue_ === 'function' ? newAmDue_(ctx,!!scheduled) : [];
    if (due.length && !scheduled) return; // settle simultaneously on the existing transaction tick
    var ids = [ctx.phase.periodId].concat(due);
    var r = due.length ? newAmRunGuardedClaims_(ctx,ids,due) : runClaims_(ctx,false,ids);
    if (r.ok) {
      if (due.length) clearNewAm_(ctx,due);
      props.setProperty('claimsRun:' + ctx.phase.periodId, iso_(ctx.now));
      if (typeof pushQueue_ === 'function') {
        var affected = pushOwners_((r.won || []).concat(r.lost || []).map(function(x){return x.team;}));
        pushQueue_('waiver',ctx.phase.periodId,affected);
      }
      notify_(runMessage_(ctx, r), 'users', userIds_(r.won.map(function (w) { return { owner: OWNER_NAMES[w.team] }; })));
      CacheService.getScriptCache().remove('raw:n');
      ctx.phase = movesPhase_(ctx.now);
    }
  }
  if (ctx.phase.kind === 'fa') clearExpiredWaivers_(ctx);
  if (scheduled && typeof settleNewAm_ === 'function') settleNewAm_(ctx);
}

function simulateRun_(ctx) { return runClaims_(ctx, true); }

// Rolling waiver order: the highest team in the current order with a valid pending claim gets its best one, then
// moves down to just above this run's earlier winners. Repeats until nobody has a valid claim left.
function runClaims_(ctx, dryRun, dueIds) {
  var pid = ctx.phase.periodId, order = waiverOrder_(ctx.ss);
  if (order.length !== Object.keys(OWNER_NAMES).length) {
    console.error('Waiver order incomplete: ' + order.join(','));
    return { ok: false, error: 'Waiver order is incomplete in Standings 2.0.' };
  }
  var pending = ctx.rows.filter(function (c) { return c.status === 'Pending' && (dueIds ? dueIds.indexOf(c.period) >= 0 : c.period === pid); });
  if(dueIds && dueIds.some(function(id){return /^N-/.test(id);}) && Object.keys(OWNER_NAMES).some(function(t){return !ctx.rosters[t] || ctx.rosters[t].length!==6;})) return {ok:false,error:'Incomplete roster; no claims processed.'};
  var byTeam = {}; pending.forEach(function (c) { (byTeam[c.team] = byTeam[c.team] || []).push(c); });
  Object.keys(byTeam).forEach(function (t) { byTeam[t].sort(function (a, b) { return a.rank - b.rank; }); });
  var winners = [], won = [], lost = [], until = new Date(ctx.now.getTime() + WAIVER_HOURS * 3600000);
  var awarded = true;
  while (awarded) {
    awarded = false;
    for (var i = 0; i < order.length && !awarded; i++) {
      var t = order[i], list = (byTeam[t] || []).filter(function (c) { return c.status === 'Pending'; });
      for (var j = 0; j < list.length; j++) {
        var c = list[j], chk = moveCheck_(ctx, t, c.add, c.drop, false);
        if (chk.error) { lost.push({ team: t, add: c.add, drop: c.drop, why: chk.error }); c.status = 'Lost'; if (!dryRun) setClaim_(ctx, c, { status: 'Lost', note: chk.error, processed: iso_(ctx.now) }); continue; }
        if (!dryRun) {
          var done = applyMove_(ctx, t, chk.add, chk.drop, 'Waiver');
          if (done.error) { lost.push({ team: t, add: c.add, drop: c.drop, why: done.error }); c.status = 'Lost'; setClaim_(ctx, c, { status: 'Lost', note: done.error, processed: iso_(ctx.now) }); continue; }
          setClaim_(ctx, c, { status: 'Won', note: 'Waiver #' + (i + 1) + ' at the time', processed: iso_(ctx.now), until: iso_(until) });
        } else simulateApply_(ctx, t, chk.add, chk.drop);
        c.status = 'Won';
        won.push({ team: t, add: chk.add, drop: chk.drop, spot: i + 1 });
        if (winners.indexOf(t) < 0) {
          winners.push(t);
          var rest = order.filter(function (x) { return winners.indexOf(x) < 0; });
          order = rest.concat(winners.slice().reverse());   // first winner last
        }
        awarded = true;
        break;
      }
    }
  }
  // Anything still pending (a team with no waiver spot) is lost.
  pending.forEach(function (c) { if (c.status === 'Pending') { lost.push({ team: c.team, add: c.add, drop: c.drop, why: 'No waiver spot.' }); if (!dryRun) setClaim_(ctx, c, { status: 'Lost', note: 'No waiver spot.', processed: iso_(ctx.now) }); } });
  if (!dryRun && winners.length) writeWaiverOrder_(ctx.ss, order);
  return { ok: true, won: won, lost: lost, order: order.map(function (t) { return OWNER_NAMES[t]; }) };
}

function runMessage_(ctx, r) {
  if (!r.won.length) return '📋 **Waiver claims processed** (' + ctx.phase.name + '): no claims were awarded. Waiver order stays the same.';
  var lines = ['📋 **Waiver claims processed** (' + ctx.phase.name + '):'];
  r.won.forEach(function (w) { lines.push('• ' + OWNER_NAMES[w.team] + ' adds **' + w.add + '**, drops ' + w.drop); });
  lines.push('New waiver order: ' + r.order.join(', ') + '.');
  return lines.join('\n');
}

// Waiver order from Standings 2.0's "Waiver" column (1 = first). [teamId, …]
function waiverOrder_(ss) {
  var sh = ss.getSheetByName('Standings 2.0'); if (!sh) return [];
  var v = sh.getRange(1, 1, 10, Math.min(40, sh.getMaxColumns())).getDisplayValues();
  return orderRows_(v);
}
function orderRows_(v) {
  var col = -1; v[0].forEach(function (h, i) { if (col < 0 && String(h).toLowerCase().indexOf('waiver') >= 0) col = i; });
  if (col < 0) return [];
  var ids = teamIds_(), list = [];
  v.slice(1).forEach(function (r) { var id = ids[String(r[0]).trim().toLowerCase()], n = Number(r[col]); if (id && n > 0) list.push({ id: id, n: n }); });
  return list.sort(function (a, b) { return a.n - b.n; }).map(function (x) { return x.id; });
}

function writeWaiverOrder_(ss, order) {
  var sh = ss.getSheetByName('Standings 2.0');
  var v = sh.getRange(1, 1, 10, Math.min(40, sh.getMaxColumns())).getDisplayValues();
  var col = -1; v[0].forEach(function (h, i) { if (col < 0 && String(h).toLowerCase().indexOf('waiver') >= 0) col = i; });
  var ids = teamIds_();
  if (col >= 0) v.slice(1).forEach(function (r, i) { var id = ids[String(r[0]).trim().toLowerCase()]; if (id) sh.getRange(i + 2, col + 1).setValue(order.indexOf(id) + 1); });
  // The "Waiver Order" lists under the rosters (N18 header, N19:N26), when present.
  ROSTER_TABS.forEach(function (tab) {
    var r = ss.getSheetByName(tab); if (!r) return;
    var head = r.getRange(1, 14, 30, 1).getDisplayValues().map(function (x) { return String(x[0]).trim().toLowerCase(); }).indexOf('waiver order');
    if (head < 0) return;
    r.getRange(head + 2, 14, order.length, 1).setValues(order.map(function (t) { return [OWNER_NAMES[t]]; }));
  });
}

// Players dropped more than 24 hours ago leave the Waivers list (Rosters 2.0 U) once free agency is open.
function clearExpiredWaivers_(ctx) {
  var expired = {};
  ctx.rows.forEach(function (c) { if ((c.status === 'Won' || c.status === 'Done') && c.until && c.until <= ctx.now) expired[key_(c.drop)] = 1; });
  var fresh = {};
  ctx.rows.forEach(function (c) { if ((c.status === 'Won' || c.status === 'Done') && c.until && c.until > ctx.now) fresh[key_(c.drop)] = 1; });
  var list = ctx.waivers.filter(function (n) { return !(expired[key_(n)] && !fresh[key_(n)] && !(typeof newAmRecord_ === 'function' && newAmRecord_(ctx,n))); });
  if (list.length !== ctx.waivers.length) { writeList_(ctx.ss, 21, list); ctx.waivers = list; CacheService.getScriptCache().remove('raw:n'); }
}

// ── Checks and writes ─────────────────────────────────────────────────────

// add must be on no roster (and, for free agent adds, not on waivers); drop must be on the team's roster;
// the roster keeps 5 Pro spots and 1 AM spot, so an AM is only replaced by an AM (commissioner, 2026-12-24). Returns the sheet spellings or { error }.
function moveCheck_(ctx, team, add, drop, freeAgent) {
  if (!add || !drop) return { error: add && !drop ? 'No drop was picked for this claim.' : 'Pick a player to add and one to drop.' };
  var roster = ctx.rosters[team];
  if (!roster || !roster.length) return { error: "Can't read your roster right now. Try again shortly." };
  var d = roster.filter(function (p) { return key_(p.name) === key_(drop); })[0];
  if (!d) return { error: drop + ' is not on your roster.' };
  var owner = rosteredBy_(ctx, add);
  if (owner) return { error: add + ' is on ' + OWNER_NAMES[owner] + "'s roster." };
  var p = ctx.pool.filter(function (x) { return key_(x.name) === key_(add); })[0];
  if (!p) return { error: add + " isn't on the available players list." };
  if (typeof newAmAvailable_ === 'function') {
    var special = newAmAvailable_(ctx,add);
    if (special && (freeAgent || (special.phase !== 'claim' && special.phase !== 'due')))
      return {error:add+' is on an individual new-AM waiver window.'};
  }
  if (freeAgent && (onWaivers_(ctx, add) || /waiver/i.test(p.status))) return { error: add + ' is on waivers, so they can only be claimed in the next claims window.' };
  var am = ctx.am || amPlayers_();
  if (!am) return { error: "Can't read the Pro/AM column in List2.0 right now, so moves are paused. Try again shortly." };
  var after = roster.map(function (x) { return x.name; }).filter(function (n) { return key_(n) !== key_(drop); }).concat([p.name]);
  if (after.filter(function (n) { return am[key_(n)]; }).length > 1) return { error: 'That would give you two AM players. Each roster has one AM spot.' };
  if (am[key_(d.name)] && !am[key_(p.name)]) return { error: d.name + ' is your AM player. That spot can only be filled by another AM.' };
  return { add: p.name, drop: d.name };
}

// Swap drop → add everywhere the roster is typed, then log it. Returns {} or { error } (nothing written on error).
function applyMove_(ctx, team, add, drop, type) {
  var owner = OWNER_NAMES[team], cells = [];
  for (var i = 0; i < ROSTER_TABS.length; i++) {
    var hit = (readRosters_(ctx.ss, ROSTER_TABS[i])[team] || []).filter(function (p) { return key_(p.name) === key_(drop); })[0];
    if (!hit) return { error: drop + " isn't in " + owner + "'s block in " + ROSTER_TABS[i] + ', so the roster changed. Ask the commissioner.' };
    cells.push({ tab: ROSTER_TABS[i], row: hit.row, col: hit.col });
  }
  cells.forEach(function (c) { ctx.ss.getSheetByName(c.tab).getRange(c.row, c.col).setValue(add); });
  // Waivers list: the dropped player goes on, the added one comes off. F/A list keeps the dropped player listed.
  ctx.waivers = ctx.waivers.filter(function (n) { return key_(n) !== key_(add); }).concat([drop]);
  writeList_(ctx.ss, 21, ctx.waivers);
  var fa = readList_(ctx.ss, 18);
  if (!fa.some(function (n) { return key_(n) === key_(drop); })) writeList_(ctx.ss, 18, fa.concat([drop]));
  // Owner's Private Lineup: the new player takes the dropped player's place in the roster, default and picks.
  try {
    var sh = SpreadsheetApp.openById(LINEUP_FILES[team]).getSheetByName('Lineup'), v = sh.getRange('B7:D12').getDisplayValues();
    v.forEach(function (r, ri) { r.forEach(function (x, ci) { if (x && key_(x) === key_(drop)) sh.getRange(7 + ri, 2 + ci).setValue(add); }); });
    snapDrop_('lu:' + team);   // the Lineup and Trades tabs re-read this owner's file
  } catch (e) { console.error(e); notify_('⚠️ Moves: could not update ' + owner + "'s Private Lineup (" + drop + ' → ' + add + '). Fix it by hand.', false); }
  // Saved lineup (Lineup Submissions): same swap in the owner's row.
  var subs = ctx.ss.getSheetByName(SUBMISSIONS_TAB);
  if (subs && subs.getLastRow() > 1) {
    var sv = subs.getRange(2, 1, subs.getLastRow() - 1, 5).getDisplayValues();
    sv.forEach(function (r, ri) {
      if (String(r[0]).trim().toLowerCase() !== owner.toLowerCase()) return;
      r.slice(1).forEach(function (x, ci) { if (x && key_(x) === key_(drop)) subs.getRange(2 + ri, 2 + ci).setValue(add); });
    });
  }
  var tx = ctx.ss.getSheetByName('Transactions');
  if (tx) tx.appendRow([Utilities.formatDate(ctx.now, 'America/New_York', 'yyyy-MM-dd h:mm a'), owner, type, add, drop, type === 'Waiver' ? 'Waiver claim (site)' : 'Free agent add (site)']);
  // Keep this run's in-memory rosters current for the next claim.
  ctx.rosters[team] = ctx.rosters[team].map(function (p) { return key_(p.name) === key_(drop) ? { name: add, row: p.row, col: p.col } : p; });
  return {};
}

function simulateApply_(ctx, team, add, drop) {
  ctx.rosters[team] = ctx.rosters[team].map(function (p) { return key_(p.name) === key_(drop) ? { name: add, row: p.row, col: p.col } : p; });
}

// ── Data ──────────────────────────────────────────────────────────────────

// Batch read-only opens. Writes and the scheduler still use the full fresh context.
function movesOpen_(now) {
  var phase = movesPhase_(now, true), open = phase.kind === 'claims' || phase.kind === 'fa';
  var ranges = ["'Rosters 2.0'!A1:U200", "'"+CLAIMS_TAB+"'!A2:K", "'Standings 2.0'!A1:AN10"];
  if (open) ranges.push("'List2.0'!B2:C1000", "'List2.0'!J2:J1000", "'List2.0'!U2:V1000");
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var values = Sheets.Spreadsheets.Values.batchGet(id, {
    ranges:ranges, valueRenderOption:'UNFORMATTED_VALUE', dateTimeRenderOption:'FORMATTED_STRING'
  }).valueRanges.map(function(r){return r.values || [];});
  var grid = values[0];
  function list(c) { return grid.slice(1).map(function(r){return String(r[c] || '').trim();}).filter(Boolean); }
  var waivers = list(20), rosters = rosterRows_(grid.slice(0,30));
  Object.keys(OWNER_NAMES).forEach(function(t){
    if (!rosters[t] || rosters[t].length !== 6) throw Error('Incomplete roster');
  });
  var stats = (values[3] || []).map(function(r,i){r[8]=(values[4][i] || [])[0];return r;});
  return {now:now, phase:phase, rows:claimRows_(values[1].map(function(r){return r.concat(Array(11).fill(''));})),
    rosters:rosters, order:orderRows_(values[2]), waivers:waivers,
    pool:open ? poolRows_(stats,values[5],list(17),waivers) : []};
}

function movesCtx_(now, cached) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var tab = ss.getSheetByName(CLAIMS_TAB);
  if (!tab) { tab = ss.insertSheet(CLAIMS_TAB); tab.getRange(1, 1, 1, CLAIMS_HEAD.length).setValues([CLAIMS_HEAD]).setFontWeight('bold'); tab.setFrozenRows(1); tab.hideSheet(); }   // hidden: view-only owners can't open it
  var last = tab.getLastRow(), vals = last > 1 ? tab.getRange(2, 1, last - 1, CLAIMS_HEAD.length).getDisplayValues() : [];
  var rows = claimRows_(vals);
  var poolCache = null;
  var ctx = { now: now, ss: ss, tab: tab, rows: rows, phase: movesPhase_(now, cached), rosters: readRosters_(ss, 'Rosters 2.0'),
           waivers: readList_(ss, 21) };
  Object.defineProperty(ctx, 'pool', { get: function () {
    if (poolCache) return poolCache;
    poolCache = activePlayerPool_(ss, ctx.waivers);
    return poolCache;
  } });
  return ctx;
}

// The archived availability sheet references the retired roster. Rebuild its
// candidate list directly. movesView_ and moveCheck_ enforce current ownership.
function activePlayerPool_(ss, waivers) {
  var sh = ss.getSheetByName('List2.0');
  if (!sh) throw Error('List2.0 missing');
  var count = Math.min(999, Math.max(1, sh.getLastRow()-1));
  var stats = sh.getRange(2,2,count,9).getValues();
  return poolRows_(stats,sh.getRange(2,21,count,2).getDisplayValues(),readList_(ss,18),waivers);
}
function poolRows_(stats,roleRows,agents,waivers) {
  var roles = Object.create(null), info = Object.create(null), seen = Object.create(null);
  var pool = [];
  roleRows.forEach(function(r) {
    if (r[0]) roles[key_(r[0])] = r[1];
  });
  function add(name) {
    name = String(name || '').trim();
    var k = key_(name);
    if (!k || seen[k]) return;
    seen[k] = true;
    var r = info[k] || [];
    pool.push({name:name, pro:r[8] || '', role:roles[k] || 'Unverified',
      avg:typeof r[1] === 'number' ? r[1].toFixed(2) : '',
      status:waivers.some(function(w){return key_(w)===k;}) ? 'Waivers' : 'Free agent'});
  }
  stats.forEach(function(r) {
    if (r[0] && typeof r[1] === 'number') { info[key_(r[0])] = r; add(r[0]); }
  });
  agents.concat(waivers).forEach(add);
  return pool.sort(function(a,b) {
    return (b.avg === '' ? -Infinity : Number(b.avg)) - (a.avg === '' ? -Infinity : Number(a.avg)) || a.name.localeCompare(b.name);
  });
}

// {teamId: [{name, row, col}]} from a roster tab: owner name as a header in B/F/J/N, 6 players under it.
function readRosters_(ss, tabName) {
  var sh = ss.getSheetByName(tabName); if (!sh) return {};
  return rosterRows_(sh.getRange(1, 1, 30, 16).getDisplayValues());
}
function rosterRows_(v) {
  var ids = teamIds_(), out = {};
  for (var r = 0; r < v.length; r++) ROSTER_COLS.forEach(function (c) {
    var id = ids[String(v[r][c - 1] || '').trim().toLowerCase()];
    if (!id || out[id] || String(v[r][c] || '').trim().toLowerCase().indexOf('avg') < 0) return;   // header row has "Avg 2.0" beside the name
    out[id] = [];
    for (var k = 1; k <= 6 && r + k < v.length; k++) { var n = String(v[r + k][c - 1] || '').trim(); if (n) out[id].push({ name: n, row: r + k + 1, col: c }); }
  });
  return out;
}

function rosteredBy_(ctx, name) {
  var k = key_(name), hit = null;
  Object.keys(ctx.rosters).forEach(function (t) { if (!hit && ctx.rosters[t].some(function (p) { return key_(p.name) === k; })) hit = t; });
  return hit;
}
function onWaivers_(ctx, name) { var k = key_(name); return ctx.waivers.some(function (n) { return key_(n) === k; }); }

// Rosters 2.0 col R (18, F/A) or U (21, Waivers), rows 2–200.
function readList_(ss, col) {
  var sh = ss.getSheetByName('Rosters 2.0'); if (!sh) return [];
  return sh.getRange(2, col, 199, 1).getDisplayValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
}
function writeList_(ss, col, list) {
  var sh = ss.getSheetByName('Rosters 2.0'), rows = [];
  for (var i = 0; i < 199; i++) rows.push([list[i] || '']);
  sh.getRange(2, col, 199, 1).setValues(rows);
}

function pendingFor_(ctx, team) {
  return ctx.rows.filter(function (c) { return c.team === team && c.status === 'Pending' && (ctx.phase.kind === 'claims' && c.period === ctx.phase.periodId ||
    (typeof newAmRecord_ === 'function' && (function(){var r=newAmRecord_(ctx,c.add);return r && r.id===c.period && newAmState_(r,ctx.now,ctx.phase).phase==='claim';})())); })
    .sort(function (a, b) { return a.rank - b.rank; });
}

function setClaim_(ctx, c, ch) {
  if (ch.rank != null) c.rank = ch.rank;
  if (ch.status) c.status = ch.status;
  if (ch.note) c.note = ch.note;
  if (ch.processed) c.processed = new Date(ch.processed);
  if (ch.until) c.until = new Date(ch.until);
  // One write for rank..until (E:K) instead of up to five.
  ctx.tab.getRange(c.row, 5, 1, 7).setValues([[c.rank || '', c.add, c.drop, c.status, c.note || '', c.processed ? iso_(c.processed) : '', c.until ? iso_(c.until) : '']]);
}

function nextId_(ctx, prefix) {
  var n = ctx.rows.reduce(function (m, c) { return c.id.charAt(0) === prefix ? Math.max(m, Number(c.id.replace(/\D/g, '')) || 0) : m; }, 0) + 1;
  var id = prefix + '-' + ('00' + n).slice(-3);
  return id;
}

// Adds a row to the claims tab and to the in-memory copy, so the response doesn't need to read the tab again.
function logClaim_(ctx, team, c) {
  var proc = c.processed ? iso_(c.processed) : '', until = c.until ? iso_(c.until) : '';
  ctx.tab.appendRow([c.id, iso_(ctx.now), OWNER_NAMES[team], c.period || ctx.phase.periodId, c.rank || '', c.add, c.drop, c.status, c.note || '', proc, until]);
  ctx.rows.push({ row: ctx.tab.getLastRow(), id: c.id, entered: ctx.now, team: team, period: c.period || ctx.phase.periodId, rank: c.rank || 0,
    add: c.add, drop: c.drop, status: c.status, note: c.note || '', processed: c.processed || null, until: c.until || null });
}

function teamIds_() { var ids = {}; Object.keys(OWNER_NAMES).forEach(function (k) { ids[OWNER_NAMES[k].toLowerCase()] = k; }); return ids; }
function merge_(a, b) { var o = {}; Object.keys(a).forEach(function (k) { o[k] = a[k]; }); Object.keys(b).forEach(function (k) { o[k] = b[k]; }); return o; }

function phaseError_(p, want) {
  if (p.kind === want) return null;
  if (p.reason) return p.reason;
  if (p.kind === 'claims') return 'Free agency opens after the claims run at ' + fmtEt_(p.claimsTo) + '. Until then, enter a waiver claim.';
  if (p.kind === 'fa') return 'The claims window is closed. Free agents can be added right away instead.';
  return 'Moves are closed right now.';
}

// Drop → added player swaps for one owner (claims Won and free agent adds), for LineupLock.gs. {dropKey: addName}
function movesSwaps_(ss, owner) {
  var tab = ss.getSheetByName(CLAIMS_TAB), out = {};
  if (!tab || tab.getLastRow() < 2) return out;
  tab.getRange(2, 1, tab.getLastRow() - 1, CLAIMS_HEAD.length).getDisplayValues().forEach(function (r) {
    var st = String(r[7]).trim();
    if (String(r[2]).trim().toLowerCase() === String(owner).toLowerCase() && (st === 'Won' || st === 'Done')) out[key_(r[6])] = String(r[5]).trim();
  });
  return out;
}

// ── What the owner sees after their PIN ───────────────────────────────────

function movesView_(ctx, team) {
  var p = ctx.phase, ts = function (d) { return d ? iso_(d) : null; };
  var order = ctx.order || waiverOrder_(ctx.ss);
  var mine = ctx.rows.filter(function (c) { return c.team === team && (c.period === p.periodId || /^N-/.test(c.period)) && c.id.charAt(0) === 'W' && c.status !== 'Cancelled'; })
    .sort(function (a, b) { return (a.status === 'Pending' ? 0 : 1) - (b.status === 'Pending' ? 0 : 1) || a.rank - b.rank; })
    .map(function (c) { return { id: c.id, rank: c.rank, add: c.add, drop: c.drop, status: c.status, note: c.note || null, editable: c.status === 'Pending' && pendingFor_(ctx,team).some(function(x){return x.id===c.id;}) }; });
  return {
    phase: { kind: p.kind, reason: p.reason || null, periodId: p.periodId || null, name: p.name || null,
             claimsFrom: ts(p.claimsFrom), claimsTo: ts(p.claimsTo), lockAt: ts(p.lockAt) },
    roster: (ctx.rosters[team] || []).map(function (x) { return x.name; }),
    claims: mine,
    newAm: typeof newAmPublic_ === 'function' ? newAmPublic_(ctx) : [],
    waiverSpot: order.indexOf(team) + 1 || null,
    waiverOrder: order.map(function (t) { return OWNER_NAMES[t]; }),
    available: (p.kind === 'claims' || p.kind === 'fa' ? ctx.pool : []).filter(function (x) { return !rosteredBy_(ctx, x.name); }).map(function (x) {
      var special = typeof newAmAvailable_ === 'function' && newAmAvailable_(ctx,x.name);
      return { name: x.name, pro: x.pro, role: x.role, avg: x.avg, onWaivers: !!special || p.kind !== 'fa' || onWaivers_(ctx, x.name) || /waiver/i.test(x.status),
        individualClaim: !!(special && special.phase==='claim'), individualLocked: !!(special && special.phase!=='claim'), deadline: special && special.deadline ? special.deadline.toISOString() : null };
    })
  };
}

function claimRows_(vals) {
  var ids = teamIds_();
  return vals.map(function (r, i) {
    return { row: i + 2, id: String(r[0]).trim(), entered: when_(r[1]), team: ids[String(r[2]).trim().toLowerCase()] || '',
      period: String(r[3]).trim(), rank: Number(r[4]) || 0, add: String(r[5]).trim(), drop: String(r[6]).trim(),
      status: String(r[7]).trim(), note: String(r[8] || '').trim(), processed: when_(r[9]), until: when_(r[10]) };
  }).filter(function (c) { return c.id; });
}
