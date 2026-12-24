/**
 * Atomic, prepared-layout registration only. Never overwrite old player names,
 * scoring formulas, or historical team blocks. A missing structural row blocks
 * this transaction, with a diagnostic. No user-facing intake action.
 */
function newAmLayoutSnapshot_(ctx,period) {
  var ss=ctx.ss,cache=ctx._newAmLayoutCache||(ctx._newAmLayoutCache={});
  if(cache[period])return cache[period];
  var sh=ss.getSheetByName(period),avg=ss.getSheetByName('average2.0'),list=ss.getSheetByName('List2.0'),mc=ss.getSheetByName('Matchup Center'),logo=ss.getSheetByName('Season Setup');
  if(!sh||!avg||!list||!mc||!logo)return null;
  var logoRows=statsLogoRows_(ss),lastLogo=Math.max(1,...Object.keys(logoRows).map(function(k){return logoRows[k];})),
    logos=logo.getRange(1,2,lastLogo,1),ar=avg.getRange(1,2,Math.min(500,avg.getMaxRows()),2),lr=list.getRange(2,11,164,14);
  // Per-context snapshot: no shared/persistent cache. Rebuild after a
  // structural transaction; subsequent pool/ledger writes do not edit these ranges.
  return cache[period]={blocks:statsLayout_(sh).teams,mapping:mc.getRange(2,10,Math.min(199,mc.getMaxRows()-1),2).getDisplayValues(),
    logoRows:logoRows,scoreLogos:sh.getRange(1,13,Math.min(420,sh.getMaxRows()),1).getFormulas(),
    logoFormulas:logos.getFormulas(),logoValues:logos.getDisplayValues(),avgValues:ar.getDisplayValues(),avgFormulas:ar.getFormulas(),
    listValues:lr.getDisplayValues(),listFormulas:lr.getFormulas()};
}
function newAmLayoutProof_(ctx,e) {
  var snap=newAmLayoutSnapshot_(ctx,e.period);
  if(!snap)return 'Required structural tabs missing';
  var k=newAmKey_(e.player),team=String(e.team).trim().toLowerCase();
  var blocks=snap.blocks.filter(function(b){return !!b.names[k];});
  if(blocks.length!==1 || !['HP','SnD','HJ'].every(function(mode){
    var s=blocks[0].sections[mode];return s && s.players.length===4 && s.players.filter(function(p){return p.key===k;}).length===1;
  })) return 'Missing or inconsistent event scoring rows';
  var header=blocks[0].sections.HP;
  var names=header.players.map(function(p){return p.key;}).sort();
  if(!['SnD','HJ'].every(function(mode){return blocks[0].sections[mode].players.map(function(p){return p.key;}).sort().join('|')===names.join('|');}))
    return 'Event roster mismatch across scoring modes';
  if(!names.every(function(n){return snap.mapping.filter(function(r){return newAmKey_(r[0])===n && String(r[1]).trim().toLowerCase()===team;}).length===1;}))
    return 'Missing or inconsistent Matchup Center team mapping';
  var logoRow=snap.logoRows[team];
  if(!logoRow) return 'Missing Season Setup logo mapping';
  var expectedLogo="='Season Setup'!$B$"+logoRow;
  if(!['HP','SnD','HJ'].every(function(mode){return (snap.scoreLogos[blocks[0].sections[mode].header-2]||[])[0]===expectedLogo;}))
    return 'Event own-team logo mapping does not match verified roster';
  if(!(snap.logoFormulas[logoRow-1]||[])[0] || /^#(?:REF!|ERROR!|N\/A|VALUE!|NAME\?)/.test(String((snap.logoValues[logoRow-1]||[])[0])))
    return 'Season Setup logo formula unavailable or external-image access blocked';
  var matches=[];
  snap.avgValues.forEach(function(r,i){if(newAmKey_(r[0])===k)matches.push(i);});
  if(matches.length!==1) return 'Missing or duplicate average2.0 player';
  if(!snap.avgFormulas[matches[0]][1])return 'Missing average2.0 formula';
  var lv=snap.listValues,lf=snap.listFormulas,cls=lv.filter(function(r){return newAmKey_(r[10])===k;});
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
// Read each bounded pool column once under the existing transaction locks.
// A reserved slot cannot be reused by another candidate in the same batch.
function newAmPoolAllocator_(sh,col) {
  var range=sh.getRange(2,col,199,1),vals=range.getDisplayValues(),forms=range.getFormulas(),reserved={};
  if(!range.canEdit()||range.isPartOfMerge())throw Error('Roster pool column not writable');
  return function(name){
    var k=newAmKey_(name),hits=[],free=0;
    vals.forEach(function(r,i){
      if(newAmKey_(r[0])===k)hits.push(i+2);
      if(!free&&!r[0]&&!forms[i][0]&&!reserved[i+2])free=i+2;
    });
    if(hits.length>1||(!hits.length&&!free))throw Error('Duplicate player or no capacity in roster pool');
    if(hits.length)return 0;
    reserved[free]=true;return free;
  };
}
// Use native Sheets readback, not a possibly cached SpreadsheetApp range,
 // before calling a ledger registration complete. Open/deferred registrations
 // must occur exactly once in both pool columns and the durable ledger.
function newAmVerifyNativeBatch_(ctx,players) {
  if(!players.length)return;
  var id=ctx.ss.getId(),pool=Sheets.Spreadsheets.Values.get(id,"'Rosters 2.0'!R2:U200").values||[],
      ledger=Sheets.Spreadsheets.Values.get(id,"'Waiver Claims'!A2:K"+ctx.tab.getMaxRows()).values||[];
  players.forEach(function(player){
    var k=newAmKey_(player);
    if([0,3].some(function(col){return pool.filter(function(r){return newAmKey_(r[col])===k;}).length!==1;})||
       ledger.filter(function(r){return /^N-/.test(String(r[0]))&&newAmKey_(r[5])===k&&/^AM (open|deferred)$/.test(String(r[7]));}).length!==1)
      throw Error(player+': Native registration readback mismatch; reconciliation required');
  });
}
function newAmRegisterBatch_(ctx,candidates,dryRun) {
  if(Object.keys(OWNER_NAMES).some(function(t){return !ctx.rosters[t]||ctx.rosters[t].length!==6;}))
    throw Error('Incomplete owner rosters');
  var owners=[];Object.keys(ctx.rosters).forEach(function(t){ctx.rosters[t].forEach(function(p){owners.push(p.name);});});
  var existing=newAmRecords_(ctx.rows),seen={},requests=[],results=[],verify=[],sh=ctx.ss.getSheetByName('Rosters 2.0'),allocateR,allocateU;
  candidates.forEach(function(e){
    var k=newAmKey_(e.player);
    if(!k||seen[k])throw Error('Duplicate or missing candidate identity');
    seen[k]=true;
    var previous=existing.filter(function(r){return newAmKey_(r.add)===k;});
    if(previous.length>1)throw Error(e.player+': Duplicate registration ledger entries');
    if(previous.length){
      if(previous[0].status!=='AM cleared')verify.push(e.player);
      results.push({player:e.player,status:'already registered'});return;
    }
    if(ctx.rows.some(function(r){return r.status==='Pending'&&newAmKey_(r.add)===k;}))
      throw Error(e.player+': Existing pending claim requires review');
    var proof=newAmLayoutProof_(ctx,e);
    if(proof)throw Error(e.player+': '+proof);
    var p=newAmRegistrationPlan_(Object.assign({},e,{layoutVerified:true}),existing,owners,ctx.now,ctx.phase);
    if(!p.ok)throw Error(e.player+': '+p.error);
    if(e.source==='Breaking Point played map'){
      if(ctx.phase.kind!=='locked')throw Error('Played-map discovery outside event lock; review before registration');
      p.status='AM deferred';p.until=null;p.note='Discovered during event; next regular waiver window';
    }
    if(!allocateR){allocateR=newAmPoolAllocator_(sh,18);allocateU=newAmPoolAllocator_(sh,21);}
    var r=allocateR(p.add),u=allocateU(p.add),id='N-'+Utilities.getUuid();
    requests=requests.concat(newAmAtomicPlan_(p,sh.getSheetId(),ctx.tab.getSheetId(),r,u,id));
    verify.push(p.add);
    results.push({ok:true,player:p.add,status:p.status});
  });
  if(!dryRun&&requests.length){
    if(typeof Sheets==='undefined')throw Error('Advanced Sheets service unavailable');
    // All pool and ledger writes commit together; on ambiguous transport the
    // next locked run reconstructs its plan from the durable ledger.
    Sheets.Spreadsheets.batchUpdate({requests:requests},ctx.ss.getId());
    snapDrop_('moves:v2:snap');
    CacheService.getScriptCache().removeAll(['raw:n','fgbf:am']);
  }
  if(!dryRun)newAmVerifyNativeBatch_(ctx,verify);
  return {results:results,requests:requests.length};
}
// Reuses the existing Discord scheduler. Source I/O takes place before locks;
// all structure and ledger writes share Moves' lock order. No new trigger.
function newAmScheduledTarget_(periods,routes,today) {
  return periods.filter(function(p){
    return routes[p.id]&&String(routes[p.id].eventId)===String(p.ev)&&
      !newAmPeriodDone_(p)&&p.end>=today&&
      (Date.parse(p.start)-Date.parse(today))<=21*86400000;
  }).sort(function(a,b){return a.start.localeCompare(b.start);})[0]||null;
}
function newAmDiscoveryTick_() {
  return newAmDiscoveryPoll_({
    props:PropertiesService.getScriptProperties(),now:new Date(),
    periods:seasonPeriods_,today:function(now){return Utilities.formatDate(now,PERIOD_TZ,'yyyy-MM-dd');},
    automatic:newAmAutomaticQualification_,manual:previewNewAmQualification,
    userLock:function(){return LockService.getUserLock();},scriptLock:function(){return LockService.getScriptLock();},
    sheet:function(id){return SpreadsheetApp.openById(id);},context:function(){return movesCtx_(new Date(),true);},
    proof:newAmLayoutProof_,install:newAmInstallStructure_,register:newAmRegisterBatch_,publish:newAmPublish_
  });
}
// Explicit dependency boundary permits a native, isolated timed fixture to
// exercise exactly the scheduler orchestration without touching league data.
function newAmDiscoveryPoll_(io) {
  var props=io.props;
  if(props.getProperty('NEW_AM_DISCOVERY_ENABLED')!=='true')return;
  var now=io.now,periods=io.periods(),today=io.today(now);
  var routes=newAmRoutes_(props),target=newAmScheduledTarget_(periods,routes,today);
  if(!target)return;
  var route=newAmRoute_(target,routes),key='newAm:lastDiscovery:'+target.id;
  // Qualifiers finish a few days before a Minor, so poll on every 5-minute
  // tick inside that window (fast registration) and every 15 minutes before it.
  var fast=Date.parse(target.start)-Date.parse(today)<=4*86400000;
  if(+now-Number(props.getProperty(key)||0)<(fast?5:15)*60000-30000)return;
  props.setProperty(key,String(+now));
  var report,manual=JSON.parse(props.getProperty('NEW_AM_REVIEWED_QUALIFICATION')||'null');
  try{report=io.automatic(periods,target,route);}
  catch(sourceError){
    if(!manual||manual.period!==target.id||String(manual.eventId)!==String(target.ev))throw sourceError;
    report=io.manual();
  }
  // A team Breaking Point lists without a full roster is skipped by the automatic pass; a commissioner-reviewed list that
  // covers more teams takes over.
  if(manual&&manual.period===target.id&&String(manual.eventId)===String(target.ev)&&Array.isArray(manual.teams)&&manual.teams.length>(report.teams||[]).length)
    report=io.manual();
  // Incremental: one to four confirmed teams, each with four verified identities.
  if(!report.teams||!report.teams.length||report.teams.length>4||!report.roster||report.roster.length!==report.teams.length*4||report.period!==target.id)
    throw Error('No verified team roster');
  var user=io.userLock(),script=io.scriptLock();
  function retrySoon(){if(props.getProperty(key)===String(+now))props.deleteProperty(key);}
  if(!user.tryLock(0)){retrySoon();return;}
  try{
    if(!script.tryLock(0)){retrySoon();return;}
    try{
      var ss=io.sheet(props.getProperty('SHEET_ID')),guard='newAm:structureUnconfirmed:'+ss.getId()+':'+target.id;
      if(props.getProperty(guard))throw Error('Previous structural transaction requires reconciliation');
      var ctx=io.context(),layout=null;
      if(ctx.ss.getId()!==ss.getId()||ctx.phase.kind==='unknown')throw Error('Workbook or waiver phase unverified');
      if(report.roster.some(function(e){return !!io.proof(ctx,e);})){
        if(props.getProperty('NEW_AM_STRUCTURE_ENABLED')!=='true')throw Error('Automatic structural installation disabled');
        layout=io.install(ss,true,report,route,guard);
        if(layout.status!=='STAGING_LAYOUT_INSTALLED'&&layout.status!=='STAGING_LAYOUT_DEFERRED')throw Error('Structural readback failed: '+JSON.stringify(layout.failures));
        if(layout.status==='STAGING_LAYOUT_INSTALLED')ctx=io.context();
      }
      // A team is exposed only when all four of its players (returning ones
      // included) pass the layout proof. Other teams wait for a later poll.
      var ready=report.teams.filter(function(t){
        var players=report.roster.filter(function(e){return e.team===t.team;});
        return players.length===4&&players.every(function(e){return !io.proof(ctx,e);});
      }).map(function(t){return t.team;});
      var waiting=report.teams.map(function(t){return t.team;}).filter(function(n){return ready.indexOf(n)<0;});
      if(!ready.length)return {status:'INTAKE_WAITING_FOR_LAYOUT',period:target.id,waiting:waiting,deferred:layout&&layout.deferred||[]};
      var candidates=report.candidates.filter(function(e){return ready.indexOf(e.team)>=0;});
      if(candidates.some(function(e){return !newAmRecords_(ctx.rows).some(function(r){return newAmKey_(r.add)===newAmKey_(e.player);});})&&ctx.phase.kind!=='locked'&&ctx.phase.kind!=='form'&&(!ctx.phase.firstKnown||!ctx.phase.lockAt))
        throw Error('First match time unverified; waiver not registered');
      var result=io.register(ctx,candidates,false);
      if(result.requests)ctx=io.context();
      io.publish(ctx);
      return {status:ready.length===4?'INTAKE_COMPLETE':'INTAKE_PARTIAL',period:target.id,teams:ready,waiting:waiting,registrations:result.results,requests:result.requests};
    }finally{script.releaseLock();}
  }finally{user.releaseLock();}
}
