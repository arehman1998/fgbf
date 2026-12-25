/**
 * Optional OneSignal Web Push. Only verified, opted-in devices; no new triggers.
 * PUSH_MODE (off/default, test, live), ONESIGNAL_APP_ID, ONESIGNAL_REST_API_KEY.
 * Never send PINs, owner names, player names, claims or offers to the provider.
 */
var PUSH_SITE = 'https://arehman1998.github.io/fgbf/';
var PUSH_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var PUSH_EVENTS = {
  lock: ['Roster lock in about one hour','Set your four starters before the first match.','#lineup',30*60],
  tradeOffer: ['New trade offer','Open Trades to review your offer.','#trades',12*3600],
  tradeReview: ['Trade under review','Open Trades to see the review and voting window.','#trades',12*3600],
  tradeVeto: ['Trade vetoed','The league review has concluded. Open Trades for details.','#trades',12*3600],
  tradeProcessed: ['Trade processed','The trade review has concluded. Check updated rosters.','#trades',12*3600],
  tradeCancelled: ['Trade cancelled','Open Trades for the result.','#trades',12*3600],
  newAmStart: ['New AM waiver registered','Open Moves for the claim deadline and availability.','#moves',48*3600],
  newAmClear: ['New AM waiver processed','Open Moves for current availability and your results.','#moves',12*3600],
  waiver: ['Waiver results are ready','Open Moves to check your claims.','#moves',12*3600],
  fa: ['Free agency is open','Add available players before the next roster lock.','#moves',6*3600],
  roster: ['Pro roster news','A player on your roster has a status change. Check Lineup.','#lineup',12*3600],
  sub: ['Automatic lineup substitution','Open your matchup to see the substitution.','#matchup',12*3600],
  final: ['Weekly results are final','Open Event to view the published fantasy results.','#event',12*3600],
  // Chat (Chat.gs) sends these itself, at once; they never wait in the queue. No message text or names.
  chatLeague: ['New league message','Open Chat to read it.','#chat',3600],
  chatDirect: ['New private message','Open Chat to read it.','#chat',12*3600],
  gameDay: ['Your starters are about to play','Open your matchup to follow along.','#matchup',3*3600],
  test: ['FGBF notification test','Your device can receive FGBF notifications.','#alerts',600]
};

function pushSettings_(props) {
  var mode = String(props.getProperty('PUSH_MODE') || 'off').toLowerCase();
  var appId = String(props.getProperty('ONESIGNAL_APP_ID') || '').trim();
  var apiKey = String(props.getProperty('ONESIGNAL_REST_API_KEY') || '').trim();
  return {mode: /^(test|live)$/.test(mode) && PUSH_UUID.test(appId) && apiKey ? mode : 'off', appId:appId, apiKey:apiKey};
}
// Public config returns only a public app ID. No secret, subscription, or owner data.
function pushConfig_() {
  var s = pushSettings_(PropertiesService.getScriptProperties());
  return {ok:true, available:s.mode !== 'off', appId:s.mode === 'off' ? '' : s.appId, testOnly:s.mode === 'test'};
}
// Called ONLY after the existing PIN check in handleLineup. No spreadsheet reads/writes.
function pushDevice_(req, team) {
  var props = PropertiesService.getScriptProperties(), s = pushSettings_(props);
  if (!Object.prototype.hasOwnProperty.call(OWNER_NAMES,team)) return {ok:false,error:'Unknown team.'};
  var id = String(req.subscriptionId || '').toLowerCase();
  if (!PUSH_UUID.test(id)) return {ok:false,error:'Invalid notification subscription.'};
  var key = 'push:device:' + id;
  if (req.action !== 'push_unregister' && (req.action !== 'push_register' || s.mode === 'off')) return {ok:false,error:'Push notifications are not configured yet.'};
  if (req.action === 'push_register' && s.mode === 'test' && team !== 'ar') return {ok:false,error:'Notifications are in commissioner testing.'};
  // No aliases/tag claims from the browser. Store only the subscription ID + verified owner.
  // A shared device can be reassigned only by explicitly opting in under the new PIN.
  var guard = LockService.getUserLock();
  if (!ownerLock_(guard,req.action)) return {ok:false,error:'League busy. Try again shortly.'};
  try {
    if (req.action === 'push_unregister') {
      if (props.getProperty(key) === team) props.deleteProperty(key);
      return {ok:true, registered:false};
    }
    var mine = props.getKeys().filter(function(k){return k.indexOf('push:device:')===0 && props.getProperty(k)===team;});
    if (mine.length >= 12 && props.getProperty(key) !== team) return {ok:false,error:'Device limit reached. Ask the commissioner to remove old devices.'};
    props.setProperty(key, team);
    return {ok:true, registered:true};
  } finally { guard.releaseLock(); }
}

