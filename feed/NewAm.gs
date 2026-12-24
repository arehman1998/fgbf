/**
 * Individual new-AM waiver policy (#146). Registration evidence and structural
 * installation are separate from the waiver engine. Never infer qualification
 * or absence of prior appearances from a truncated schedule or blank totals.
 *
 * Durable registration records use the existing private Waiver Claims ledger:
 * N-... | registration time | blank owner | qualification period | blank rank |
 * canonical player | blank drop | AM open / AM deferred / AM cleared |
 * reason | processed time | deadline.
 * The ledger is never exposed publicly; only sanitized availability is returned.
 */
var AM_NEW_HOURS = 48, AM_CAP_HOURS = 6;
function newAmKey_(name) {
  var k=typeof statsKey_ === 'function' ? statsKey_(name) : key_(name);
  return k==='prodah'?'prodahh':k; // BP Kickoff tag vs the FGBF sheet spelling
}
// Season Setup marks a finished period "Complete" (Audit.gs finalize);
// accept "Final" too. Found natively Dec 18: a 'final'-only check left the
// completed Kickoff out of the prior history and blocked returning transfers.
function newAmPeriodDone_(p) { return /^(final|complete)$/i.test(String(p && p.status || '').trim()); }
function newAmRecords_(rows) {
  return (rows || []).filter(function(r){return /^N-/.test(r.id) && /^AM (open|deferred|cleared)$/.test(r.status);});
}
function newAmRecord_(ctx, name) {
  return newAmRecords_(ctx.rows).filter(function(r){return newAmKey_(r.add) === newAmKey_(name) && r.status !== 'AM cleared';})[0];
}
// A known start is required to shorten a 48h window. The fallback date used
// by the lock engine is NOT a verified first-match time.
function newAmDeadline_(registered, now, phase, deferred) {
  var start = +registered, current = +now;
  if (!Number.isFinite(start) || !Number.isFinite(current) || start <= 0 || start > current)
    throw Error('Invalid registration time');
  if (deferred || phase.kind === 'locked' || phase.kind === 'form')
    return {deferred:true, deadline:null, reason:'Next regular waiver window'};
  if (phase.kind === 'unknown') return {deferred:false, deadline:null, reason:'Phase unverified'};
  var lock = phase.lockAt && +new Date(phase.lockAt);
  if (!lock || !phase.firstKnown) return {deferred:false, deadline:null, reason:'First match time unverified'};
  var natural = start + AM_NEW_HOURS*3600000, cap = lock - AM_CAP_HOURS*3600000;
  if (natural >= lock && cap <= current)
    return {deferred:true, deadline:null, reason:'Too late for six-hour pre-lock clearance'};
  return {deferred:false, deadline:new Date(natural >= lock ? cap : natural), reason:natural >= lock ? 'Six hours before first match' : '48-hour waiver'};
}
// An already-published deadline which reaches the cap on time is due; a
// newly calculated cap that has already passed must never cause instant release.
function newAmState_(record, now, phase) {
  var open = phase.kind === 'claims' || phase.kind === 'fa' || phase.kind === 'running' && !phase.form;
  if (record.status === 'AM cleared') return {phase:'cleared'};
  if (record.status === 'AM deferred' || !open) {
    var next = phase.claimsFrom && +new Date(phase.claimsFrom) > +(record.processed || record.entered);
    if (open && next && phase.claimsTo) {
      var due = +now >= +new Date(phase.claimsTo);
      return {phase:due ? 'due' : 'claim', deadline:new Date(phase.claimsTo), regular:true};
    }
    return {phase:'locked', defer:record.status !== 'AM deferred' && phase.kind === 'locked', reason:'Next regular waiver window'};
  }
  var d = newAmDeadline_(record.entered, now, phase, false);
  var lock = phase.lockAt && +new Date(phase.lockAt);
  var cap = lock && lock-AM_CAP_HOURS*3600000;
  if (d.deferred && phase.firstKnown && record.until && +record.until === cap && +now >= cap && +now < lock)
    d = {deadline:new Date(cap), deferred:false};
  if (d.deferred) return {phase:'locked', defer:true, reason:d.reason};
  if (!d.deadline) return {phase:'locked', reason:d.reason};
  return {phase:+now >= +d.deadline ? 'due' : phase.kind === 'running' ? 'locked' : 'claim', deadline:d.deadline, reason:d.reason};
}
function newAmAvailable_(ctx, name) {
  var r = newAmRecord_(ctx,name);
  if (!r) return null;
  return newAmState_(r,ctx.now,ctx.phase);
}
function newAmPublic_(ctx) {
  return newAmRecords_(ctx.rows).filter(function(r){return r.status !== 'AM cleared';}).map(function(r){
    var s = newAmState_(r,ctx.now,ctx.phase);
    return {name:r.add, phase:s.phase, deadline:s.deadline ? s.deadline.toISOString() : null, reason:s.reason || null};
  });
}
// No user-supplied registration action. All writes to the ledger must happen
// under the same transaction lock as Moves and only after a verified installation.
function newAmRegistrationPlan_(evidence, existing, owners, now, phase) {
  if (!evidence || !evidence.player || !evidence.team || !evidence.period ||
      evidence.qualificationVerified !== true || evidence.activeRosterVerified !== true ||
      evidence.classification !== 'AM' || evidence.seasonHistoryComplete !== true ||
      evidence.priorAppearances !== 0 || evidence.layoutVerified !== true)
    return {ok:false,error:'Incomplete qualification, roster, history or structural evidence'};
  var name = String(evidence.player).trim(), k = newAmKey_(name);
  if (!k || (existing || []).some(function(r){return newAmKey_(r.add) === k;}) ||
      (owners || []).some(function(n){return newAmKey_(n) === k;}))
    return {ok:false,error:'Already registered or owned'};
  var d = newAmDeadline_(now,now,phase,false);
  return {ok:true, add:name, period:evidence.period, entered:new Date(now),
    status:d.deferred ? 'AM deferred' : 'AM open', until:d.deadline, note:d.reason};
}

