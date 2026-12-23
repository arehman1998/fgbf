/**
 * Issue #146 read-only historical and workbook preflight. Never called by
 * production triggers. Actual BP match IDs and expected historical rosters
 * come from event 1245 match pages, not synthetic player IDs.
 */
var AM_KICKOFF_MATCHES = [
  {id:'358237',team:'Huntsmen', players:{Mince:'656',Purj:'98',Swooty:'250',Tkay:'705'}},
  {id:'358239',team:'Gentle Pink',players:{KB:'174',Manny:'188',Prodahh:'173',Ruper:'176'}},
  {id:'358250',team:'OMiT Brooklyn',players:{Gio:'110',IconZ:'206',Lunarz:'163',Nate:'394'}},
  {id:'358243',team:'Gentle Green',players:{Craze:'167',DiamondCon:'67',Flames:'112',Gwinn:'101'}}
];
function newAmKickoffAudit_(matches,fetchState) {
  var seen={},names={},out=[];
  AM_KICKOFF_MATCHES.forEach(function(fixture){
    var hits=matches.filter(function(m){return String(m.id)===fixture.id && String(m.event_id)==='1245';});
    if(hits.length!==1) throw Error('Missing or duplicated Kickoff match '+fixture.id);
    var m=hits[0],teamIds=[1,2].filter(function(i){return String((m['team'+i]||{}).name).trim().toLowerCase()===fixture.team.toLowerCase();});
    if(teamIds.length!==1) throw Error('Kickoff team disagrees with source '+fixture.id);
    var teamId=String(m['team_'+teamIds[0]+'_id']),maps=newAmMatchRosters_(m,fetchState(m),true);
    if(!maps || !maps.length) throw Error('Incomplete Kickoff match '+fixture.id);
    var expected=Object.keys(fixture.players), roster={};
    maps.forEach(function(map){
      var list=map[teamId];
      if(!list || list.length!==4) throw Error('Incomplete Kickoff AM roster');
      list.forEach(function(p){
        var k=newAmKey_(p.name), name=expected.filter(function(s){return newAmKey_(s)===k;})[0];
        if(!name || (fixture.players[name] && fixture.players[name]!==p.id) || (roster[k] && roster[k].id!==p.id))
          throw Error('Kickoff player identity mismatch '+p.name);
        roster[k]={id:p.id,name:name,sourceTag:p.name};
      });
    });
    if(Object.keys(roster).length!==4) throw Error('Unexpected Kickoff roster change');
    expected.forEach(function(name){
      var k=newAmKey_(name),p=roster[k];
      if(!p || seen[p.id] || names[k]) throw Error('Duplicate or missing Kickoff identity '+name);
      seen[p.id]=true;names[k]=true;
      out.push({player:p.name,playerId:p.id,sourceTag:p.sourceTag,team:fixture.team,teamId:teamId,matchId:fixture.id,
        identitySource:'https://breakingpoint.gg/players/'+p.id,matchSource:'https://breakingpoint.gg/match/'+fixture.id});
    });
  });
  return {status:'HISTORICAL_BOX_SCORE_VERIFIED',identities:out,history:{complete:false,ids:seen,tags:names},source:'Breaking Point event 1245; four completed series only'};
}
// Five bounded reads on normal single-page response. This is an audit of the
// named historical AMs, not proof of every prior fantasy appearance.
function previewNewAmKickoffIdentities() {
  var matches=newAmStrictMatches_(['1245'],'completed',newAmBpPage_);
  var report=newAmKickoffAudit_(matches,function(m){return sndMatchState_(m.id);});
  console.log(JSON.stringify(report));return report;
}
// A copied project can only prepare registration against an explicitly named
// isolated workbook. Never call movesCtx_ here: it may create a private tab.
function newAmStagingWorkbook_() {
  var p=PropertiesService.getScriptProperties(), id=p.getProperty('SHEET_ID');
  if(!id || id!==p.getProperty('NEW_AM_STAGING_SHEET_ID') || id==='16wbxrZbeQEJnjivgmYhmzOSRuZexzwawpEf-R5X0Wps')
    throw Error('Configure a separate copied staging workbook; production ID is forbidden');
  return SpreadsheetApp.openById(id);
}
function previewNewAmStagingLayout() {
  var ss=newAmStagingWorkbook_(), report=previewNewAmQualification();
  if(!report.candidates) return report;
  var ctx={ss:ss}, results=report.candidates.map(function(e){
    var failure=newAmLayoutProof_(ctx,e);
    return {player:e.player,team:e.team,period:e.period,prepared:!failure,blocker:failure};
  });
  // Do not create rows or ledger entries on a preview. Report every player,
  // even when an earlier player fails, so the operator sees all structural gaps.
  return {status:results.every(function(r){return r.prepared;})?'PREPARED_LAYOUT':'STRUCTURAL_LAYOUT_REQUIRED',
    period:report.period,players:results};
}

