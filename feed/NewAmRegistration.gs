/**
 * Atomic, prepared-layout registration only. Never overwrite old player names,
 * scoring formulas, or historical team blocks. A missing structural row blocks
 * this transaction, with a diagnostic. No user-facing intake action.
 */
function newAmLayoutProof_(ctx,e) {
  var ss=ctx.ss, sh=ss.getSheetByName(e.period), avg=ss.getSheetByName('average2.0'),
      list=ss.getSheetByName('List2.0'), mc=ss.getSheetByName('Matchup Center');
  if(!sh || !avg || !list || !mc) return 'Required structural tabs missing';
  var k=newAmKey_(e.player), team=String(e.team).trim().toLowerCase();
  var blocks=statsLayout_(sh).teams.filter(function(b){return !!b.names[k];});
  if(blocks.length!==1 || !['HP','SnD','HJ'].every(function(mode){
    var s=blocks[0].sections[mode];return s && s.players.length===4 && s.players.filter(function(p){return p.key===k;}).length===1;
  })) return 'Missing or inconsistent event scoring rows';
  var header=blocks[0].sections.HP;
  var names=header.players.map(function(p){return p.key;}).sort();
  if(!['SnD','HJ'].every(function(mode){return blocks[0].sections[mode].players.map(function(p){return p.key;}).sort().join('|')===names.join('|');}))
    return 'Event roster mismatch across scoring modes';
  var mapping=mc.getRange(2,10,Math.min(199,mc.getMaxRows()-1),2).getDisplayValues();
  if(!names.every(function(n){return mapping.filter(function(r){return newAmKey_(r[0])===n && String(r[1]).trim().toLowerCase()===team;}).length===1;}))
    return 'Missing or inconsistent Matchup Center team mapping';
  var logoRow=statsLogoRows_(ss)[team];\n  if(!logoRow) return 'Missing Season Setup logo mapping';\n  var logoCell=ss.getSheetByName('Season Setup').getRange(logoRow,2);\n  if(!logoCell.getFormula() || /^#(?:REF!|ERROR!|N\\/A|VALUE!|NAME\\?)/.test(String(logoCell.getDisplayValue())))\n    return 'Season Setup logo formula unavailable or external-image access blocked';
  var ar=avg.getRange(1,2,Math.min(220,avg.getMaxRows()),2).getDisplayValues(), matches=[];
  ar.forEach(function(r,i){if(newAmKey_(r[0])===k) matches.push(i+1);});
  if(matches.length!==1) return 'Missing or duplicate average2.0 player';
  var avgForm=avg.getRange(matches[0],3).getFormula();
  if(!avgForm) return 'Missing average2.0 formula';
  var lr=list.getRange(2,11,164,14), lv=lr.getDisplayValues(), lf=lr.getFormulas();
  var cls=lv.filter(function(r){return newAmKey_(r[10])===k;});
  if(cls.length!==1 || !/^AM$/i.test(String(cls[0][13]).trim())) return 'Missing or ambiguous List2.0 AM classification';
  if(lv.filter(function(r,i){return newAmKey_(r[1])===k && !!lf[i][1] && !!lf[i][2];}).length!==1)
    return 'Missing List2.0 formula-backed player';
  return null;
}
function newAmAtomicPlan_(p,rosterId,claimId,r,u,id) {
  function row(values){return {values:values.map(function(v){return {userEnteredValue:{stringValue:String(v)}};})};}
  function put(col,index){return {updateCells:{start:{sheetId:rosterId,rowIndex:index-1,columnIndex:col-1},rows:[row([p.add])],fields:'userEnteredValue'}};}
  var requests=[];
  if(r) requests.push(put(18,r));
  if(u) requests.push(put(21,u));
  requests.push({appendCells:{sheetId:claimId,rows:[row([id,p.entered.toISOString(),'',p.period,'',p.add,'',p.status,p.note,'',p.until?p.until.toISOString():''])],fields:'userEnteredValue'}});
  return requests;
}
function newAmSlot_(sh,col,name) {
  var range=sh.getRange(2,col,199,1), vals=range.getDisplayValues(), forms=range.getFormulas(), hits=[], free=0;
  vals.forEach(function(r,i){
    if(newAmKey_(r[0])===newAmKey_(name)) hits.push(i+2);
    if(!free && !r[0] && !forms[i][0]) free=i+2;
  });
  if(hits.length>1 || (!hits.length && !free)) throw Error('Duplicate player or no capacity in roster pool');
  if(hits.length) return 0;
  var cell=sh.getRange(free,col);
  if(!cell.canEdit() || cell.isPartOfMerge() || cell.getFormula()) throw Error('Roster pool slot not writable');
  return free;
}
function newAmRegisterPrepared_(ctx,e,dryRun) {
  if(Object.keys(OWNER_NAMES).some(function(t){return !ctx.rosters[t] || ctx.rosters[t].length!==6;}))
    return {ok:false,error:'Incomplete owner rosters'};
  var owners=[];Object.keys(ctx.rosters).forEach(function(t){ctx.rosters[t].forEach(function(p){owners.push(p.name);});});
  if(ctx.rows.some(function(r){return r.status==='Pending' && newAmKey_(r.add)===newAmKey_(e.player);}))
    return {ok:false,error:'Existing pending claim requires review'};
  var proof=newAmLayoutProof_(ctx,e);
  if(proof) return {ok:false,error:proof};
  var verified=Object.assign({},e,{layoutVerified:true}), p=newAmRegistrationPlan_(verified,newAmRecords_(ctx.rows),owners,ctx.now,ctx.phase);
  if(!p.ok) return p;
  // This discovery adapter has only played-map evidence, not pre-match roster
  // evidence. Never open an independent 48h window on a late fetch.
  if(e.source==='Breaking Point played map') {
    if(ctx.phase.kind!=='locked') return {ok:false,error:'Played-map discovery outside event lock; review before registration'};
    p.status='AM deferred';p.until=null;p.note='Discovered during event; next regular waiver window';
  }
  var sh=ctx.ss.getSheetByName('Rosters 2.0'), r=newAmSlot_(sh,18,p.add),u=newAmSlot_(sh,21,p.add);
  var id='N-'+Utilities.getUuid();
  var requests=newAmAtomicPlan_(p,sh.getSheetId(),ctx.tab.getSheetId(),r,u,id);
  if(dryRun) return {ok:true,player:p.add,status:p.status,deadline:p.until,requests:requests.length};
  if(typeof Sheets==='undefined') throw Error('Advanced Sheets service unavailable');
  Sheets.Spreadsheets.batchUpdate({requests:requests},ctx.ss.getId());
  // The transaction is idempotent via the durable ledger, even if the API
  // response is lost. Rebuild on next tick; no second write or blind retry.
  snapDrop_('moves:v2:snap');
  CacheService.getScriptCache().removeAll(['raw:n','fgbf:am']);
  return {ok:true,player:p.add,status:p.status};
}
// Explicitly opt-in only after copied-workbook verification. Fetch outside the
// user/script locks. No new trigger, no production score or formula edits.
function newAmDiscoveryTick_() {
  var props=PropertiesService.getScriptProperties();
  if(props.getProperty('NEW_AM_DISCOVERY_ENABLED')!=='true') return;
  var now=new Date(),periods=seasonPeriods_(), today=Utilities.formatDate(now,PERIOD_TZ,'yyyy-MM-dd');
  var target=periods.filter(function(p){return p.start<=today && today<=p.end && AM_VERIFIED_PRO_IDS[p.ev];})[0];
  if(!target) return;
  var key='newAm:lastDiscovery:'+target.id;
  if(+now-Number(props.getProperty(key)||0)<15*60000) return;
  props.setProperty(key,String(+now));
  var report=newAmReadSource_(periods,target,now);
  if(!report.candidates.length) return;
  var user=LockService.getUserLock(), script=LockService.getScriptLock();
  if(!user.tryLock(0)) return;
  try {
    if(!script.tryLock(0)) return;
    try {
      var ctx=movesCtx_(new Date(),true);
      for(var i=0;i<report.candidates.length;i++) {
        var e=report.candidates[i];
        if(newAmRecords_(ctx.rows).some(function(r){return newAmKey_(r.add)===newAmKey_(e.player);})) continue;
        var result=newAmRegisterPrepared_(ctx,e,false);
        console.log('New AM discovery '+JSON.stringify(result));
        if(result.ok) ctx=movesCtx_(new Date(),true);
      }
      newAmPublish_(ctx);
    } finally {script.releaseLock();}
  } finally {user.releaseLock();}
}