// Called from the existing Moves transaction scheduler. No new triggers.
function newAmDue_(ctx, persist) {
  var due=[];
  newAmRecords_(ctx.rows).forEach(function(r){
    if(r.status==='AM cleared') return;
    var s=newAmState_(r,ctx.now,ctx.phase);
    if(s.defer && persist) {
      setClaim_(ctx,r,{status:'AM deferred',note:s.reason,processed:iso_(ctx.now)});
      return;
    }
    if(s.deadline && +s.deadline !== +r.until && persist)
      setClaim_(ctx,r,{until:iso_(s.deadline)});
    if(s.phase==='due') due.push(r.id);
  });
  return due;
}
function clearNewAm_(ctx, ids) {
  var done=newAmRecords_(ctx.rows).filter(function(r){return ids.indexOf(r.id)>=0;});
  if(!done.length) return;
  var cleared={};
  done.forEach(function(r){cleared[newAmKey_(r.add)]=true;});
  var fresh={};
  ctx.rows.forEach(function(c){
    if((c.status==='Won'||c.status==='Done') && c.until && c.until>ctx.now) fresh[newAmKey_(c.drop)]=true;
  });
  var list=ctx.waivers.filter(function(n){return !cleared[newAmKey_(n)] || fresh[newAmKey_(n)];});
  if(list.length!==ctx.waivers.length) {writeList_(ctx.ss,21,list);ctx.waivers=list;}
  done.forEach(function(r){setClaim_(ctx,r,{status:'AM cleared',processed:iso_(ctx.now),note:'Individual waiver processed'});});
  SpreadsheetApp.flush();
  snapDrop_('moves:v2:snap');
  CacheService.getScriptCache().remove('raw:n');
}
// Use the same durable guard for standalone and regular-window AM claims.
function newAmClaimGuard_(ctx) {
  return 'newAm:claimUnconfirmed:'+ctx.ss.getId();
}
function newAmAssertClaimClear_(ctx) {
  if(PropertiesService.getScriptProperties().getProperty(newAmClaimGuard_(ctx)))
    throw Error('Prior individual AM claim award requires reconciliation');
}
// Only resume the idempotent clearance phase after the complete legacy award
// call returned successfully. An ambiguous award still requires human review.
function newAmRecoverClearance_(ctx) {
  var props=PropertiesService.getScriptProperties(),key=newAmClaimGuard_(ctx),raw=props.getProperty(key);
  if(!raw)return false;
  var saved=JSON.parse(raw);
  if(saved.stage!=='awardsComplete'||!Array.isArray(saved.amIds)||!saved.amIds.length||
    saved.amIds.some(function(id){return !newAmRecords_(ctx.rows).some(function(r){return r.id===id;});}))
    throw Error('Prior individual AM claim award requires reconciliation');
  var remaining=saved.amIds.filter(function(id){return newAmRecords_(ctx.rows).some(function(r){return r.id===id&&r.status!=='AM cleared';});});
  if(remaining.length)clearNewAm_(ctx,remaining);
  props.deleteProperty(key);
  return true;
}
function newAmRunGuardedClaims_(ctx, ids, due) {
  if(!due.length)return runClaims_(ctx,false,ids);
  var props=PropertiesService.getScriptProperties(),guard=newAmClaimGuard_(ctx);
  newAmAssertClaimClear_(ctx);
  // Guard includes the regular period when the two types settle together.
  props.setProperty(guard,JSON.stringify({ids:ids,amIds:due,startedAt:ctx.now.toISOString()}));
  var r=runClaims_(ctx,false,ids);
  if(r.ok){
    props.setProperty(guard,JSON.stringify({ids:ids,amIds:due,stage:'awardsComplete',startedAt:ctx.now.toISOString()}));
    clearNewAm_(ctx,due);
  }
  // A thrown/timeout write leaves the guard; a documented preflight failure
  // made no writes. Never infer cross-workbook/private-lineup completion.
  props.deleteProperty(guard);
  return r;
}
function settleNewAm_(ctx) {
  if(!newAmRecords_(ctx.rows).length) return;
  newAmRecoverClearance_(ctx);
  var due=newAmDue_(ctx,true);
  if(!due.length || ['claims','fa'].indexOf(ctx.phase.kind)<0) return;
  if(Object.keys(OWNER_NAMES).some(function(t){return !ctx.rosters[t] || ctx.rosters[t].length!==6;})) return;
  return newAmRunGuardedClaims_(ctx,due,due);
}
// Public notifications contain only registration or clearance status and
// actual awarded players (never pending or losing claims).
function newAmNotice_(record, rows, kind) {
  if(kind==='start') return 'New AM: **'+record.add+'** — '+(record.until && record.status!=='AM deferred' ? 'claims clear '+fmtEt_(record.until) : 'locked pending a verified waiver window')+'.';
  var won=rows.filter(function(c){return c.period===record.id && c.status==='Won';})[0];
  return 'New AM waivers processed: **'+record.add+'**'+(won ? ' awarded to '+OWNER_NAMES[won.team] : ' — no claim awarded')+'.';
}
// Channel acknowledgments are independent. Discord has no idempotency key:
 // mark ambiguous delivery for manual reconciliation instead of broadcasting twice.