// Explicit isolated notification trial. Separate staging-only credentials; no
// league webhook, owner device registry, production queue or trigger is used.
// Provider acceptance is not a device-delivery acknowledgment.
function newAmStagingDeliveryPlan_(props,now,uuid,provider) {
  provider=provider||'both';
  if(['both','push','discord'].indexOf(provider)<0)throw Error('Invalid test provider');
  if(props.getProperty('NEW_AM_STAGE_NOTIFY_ENABLED')!=='true')throw Error('Isolated notification testing is disabled');
  var webhook=String(props.getProperty('NEW_AM_STAGE_DISCORD_WEBHOOK')||''),
      app=String(props.getProperty('NEW_AM_STAGE_ONESIGNAL_APP_ID')||''),
      secret=String(props.getProperty('NEW_AM_STAGE_ONESIGNAL_REST_API_KEY')||''),
      device=String(props.getProperty('NEW_AM_STAGE_SUBSCRIPTION_ID')||''),
      site=String(props.getProperty('NEW_AM_STAGE_SITE_URL')||'');
  var discordOk=/^https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(webhook)&&webhook!==props.getProperty('DISCORD_WEBHOOK');
  var pushOk=PUSH_UUID.test(app)&&app!==props.getProperty('ONESIGNAL_APP_ID')&&!!secret&&secret!==props.getProperty('ONESIGNAL_REST_API_KEY')&&PUSH_UUID.test(device)&&
    /^https:\/\/[^\s#]+$/.test(site)&&site.indexOf(PUSH_SITE)!==0&&site.replace(/\/$/,'')!==PUSH_SITE.replace(/\/$/,'');
  if((provider!=='push'&&!discordOk)||(provider!=='discord'&&!pushOk))
    throw Error('Separate test webhook, OneSignal app, test device and staging site required');
  var record={add:'STAGING TEST PLAYER',until:new Date(+now+48*3600000),status:'AM open'};
  var payloads=['start','clear'].map(function(kind){
    var info=PUSH_EVENTS[kind==='start'?'newAmStart':'newAmClear'];
    return {kind:kind,discord:{content:'[STAGING TEST — no real waiver] '+newAmNotice_(record,[],kind),allowed_mentions:{parse:[]},username:'FGBF Staging'},
      push:{app_id:app,target_channel:'push',include_subscription_ids:[device],headings:{en:'FGBF STAGING · '+info[0]},contents:{en:info[1]},url:site.replace(/\/$/,'')+'/#moves',ttl:600,idempotency_key:uuid()}};
  });
  return {webhook:webhook,secret:secret,payloads:payloads};
}
function sendNewAmStagingNotificationTest(){return newAmSendStagingProvider_('both');}
function sendNewAmStagingPushOnlyTest(){return newAmSendStagingProvider_('push');}
function sendNewAmStagingDiscordOnlyTest(){return newAmSendStagingProvider_('discord');}
function newAmSendStagingProvider_(provider) {
  newAmStagingWorkbook_();
  var props=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // One deliberate run consumes the enable flag before any external call.
    // Never retry an ambiguous Discord result automatically.
    var plan=newAmStagingDeliveryPlan_(props,new Date(),function(){return Utilities.getUuid();},provider);
    props.deleteProperty('NEW_AM_STAGE_NOTIFY_ENABLED');
    var results=[];
    plan.payloads.forEach(function(p){
      var r={kind:p.kind};
      if(provider!=='push')try{
        var d=UrlFetchApp.fetch(plan.webhook,{method:'post',contentType:'application/json',muteHttpExceptions:true,payload:JSON.stringify(p.discord)});
        r.discordHttp=d.getResponseCode();
      }catch(e){r.discordHttp='unconfirmed';}
      if(provider!=='discord')try{
        var o=UrlFetchApp.fetch('https://api.onesignal.com/notifications?c=push',{method:'post',contentType:'application/json',muteHttpExceptions:true,headers:{Authorization:'Key '+plan.secret},payload:JSON.stringify(p.push)});
        r.pushHttp=o.getResponseCode();
        r.pushAccepted=r.pushHttp>=200&&r.pushHttp<300&&!!JSON.parse(o.getContentText()).id;
      }catch(e){r.pushHttp='unconfirmed';r.pushAccepted=false;}
      results.push(r);
    });
    var report={status:'TEST_PROVIDER_RESULTS',provider:provider,results:results,deviceDeliveryVerified:false};
    console.log(JSON.stringify(report));return report;
  }finally{lock.releaseLock();}
}