function pushRecipients_(props, owners) {
  // null is an explicit broadcast to the eight verified owners, never a OneSignal segment.
  var valid = owners === null ? Object.keys(OWNER_NAMES) : owners;
  if (!Array.isArray(valid) || !valid.length) return [];
  return props.getKeys().filter(function(k){
    return k.indexOf('push:device:')===0 && PUSH_UUID.test(k.slice(12)) &&
      Object.prototype.hasOwnProperty.call(OWNER_NAMES,props.getProperty(k)) && valid.indexOf(props.getProperty(k))>=0;
  }).map(function(k){return k.slice(12);});
}
function pushOwners_(names) {
  return (names || []).map(function(name){
    var n = String(name).toLowerCase();
    return Object.keys(OWNER_NAMES).filter(function(id){return id===n || String(OWNER_NAMES[id]).toLowerCase()===n;})[0];
  }).filter(Boolean).filter(function(v,i,a){return a.indexOf(v)===i;});
}
// Queue after authoritative league state commits. No HTTP on trade/lineup/scoring paths.
// Never let a notification failure fail an existing operation. No historical replay if off/test.
function pushQueue_(kind, eventId, owners) {
  try {
    var props = PropertiesService.getScriptProperties(), s = pushSettings_(props);
    if (s.mode !== 'live' || !Object.prototype.hasOwnProperty.call(PUSH_EVENTS,kind) || kind==='test') return false;
    if (owners !== null && (!Array.isArray(owners) || !owners.length || owners.some(function(o){return !Object.prototype.hasOwnProperty.call(OWNER_NAMES,o);}))) return false;
    if (typeof backendMode_ === 'function' && backendMode_() === 'live' && BACKEND_PUSH.indexOf(kind) >= 0) return false;   // sent from there
    var key = 'push:event:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,kind+':'+eventId)).replace(/=+$/,'');
    if (props.getProperty(key)) return true;
    props.setProperty(key,JSON.stringify({kind:kind,owners:owners,created:Date.now(),uuid:Utilities.getUuid(),status:'pending'}));
    return true;
  } catch (e) { console.error('Push enqueue failed; league state unchanged.'); return false; }
}
function pushSend_(settings, event, ids) {
  var info = PUSH_EVENTS[event.kind], ttl = Math.max(1,Math.floor((event.created + info[3]*1000-Date.now())/1000));
  if (!ids.length) return 'no recipients';
  var payload = {app_id:settings.appId,target_channel:'push',include_subscription_ids:ids,
    headings:{en:'FGBF · '+info[0]},contents:{en:info[1]},url:PUSH_SITE+info[2],ttl:ttl,idempotency_key:event.uuid};
  var res = UrlFetchApp.fetch('https://api.onesignal.com/notifications?c=push',{
    method:'post',contentType:'application/json',headers:{Authorization:'Key '+settings.apiKey},
    muteHttpExceptions:true,payload:JSON.stringify(payload)
  });
  var status = res.getResponseCode();
  if (status===429 || status>=500) {
    var headers=res.getHeaders(), wait=Number(headers['Retry-After']||headers['retry-after'])||300;
    return {retry:true,delay:Math.max(300,wait)*1000};
  }
  if (status<200 || status>=300) {console.error('Push API HTTP '+status+'; inspect configuration.'); return {retry:true,delay:3600*1000};}
  var data = JSON.parse(res.getContentText());
  if (!data.id) { console.log('Push API accepted no notification (no subscribed targets).'); return 'no recipients'; }
  console.log('Push '+event.kind+' accepted by provider'+(data.errors?' (some targets skipped)':'')+'; device delivery not confirmed.');
  return 'accepted';
}
// Existing discordTick only, after its existing work and after all locks release.
// Freeze recipient IDs on first attempt (the provider idempotency key retries exactly that request).
// Re-check owner registrations on later attempts; if ownership changed, drop the retry rather than misroute.
function pushFlush_() {
  var props=PropertiesService.getScriptProperties(), s=pushSettings_(props), now=Date.now();
  if (s.mode!=='live') return;
  var keys=props.getKeys().filter(function(k){return k.indexOf('push:event:')===0;}), pending=[];
  keys.forEach(function(k){
    try {
      var e=JSON.parse(props.getProperty(k)), info=PUSH_EVENTS[e.kind];
      if (!info || now-e.created>7*86400000) {props.deleteProperty(k); return;}
      if(e.status!=='pending') return;
      if(now-e.created>=info[3]*1000) {e.status='expired';props.setProperty(k,JSON.stringify(e));return;}
      if(!e.after || e.after<=now) pending.push({key:k,event:e});
    } catch(err){ console.error('Invalid push queue entry; ignored.'); }
  });
  pending.sort(function(a,b){return a.event.created-b.event.created;}).slice(0,2).forEach(function(x){
    var e=x.event;
    try {
      var ids=pushRecipients_(props,e.owners);
      // An ambiguous prior send must not be retried to a new audience.
      if(e.ids && e.ids.some(function(id){return ids.indexOf(id)<0;})){e.status='audience changed';}
      else {
        if(!e.ids){e.ids=ids;props.setProperty(x.key,JSON.stringify(e));}
        var result=pushSend_(s,e,e.ids);
        if (typeof result==='string') e.status=result;
        else e.after=Date.now()+result.delay;
      }
    } catch(err) { e.after=Date.now()+300000; console.error('Push delivery unconfirmed; will retry with same idempotency key.'); }
    props.setProperty(x.key,JSON.stringify(e));
  });
}
// Editor-only: verify settings and aggregate enrollment counts. No send, no writes.
function previewFgbfPush() {
  var p=PropertiesService.getScriptProperties(), s=pushSettings_(p);
  Logger.log('Push mode: '+s.mode+'; registered devices: '+pushRecipients_(p,null).length+'; AR devices: '+pushRecipients_(p,['ar']).length+'. No notification sent.');
}
// Editor-only test, restricted to AR devices and test mode. No league broadcast.
function sendFgbfPushTest() {
  var p=PropertiesService.getScriptProperties(), s=pushSettings_(p);
  if(s.mode!=='test') throw Error('Set PUSH_MODE to test first.');
  var ids=pushRecipients_(p,['ar']);
  if(!ids.length) throw Error('Enable notifications on an AR device first.');
  var result=pushSend_(s,{kind:'test',created:Date.now(),uuid:Utilities.getUuid()},ids);
  if(result!=='accepted') throw Error('Test not accepted; check subscription and OneSignal settings.');
  Logger.log('Test accepted by OneSignal. Confirm the actual phone/desktop receives it.');
}