function newAmNotify_(ctx) {
  var records=newAmRecords_(ctx.rows);
  if(!records.length) return;
  var props=PropertiesService.getScriptProperties();
  records.forEach(function(r){
    ['start','clear'].forEach(function(kind){
      if(kind==='start' && r.status==='AM cleared' || kind==='clear' && r.status!=='AM cleared') return;
      var k='newAm:notice:'+r.id+':'+kind;
      if(!props.getProperty(k+':push') && typeof pushQueue_==='function' && pushQueue_(kind==='start'?'newAmStart':'newAmClear',r.id,null))
        props.setProperty(k+':push','queued');
      if(props.getProperty(k)==='sent' || props.getProperty(k)==='uncertain') return;
      if(!props.getProperty('DISCORD_WEBHOOK')) return;
      props.setProperty(k,'uncertain');
      try {
        post_(newAmNotice_(r,ctx.rows,kind),true);
        props.setProperty(k,'sent');
      } catch(e) {
        if (/^Discord said 429:/.test(String(e.message))) props.deleteProperty(k);
        console.error('New AM Discord delivery unconfirmed: '+r.id);
      }
    });
  });
}
// No private ledger rows, owner details or claims in the public payload.
function newAmPublish_(ctx) {
  var props=PropertiesService.getScriptProperties(), k='newAm:public', val=JSON.stringify(newAmPublic_(ctx));
  if ((props.getProperty(k)||'[]') !== val) {
    if (val.length>8500) throw Error('New AM public snapshot exceeds property capacity');
    props.setProperty(k,val);
    CacheService.getScriptCache().remove('raw:n');
  }
}
function readNewAmPublic_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('newAm:public')||'[]'); }
  catch(e) { return []; }
}