// Read-only native staging probe: report actual provider schema and scheduler
// route selection without enabling discovery, creating ledger entries, or
// calling Discord/OneSignal. It never logs raw HTML or script properties.
function previewNewAmAutomaticStaging() {
  var ss=newAmStagingWorkbook_(),props=PropertiesService.getScriptProperties();
  var now=new Date(),today=Utilities.formatDate(now,PERIOD_TZ,'yyyy-MM-dd');
  var periods=seasonPeriods_(),routes=newAmRoutes_(props),target=newAmScheduledTarget_(periods,routes,today);
  var report={status:'STAGING_SOURCE_DIAGNOSTIC',target:target?{period:target.id,eventId:target.ev,start:target.start,end:target.end}:null,checks:{}};
  function check(name,fn){
    try{report.checks[name]={ok:true,result:fn()};}
    catch(e){report.checks[name]={ok:false,reason:String(e.message)};}
  }
  var standings='https://www.callofdutyleague.com/en-us/standings';
  check('officialStandings',function(){
    var html=newAmFetchPublicHtml_(standings);
    var diag={bytes:html.length,nextData:/id=["']__NEXT_DATA__["']/.test(html),title:newAmPlain_((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'').slice(0,160)};
    try{diag.pros=newAmOfficialPros_(html);}
    catch(e){diag.parserError=String(e.message);}
    return diag;
  });
  check('historicalActiveRoster',function(){
    var t={id:'744',name:'Huntsmen'},html=newAmFetchPublicHtml_('https://breakingpoint.gg/teams/744');
    try{var r=newAmBpActiveRoster_(html,t);return {bytes:html.length,players:r.players,logoVerified:!!r.logoUrl};}
    catch(e){return {bytes:html.length,heading:/<h1\b/i.test(html),lastMatches:/Last 5 Matches/i.test(html),parserError:String(e.message)};}
  });
  // Also exercise the next configured period at the beginning of its watch
  // window, without changing wall clock, properties, or running a trigger.
  var next=periods.filter(function(p){return routes[p.id]&&String(routes[p.id].eventId)===String(p.ev)&&!newAmPeriodDone_(p)&&p.end>=today;}).sort(function(a,b){return a.start.localeCompare(b.start);})[0];
  if(!target&&next){
    var watchDate=new Date(Date.parse(next.start)-21*86400000).toISOString().slice(0,10);
    target=newAmScheduledTarget_(periods,routes,watchDate);
    report.simulatedWatch={date:watchDate,selected:target?target.id:null};
  }
  if(target){
    check('targetBracket',function(){
      var r=newAmRoute_(target,routes),matches=newAmTargetSchedule_(periods,target),html=newAmFetchPublicHtml_(r.cdlUrl);
      return {matches:matches.length,officialHtmlBytes:html.length,headingPresent:newAmPlain_(html).toUpperCase().indexOf(r.heading.toUpperCase())>=0,route:r.eventId};
    });
    check('automaticQualification',function(){
      var r=newAmAutomaticQualification_(periods,target,newAmRoute_(target,routes));
      return {status:r.status,period:r.period,rosterCount:(r.roster||[]).length,candidateCount:(r.candidates||[]).length};
    });
  }
  console.log(JSON.stringify(report));return report;
}

// Native synthetic fixture regression: dedicated copied workbook only.
// This does not assert real January qualification and can never run from a
// scheduler or against another workbook. No Discord or push dispatch.
function newAmSyntheticStagingReport_() {
  var ss=newAmStagingWorkbook_();
  if(ss.getId()!=='1th4uDT-qUMvc6ZItjTUFwukXyX7lw69UhJHC_1cT9HQ'||
      ss.getName().indexOf('Issue 146 STAGING (synthetic players; not live)')<0)
    throw Error('Dedicated synthetic staging workbook only');
  var roster=[];
  for(var t=1;t<=4;t++)for(var p=1;p<=4;p++)roster.push({
    player:'STAGE'+t+'P'+p,playerId:String(990000+t*10+p),team:'STAGE ONLY '+t,period:'min1.2',
    classification:'AM',qualificationVerified:true,activeRosterVerified:true,seasonHistoryComplete:true,
    priorAppearances:0,source:'SYNTHETIC STAGING FIXTURE (not actual qualification)'
  });
  return {ss:ss,report:{period:'min1.2',roster:roster,candidates:roster}};
}
function previewNewAmSyntheticStaging() {
  var x=newAmSyntheticStagingReport_(),ctx={ss:x.ss},checks=x.report.roster.map(function(e){
    return {player:e.player,error:newAmLayoutProof_(ctx,e)};
  });
  var result={status:checks.every(function(c){return !c.error;})?'SYNTHETIC_LAYOUT_VERIFIED':'SYNTHETIC_LAYOUT_BLOCKED',players:checks};
  console.log(JSON.stringify(result));return result;
}
function runNewAmSyntheticStaging() {
  var x=newAmSyntheticStagingReport_(),ss=x.ss,props=PropertiesService.getScriptProperties();
  var user=LockService.getUserLock(),script=LockService.getScriptLock();
  user.waitLock(10000);
  try{
    script.waitLock(10000);
    try{
      var pre=previewNewAmSyntheticStaging();
      if(pre.status!=='SYNTHETIC_LAYOUT_VERIFIED')return pre;
      function snapshot(){
        var ranges=[ss.getSheetByName('min1.1').getRange('A1:ET420'),ss.getSheetByName('average2.0').getRange('A1:CG148')];
        return ranges.map(function(r){
          return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([r.getFormulas(),r.getValues()])));
        });
      }
      var before=snapshot(),flag=props.getProperty('NEW_AM_STAGING_STRUCTURE_ENABLED'),result;
      try{
        props.setProperty('NEW_AM_STAGING_STRUCTURE_ENABLED','true');
        result=newAmRegisterStagingReport_(ss,x.report);
      }finally{
        if(flag===null)props.deleteProperty('NEW_AM_STAGING_STRUCTURE_ENABLED');
        else props.setProperty('NEW_AM_STAGING_STRUCTURE_ENABLED',flag);
      }
      SpreadsheetApp.flush();
      var after=snapshot(),ctx=movesCtx_(new Date(),false),registered=newAmRecords_(ctx.rows).filter(function(r){return /^STAGE[1-4]P[1-4]$/.test(r.add);});
      var summary={status:result.status,registrations:result.results,ledgerCount:registered.length,
        historicalScoreFormulaParity:before[0]===after[0],historicalAverageFormulaParity:before[1]===after[1],
        phase:ctx.phase.kind,fixtureOnly:true};
      console.log(JSON.stringify(summary));return summary;
    }finally{script.releaseLock();}
  }finally{user.releaseLock();}
}

// Isolated fresh-write regression for the new batch engine. Reset only the
// 16 exact synthetic fixture records/pool cells, never scoring/average
// ranges, actual players, owner rosters or any live workbook. No dispatch.
function runNewAmSyntheticFreshBatchStaging() {
  var x=newAmSyntheticStagingReport_(),ss=x.ss,props=PropertiesService.getScriptProperties(),
      user=LockService.getUserLock(),script=LockService.getScriptLock();
  user.waitLock(10000);
  try{
    script.waitLock(10000);
    try{
      var ctx=movesCtx_(new Date(),false),keys={};
      x.report.roster.forEach(function(e){keys[newAmKey_(e.player)]=true;});
      if(ctx.ss.getId()!==ss.getId()||ctx.phase.kind==='unknown')throw Error('Synthetic workbook/phase mismatch');
      x.report.roster.forEach(function(e){var err=newAmLayoutProof_(ctx,e);if(err)throw Error(e.player+': '+err);});
      var records=newAmRecords_(ctx.rows).filter(function(r){return keys[newAmKey_(r.add)];});
      if(records.length!==16||new Set(records.map(function(r){return newAmKey_(r.add);})).size!==16||
         records.some(function(r){return r.status!=='AM open'||r.team||r.drop;})||
         ctx.rows.some(function(r){return (keys[newAmKey_(r.add)]||keys[newAmKey_(r.drop)])&&records.indexOf(r)<0;})||
         Object.keys(ctx.rosters).some(function(t){return ctx.rosters[t].some(function(p){return keys[newAmKey_(p.name)];});}))
        throw Error('Synthetic reset preconditions failed');
      var req=[],pool=ss.getSheetByName('Rosters 2.0'),poolCounts=[];
      function clear(id,row,col,width){
        req.push({repeatCell:{range:{sheetId:id,startRowIndex:row-1,endRowIndex:row,startColumnIndex:col-1,endColumnIndex:col-1+width},cell:{},fields:'userEnteredValue'}});
      }
      [18,21].forEach(function(col){
        var range=pool.getRange(2,col,199,1),v=range.getDisplayValues(),f=range.getFormulas(),seen={};
        v.forEach(function(row,i){
          var k=newAmKey_(row[0]);if(!keys[k])return;
          if(seen[k]||f[i][0])throw Error('Synthetic pool reset requires literal unique names');
          seen[k]=true;clear(pool.getSheetId(),i+2,col,1);
        });
        poolCounts.push(Object.keys(seen).length); // repair only observed synthetic cells
      });
      records.forEach(function(r){clear(ctx.tab.getSheetId(),r.row,1,11);});
      function snapshot(){
        return [ss.getSheetByName('min1.1').getRange('A1:ET420'),ss.getSheetByName('average2.0').getRange('A1:CG148')].map(function(r){
          return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([r.getFormulas(),r.getValues()])));
        });
      }
      var before=snapshot(),started=Date.now(),flag=props.getProperty('NEW_AM_STAGING_STRUCTURE_ENABLED');
      Sheets.Spreadsheets.batchUpdate({requests:req},ss.getId());
      SpreadsheetApp.flush();
      var result;
      try{
        props.setProperty('NEW_AM_STAGING_STRUCTURE_ENABLED','true');
        result=newAmRegisterStagingReport_(ss,x.report);
      }finally{
        if(flag===null)props.deleteProperty('NEW_AM_STAGING_STRUCTURE_ENABLED');
        else props.setProperty('NEW_AM_STAGING_STRUCTURE_ENABLED',flag);
      }
      SpreadsheetApp.flush();
      var after=snapshot(),fresh=movesCtx_(new Date(),false),
          registered=newAmRecords_(fresh.rows).filter(function(r){return keys[newAmKey_(r.add)];});
      var summary={status:result.status,registrations:result.results,ledgerCount:registered.length,
        historicalScoreFormulaParity:before[0]===after[0],historicalAverageFormulaParity:before[1]===after[1],
        priorPoolCounts:poolCounts,batchAndVerificationMs:Date.now()-started,fixtureOnly:true};
      console.log(JSON.stringify(summary));return summary;
    }finally{script.releaseLock();}
  }finally{user.releaseLock();}
}

// Exactly one isolated time-driven execution. No production trigger, real
// source call, workbook mutation, private lineup access or provider delivery.
function scheduleNewAmStagingFixture() {
  newAmSyntheticStagingReport_(); // exact workbook ID AND name guard
  var handler='runNewAmStagingTimedFixture';
  if(ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()===handler;}))
    throw Error('Staging fixture trigger already pending');
  var trigger=ScriptApp.newTrigger(handler).timeBased().after(60000).create();
  PropertiesService.getScriptProperties().setProperty('newAm:stageFixtureTrigger',trigger.getUniqueId());
  console.log('STAGING_FIXTURE_SCHEDULED '+trigger.getUniqueId());
}
function runNewAmStagingTimedFixture(event) {
  var x=newAmSyntheticStagingReport_(),handler='runNewAmStagingTimedFixture';
  try {
    if(!event||!event.triggerUid||String(event.triggerUid)!==PropertiesService.getScriptProperties().getProperty('newAm:stageFixtureTrigger'))
      throw Error('Run this fixture using scheduleNewAmStagingFixture only');
    var period={id:'min1.2',ev:'1246',start:'2027-01-08',end:'2027-01-10',status:'Upcoming'};
    var now=new Date('2027-01-06T16:00:00Z'),route=AM_INTAKE_ROUTES[period.id],pro=[],ams=[],matches=[],pages={};
    for(var i=0;i<16;i++){
      var name=i<12?'Fixture Pro '+i:'Fixture AM '+i;
      (i<12?pro:ams).push(name);
      matches.push({event_id:1246,team_1_id:i+1,team1:{name:name},team_2_id:1,team2:{name:'Fixture Pro 0'}});
      if(i>=12){
        var roster=[];
        for(var j=0;j<4;j++){
          var tag=i===12&&j===0?'Purj':'Fixture'+i+'P'+j,id=tag==='Purj'?'98':String(990000+i*4+j);
          roster.push('<a href="/players/'+id+'/'+tag+'">'+tag+'</a>');
        }
        pages['https://breakingpoint.gg/teams/'+(i+1)]='<img alt="'+name+' logo" src="https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/object/public/teams/fixture.png"><h1>'+name+'</h1>'+roster.join('')+'<p>Last 5 Matches</p>';
      }
    }
    pages['https://www.callofdutyleague.com/en-us/standings']='<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{blocks:[{cdlContainerBlockList:{items:[{key:'2027',blocks:[{tabs:{tabs:[{title:'Regular Season',blocks:[{cdlProStandings:{standings:pro.map(function(n){return {teamCard:{name:n}};})}}]}]}}]}]}}]}}})+'</script>';
    pages[route.cdlUrl]='<h2>'+route.heading+'</h2>'+ams.map(function(n){return '<div>'+n+'</div>';}).join('');
    var history={complete:true,ids:{98:true},tags:{purj:true},byTag:{purj:'98'},byId:{98:{purj:true}}};
    var data={NEW_AM_DISCOVERY_ENABLED:'true',NEW_AM_STRUCTURE_ENABLED:'true',SHEET_ID:x.ss.getId()},rows=[],installed=false,installCount=0,registrationCount=0,publishCount=0;
    var props={getProperty:function(k){return data[k]||null;},setProperty:function(k,v){data[k]=v;},deleteProperty:function(k){delete data[k];}};
    var fakeContext=function(){return {ss:x.ss,rows:rows,phase:{kind:'fa',firstKnown:true,lockAt:new Date('2027-01-08T16:00:00Z')},now:now};};
    var io={props:props,now:now,periods:function(){return [period];},today:function(){return '2027-01-06';},
      automatic:function(p,t,r){return newAmAutomaticQualification_(p,t,r,{schedule:function(){return matches;},html:function(url){if(!pages[url])throw Error('Unexpected fixture URL');return pages[url];},history:function(){return history;},now:function(){return Date.now();},seen:function(v){if(v===undefined){var o={};ams.forEach(function(n,j){o[(13+j)+':'+newAmTeamKey_(n)]=1;});return o;}}});},
      manual:function(){throw Error('Unexpected manual fallback');},userLock:function(){return LockService.getUserLock();},scriptLock:function(){return LockService.getScriptLock();},
      sheet:function(){return x.ss;},context:fakeContext,proof:function(){return installed?null:'fixture missing layout';},
      install:function(ss,apply,report){if(report.roster.length!==16||report.candidates.length!==15||!report.roster.some(function(p){return p.player==='Purj'&&p.returning;}))throw Error('Mixed roster mismatch');installed=true;installCount++;return {status:'STAGING_LAYOUT_INSTALLED'};},
      register:function(ctx,candidates){if(rows.length)return {requests:0,results:[]};var requests=[];candidates.forEach(function(e,i){
        var plan=newAmRegistrationPlan_(Object.assign({},e,{layoutVerified:true}),rows,[],now,ctx.phase);
        if(!plan.ok||plan.status!=='AM open'||plan.until.toISOString()!=='2027-01-08T10:00:00.000Z')throw Error('Fixture waiver timing mismatch');
        var id='N-fixture-'+i;requests=requests.concat(newAmAtomicPlan_(plan,1,2,i+2,i+2,id));rows.push({id:id,add:e.player,status:plan.status});
      });registrationCount++;return {requests:requests.length,results:rows};},
      publish:function(){publishCount++;}};
    var first=newAmDiscoveryPoll_(io);
    if(!first||first.requests!==45||rows.length!==15||installCount!==1||registrationCount!==1)throw Error('Fixture intake did not complete');
    if(newAmDiscoveryPoll_(io)!==undefined)throw Error('Fixture throttle did not hold');
    delete data['newAm:lastDiscovery:min1.2'];
    var retry=newAmDiscoveryPoll_(io);
    if(!retry||retry.requests!==0||registrationCount!==1||installCount!==1||publishCount!==2)throw Error('Fixture retry was not idempotent');
    console.log(JSON.stringify({status:'STAGING_TIMED_FIXTURE_PASS',triggered:true,verifiedRoster:16,newWaivers:rows.length,returning:1,plannedRequests:first.requests,retryRequests:retry.requests,fixtureOnly:true,nativeSheetWrites:0,providerSends:0}));
  } finally {
    ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()===handler;}).forEach(function(t){ScriptApp.deleteTrigger(t);});
    PropertiesService.getScriptProperties().deleteProperty('newAm:stageFixtureTrigger');
  }
}

// Native whole-installer exercise on a SECOND disposable private workbook
// (Appendix A of the Dec 17 handoff, reviewed). Runs the incremental path the
// real scheduler uses: one team first (it carries returning DiamondCon, so it
// must take the Gentle Green placeholder), then the other three. Structure
// only: no ledger/pool writes, owner Moves/Lineup code or notifications.
// Never switches SHEET_ID. A result other than MIXED_STAGING_PASS is not a pass.
function runNewAmMixedStructureStaging() {
  newAmSyntheticStagingReport_(); // proves this is the isolated Issue 146 project
  var props=PropertiesService.getScriptProperties(),id=props.getProperty('NEW_AM_MIXED_STAGE_SHEET_ID');
  if(!id||id==='16wbxrZbeQEJnjivgmYhmzOSRuZexzwawpEf-R5X0Wps'||id===props.getProperty('SHEET_ID'))throw Error('Configure a separate disposable mixed staging workbook');
  var ss=SpreadsheetApp.openById(id);
  if(ss.getName()!=='FGBF 2027 — Issue 146 MIXED STAGING (disposable synthetic test)')throw Error('Mixed staging copy mismatch');
  var period='min1.2',route=AM_INTAKE_ROUTES[period],guard='newAm:structureUnconfirmed:'+ss.getId()+':'+period;
  if(props.getProperty(guard))throw Error('Previous mixed staging write needs inspection before any retry');
  var logo='https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/object/public/teams/Team%20Logos/Open/Huntsmenlogo_square.webp',roster=[],teams=[];
  for(var t=1;t<=4;t++){
    var name='MIX ONLY '+t;teams.push({team:name,logoUrl:logo});
    for(var p=1;p<=4;p++){
      var returning=t===1&&p===1;
      roster.push({player:returning?'DiamondCon':'MIXSTAGE'+t+'P'+p,playerId:returning?'67':String(991000+t*10+p),team:name,period:period,
        classification:'AM',qualificationVerified:true,activeRosterVerified:true,seasonHistoryComplete:true,priorAppearances:returning?1:0,returning:returning});
    }
  }
  function part(n){var names=teams.slice(0,n).map(function(x){return x.team;});
    var r=roster.filter(function(e){return names.indexOf(e.team)>=0;});
    return {period:period,teams:teams.slice(0,n),roster:r,candidates:r.filter(function(e){return !e.returning;})};}
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    var hist=ss.getSheetByName('min1.1').getRange('A1:ET420');
    function hash(){return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([hist.getFormulas(),hist.getValues()])));}
    var before=hash(),t0=Date.now();
    var first=newAmInstallStructure_(ss,true,part(1),route,guard),t1=Date.now();
    var second=first.status==='STAGING_LAYOUT_INSTALLED'?newAmInstallStructure_(ss,true,part(4),route,guard):null,t2=Date.now();
    var proof={ss:ss},failures=roster.map(function(e){return {player:e.player,error:newAmLayoutProof_(proof,e)};}).filter(function(x){return x.error;});
    var parity=before===hash();
    // Resume-safe: a rerun after step 1 completed sees MIX ONLY 1 as installed.
    var pass=first.status==='STAGING_LAYOUT_INSTALLED'&&(String(first.placeholders)==='Gentle Green'||String(first.installedTeams)==='MIX ONLY 1')&&
      second&&second.status==='STAGING_LAYOUT_INSTALLED'&&second.teams.length===3&&String(second.installedTeams)==='MIX ONLY 1'&&!failures.length&&parity&&!props.getProperty(guard);
    var summary={status:pass?'MIXED_STAGING_PASS':'MIXED_STAGING_FAIL',
      step1:{status:first.status,teams:first.teams,placeholders:first.placeholders,alreadyInstalled:first.installedTeams,failures:first.failures,seconds:(t1-t0)/1000},
      step2:second&&{status:second.status,teams:second.teams,placeholders:second.placeholders,installedSkipped:second.installedTeams,failures:second.failures,seconds:(t2-t1)/1000},
      layoutProofs:16-failures.length,proofFailures:failures,returningTransfer:'DiamondCon',historicalScoreParity:parity,guardSet:!!props.getProperty(guard),fixtureOnly:true};
    console.log(JSON.stringify(summary));return summary;
  }finally{lock.releaseLock();}
}

// Isolated native AM claim award + recovery regression. Dedicated synthetic
// staging workbook only. Owner Private Lineup writes are redirected to a
// dummy "Lineup" tab inside that workbook and every Discord/notice call is
// captured, never sent. Uses the four already-due STAGE1 fixture windows.
// 1) ambiguous award write leaves the guard and changes no roster;
// 2) the next run refuses (reconciliation required);
// 3) after review, awards succeed but clearance "times out";
// 4) the next run resumes clearance only, with no re-award; 5) idle rerun.
function runNewAmClaimAwardStaging() {
  var x=newAmSyntheticStagingReport_(),ss=x.ss,props=PropertiesService.getScriptProperties();
  if(ss.getId()==='16wbxrZbeQEJnjivgmYhmzOSRuZexzwawpEf-R5X0Wps')throw Error('Production workbook forbidden');
  var user=LockService.getUserLock(),script=LockService.getScriptLock();
  user.waitLock(10000);
  try{script.waitLock(10000);try{return newAmClaimAwardStaging_(ss,props);}finally{script.releaseLock();}}
  finally{user.releaseLock();}
}
function newAmClaimAwardStaging_(ss,props) {
  var saved={files:LINEUP_FILES,notify:notify_,post:post_,apply:applyMove_,clear:clearNewAm_};
  var guard='newAm:claimUnconfirmed:'+ss.getId(),sent=[],steps={},checks=[],runKey=null;
  function done(status,extra){var o=Object.assign({status:status,steps:steps,checks:checks,captured:sent.length,fixtureOnly:true},extra||{});console.log(JSON.stringify(o));return o;}
  function check(name,ok,detail){checks.push({name:name,ok:!!ok,detail:detail});}
  function hash(r){return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([r.getFormulas(),r.getValues()])));}
  function fresh(){var c=movesCtx_(new Date(),false);if(c.ss.getId()!==ss.getId())throw Error('Context workbook mismatch');return c;}
  function names(c,t){return c.rosters[t].map(function(p){return p.name;});}
  function claim(c,id){return c.rows.filter(function(r){return r.id===id;})[0]||{};}
  if(props.getProperty(guard))return done('CLAIM_STAGING_BLOCKED',{reason:'Claim guard already set; inspect before rerun'});
  try{
    notify_=function(t){sent.push(String(t).slice(0,200));};
    post_=function(t){sent.push(String(t).slice(0,200));};
    var ctx=fresh();
    // The isolated project never ran the regular min1.1 claims, so it reports
    // "running". Production has claimsRun set; mirror that for this run only.
    if(ctx.phase.kind==='running'&&!ctx.phase.form&&ctx.phase.periodId&&props.getProperty('claimsRun:'+ctx.phase.periodId)===null){
      runKey='claimsRun:'+ctx.phase.periodId;props.setProperty(runKey,new Date().toISOString());steps.simulatedClaimsRun=runKey;ctx=fresh();
    }
    if(['claims','fa'].indexOf(ctx.phase.kind)<0)return done('CLAIM_STAGING_BLOCKED',{reason:'Phase '+ctx.phase.kind});
    var recs=newAmRecords_(ctx.rows),due=newAmDue_(ctx,false);
    var r1=recs.filter(function(r){return r.add==='STAGE1P1'&&r.status!=='AM cleared';})[0],r2=recs.filter(function(r){return r.add==='STAGE1P2'&&r.status!=='AM cleared';})[0];
    if(!r1||!r2||due.indexOf(r1.id)<0||due.indexOf(r2.id)<0)return done('CLAIM_STAGING_BLOCKED',{reason:'STAGE1 fixture windows not due',due:due.length});
    if(ctx.rows.some(function(c){return c.status==='Pending';}))return done('CLAIM_STAGING_BLOCKED',{reason:'Unexpected pending claims'});
    var order=waiverOrder_(ss),am=amPlayers_();
    if(order.length!==8||!am||!am[key_('STAGE1P1')]||!am[key_('STAGE1P2')])return done('CLAIM_STAGING_BLOCKED',{reason:'Waiver order or AM classification unreadable'});
    if(Object.keys(OWNER_NAMES).some(function(t){return !ctx.rosters[t]||ctx.rosters[t].length!==6;}))return done('CLAIM_STAGING_BLOCKED',{reason:'Incomplete rosters'});
    function dropFor(t){var r=ctx.rosters[t],a=r.filter(function(p){return am[key_(p.name)];});return (a[0]||r[5]).name;}
    var A=order[0],B=order[1],dA=dropFor(A),dB=dropFor(B),beforeA=names(ctx,A),beforeB=names(ctx,B);
    // Dummy owner lineup file: A's roster in column B, B's in column C.
    var lu=ss.getSheetByName('Lineup')||ss.insertSheet('Lineup');
    lu.getRange('B7:D12').setValues(beforeA.map(function(n,i){return [n,beforeB[i],''];}));
    var files={};Object.keys(OWNER_NAMES).forEach(function(t){files[t]=ss.getId();});LINEUP_FILES=files;
    var tx=ss.getSheetByName('Transactions'),txBefore=tx?tx.getLastRow():0,scoreHash=hash(ss.getSheetByName('min1.1').getRange('A1:ET420'));
    var ids=[];
    [[A,1,'STAGE1P1',dA,r1.id],[B,1,'STAGE1P1',dB,r1.id],[B,2,'STAGE1P2',dB,r2.id]].forEach(function(q){
      var id=nextId_(ctx,'W');ids.push(id);
      logClaim_(ctx,q[0],{id:id,rank:q[1],add:q[2],drop:q[3],status:'Pending',note:'ISSUE146 STAGING',period:q[4]});
    });
    SpreadsheetApp.flush();
    steps.setup={A:OWNER_NAMES[A],B:OWNER_NAMES[B],dropA:dA,dropB:dB,claims:ids};
    // 1) Ambiguous award failure.
    applyMove_=function(){throw Error('SIMULATED_AMBIGUOUS_WRITE');};
    try{settleNewAm_(fresh());steps.ambiguous='no error';}catch(e){steps.ambiguous=String(e.message);}
    applyMove_=saved.apply;
    var c1=fresh();
    check('ambiguous failure surfaced',steps.ambiguous==='SIMULATED_AMBIGUOUS_WRITE',steps.ambiguous);
    check('guard kept after ambiguous failure',!!props.getProperty(guard));
    check('no roster change after ambiguous failure',names(c1,A).join()===beforeA.join()&&names(c1,B).join()===beforeB.join());
    check('claims still pending',ids.every(function(id){return claim(c1,id).status==='Pending';}));
    // 2) Next run must refuse.
    try{settleNewAm_(c1);steps.blocked='no error';}catch(e){steps.blocked=String(e.message);}
    check('rerun refused pending reconciliation',/requires reconciliation/.test(steps.blocked),steps.blocked);
    // Commissioner review: nothing was written, so the guard is released.
    props.deleteProperty(guard);
    // 3) Awards complete, clearance times out once.
    clearNewAm_=function(){throw Error('SIMULATED_TIMEOUT_AFTER_AWARDS');};
    try{settleNewAm_(fresh());steps.awarded='no error';}catch(e){steps.awarded=String(e.message);}
    clearNewAm_=saved.clear;
    var c3=fresh(),g3=JSON.parse(props.getProperty(guard)||'null'),afterA=names(c3,A),afterB=names(c3,B);
    check('clearance timeout surfaced',steps.awarded==='SIMULATED_TIMEOUT_AFTER_AWARDS',steps.awarded);
    check('guard marks awards complete',!!g3&&g3.stage==='awardsComplete');
    check('A won STAGE1P1',claim(c3,ids[0]).status==='Won'&&afterA.indexOf('STAGE1P1')>=0&&afterA.indexOf(dA)<0);
    check('B lost STAGE1P1',claim(c3,ids[1]).status==='Lost');
    check('B won STAGE1P2 after rolling order',claim(c3,ids[2]).status==='Won'&&afterB.indexOf('STAGE1P2')>=0&&afterB.indexOf(dB)<0);
    var order3=waiverOrder_(ss);
    check('winners moved to the back',order3[6]===B&&order3[7]===A,order3.map(function(t){return OWNER_NAMES[t];}).join());
    check('drops on waivers',onWaivers_(c3,dA)&&onWaivers_(c3,dB));
    var luv=lu.getRange('B7:C12').getDisplayValues();
    check('dummy lineup swapped',luv.some(function(r){return r[0]==='STAGE1P1';})&&luv.some(function(r){return r[1]==='STAGE1P2';})&&!luv.some(function(r){return r[0]===dA||r[1]===dB;}));
    check('two transactions logged',tx&&tx.getLastRow()===txBefore+2);
    // 4) Resume clearance only.
    var txMid=tx?tx.getLastRow():0;
    try{settleNewAm_(c3);steps.recovered='ok';}catch(e){steps.recovered=String(e.message);}
    var c4=fresh(),stage=newAmRecords_(c4.rows).filter(function(r){return /^STAGE[1-4]P[1-4]$/.test(r.add);});
    check('recovery completed',steps.recovered==='ok',steps.recovered);
    check('guard cleared',!props.getProperty(guard));
    check('all 16 fixture windows cleared',stage.length===16&&stage.every(function(r){return r.status==='AM cleared';}));
    check('no re-award on recovery',names(c4,A).join()===afterA.join()&&names(c4,B).join()===afterB.join()&&(!tx||tx.getLastRow()===txMid));
    // 5) Idle rerun.
    try{settleNewAm_(c4);steps.idle='ok';}catch(e){steps.idle=String(e.message);}
    check('idle rerun no-op',steps.idle==='ok'&&(!tx||tx.getLastRow()===txMid)&&!props.getProperty(guard));
    check('scoring tab unchanged',hash(ss.getSheetByName('min1.1').getRange('A1:ET420'))===scoreHash);
    return done(checks.every(function(c){return c.ok;})?'CLAIM_STAGING_PASS':'CLAIM_STAGING_FAIL');
  }catch(e){
    return done('CLAIM_STAGING_ERROR',{error:String(e&&e.stack||e),guardSet:!!props.getProperty(guard)});
  }finally{
    if(runKey)props.deleteProperty(runKey);
    LINEUP_FILES=saved.files;notify_=saved.notify;post_=saved.post;applyMove_=saved.apply;clearNewAm_=saved.clear;
  }
}
