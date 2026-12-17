/**
 * Primary-source qualification review, independent of FACEIT credentials.
 * A commissioner-reviewed manifest is a fallback for unavailable machine-readable
 * roster evidence. It is NOT a claim that web feeds confirmed active rosters.
 * No workbook writes from the preview; existing prepared-layout gate remains.
 */
var AM_CDL_SCHEDULE_URL='https://callofdutyleague.com/en-us/news/2027-call-of-duty-challengers-season-announcement';
var AM_CDL_ELITE_URL='https://www.callofdutyleague.com/en-us/challengers-elite';
function newAmEvidenceUrl_(url,kind) {
  return typeof url==='string' && (kind==='cdl'
    ? /^https:\/\/(?:www\.)?callofdutyleague\.com\/(?:en-us\/)?[^\s?#]+(?:[?#][^\s]*)?$/i.test(url)
    : /^https:\/\/(?:www\.)?breakingpoint\.gg\/(?:events|teams|players|matches)\/[^\s?#]+(?:[?#][^\s]*)?$/i.test(url));
}
function newAmReviewedCandidates_(manifest,target,scheduled,history,includeReturning) {
  if(!manifest || manifest.period!==target.id || String(manifest.eventId)!==String(target.ev) ||
     manifest.reviewed!==true || !manifest.reviewer || !newAmEvidenceUrl_(manifest.qualificationUrl,'cdl') ||
     !Array.isArray(manifest.teams) || manifest.teams.length!==4) throw Error('Four commissioner-reviewed CDL qualifiers required');
  var pro=AM_VERIFIED_PRO_IDS[String(target.ev)];
  if(!pro) throw Error('Missing verified pro-team classification for event');
  if(!history || history.complete!==true) throw Error('Incomplete season history');
  var confirmed={},ids={},tags={},teams={},out=[];
  scheduled.forEach(function(m){
    if(String(m.event_id)!==String(target.ev)) return;
    [1,2].forEach(function(n){
      var id=String(m['team_'+n+'_id']||''), team=m['team'+n];
      if(id && team && team.name) confirmed[id]=String(team.name).trim().toLowerCase();
    });
  });
  manifest.teams.forEach(function(t){
    var id=String(t.bpTeamId||''),name=String(t.team||'').trim();
    if(!id || teams[id] || pro.indexOf(id)>=0 || confirmed[id]!==name.toLowerCase() ||
        !newAmEvidenceUrl_(t.rosterUrl,'bp') || !Array.isArray(t.players) || t.players.length!==4)
      throw Error('Qualifier team not confirmed in target Breaking Point bracket or roster review missing');
    teams[id]=true;
    t.players.forEach(function(p){
      var pid=String(p.bpPlayerId||''),k=newAmKey_(p.player);
      if(!/^\d+$/.test(pid) || !k || ids[pid] || tags[k] || !newAmEvidenceUrl_(p.identityUrl,'bp') || !new RegExp('/players/'+pid+'(?:/|[?#]|$)').test(p.identityUrl))
        throw Error('Missing or duplicate reviewed player identity');
      ids[pid]=true;tags[k]=true;
      // Tag reuse with a different numeric BP identity is ambiguous, not a new or returning player.
      if(history.byTag&&history.byTag[k]&&history.byTag[k]!==pid)throw Error('Historical player tag/ID conflict: '+p.player);
      if(history.byId&&history.byId[pid]&&!history.byId[pid][k])throw Error('Historical player alias requires review: '+p.player);
      var returning=!!(history.ids[pid] || history.tags[k]);
      if(returning && !includeReturning) return;
      out.push({player:p.player,playerId:pid,team:name,period:target.id,classification:'AM',
        qualificationVerified:true,activeRosterVerified:true,seasonHistoryComplete:true,priorAppearances:returning?1:0,returning:returning,
        layoutVerified:false,source:'Commissioner-reviewed CDL qualification and BP roster',evidenceMode:'manual-reviewed'});
    });
  });
  return out;
}
function newAmPriorHistory_(periods,target,page,match) {
  var prior=periods.filter(function(p){return p.id!==target.id && p.start<target.start;});
  var events=periodEventIds_(prior).map(String),ids={},tags={},byTag={},byId={},coverage={};
  if(!events.length) return {complete:!prior.length,ids:ids,tags:tags};
  newAmStrictMatches_(events,'completed',page).forEach(function(m){
    var pid=periodForMatch_(periods,m.event_id,m.datetime);
    if(!prior.some(function(p){return p.id===pid;})) return;
    var maps=match(m,true);
    if(!maps || !maps.length) throw Error('Incomplete prior box score '+m.id);
    coverage[pid]=true;
    maps.forEach(function(r){Object.keys(r).forEach(function(t){r[t].forEach(function(p){
      var k=newAmKey_(p.name), id=String(p.id);
      if(byTag[k]&&byTag[k]!==id)throw Error('Historical tag reused: '+p.name);
      ids[id]=true;tags[k]=true;byTag[k]=id;(byId[id]||(byId[id]={}))[k]=true;
    });});});
  });
  if(prior.some(function(p){return !coverage[p.id];})) throw Error('Missing earlier fantasy period');
  return {complete:true,ids:ids,tags:tags,byTag:byTag,byId:byId};
}
function previewNewAmQualification() {
  var props=PropertiesService.getScriptProperties();
  var manifest=JSON.parse(props.getProperty('NEW_AM_REVIEWED_QUALIFICATION')||'null');
  if(!manifest) return {status:'WAITING_FOR_REVIEWED_QUALIFICATION',source:AM_CDL_SCHEDULE_URL,faceitOptional:true};
  var periods=seasonPeriods_(),target=periods.filter(function(p){return p.id===manifest.period;})[0];
  if(!target) throw Error('Unknown Season Setup period');
  var scheduled=newAmStrictMatches_([String(target.ev)],'upcoming_live',newAmBpPage_);
  var finished=newAmStrictMatches_([String(target.ev)],'completed',newAmBpPage_);
  var cache=CacheService.getScriptCache(),calls=0;
  var history=newAmPriorHistory_(periods,target,newAmBpPage_,function(m){
    var k='newAm:maps:'+m.id+':'+m.team_1_score+':'+m.team_2_score,hit=cache.get(k);
    if(hit) return JSON.parse(hit);
    if(++calls>12) throw Error('History fetch budget reached; retry after caching');
    var r=newAmMatchRosters_(m,sndMatchState_(m.id),true);
    if(r) cache.put(k,JSON.stringify(r),21600);
    return r;
  });
  var roster=newAmReviewedCandidates_(manifest,target,scheduled.concat(finished),history,true);
  var candidates=roster.filter(function(p){return !p.returning;});
  var result={status:'REVIEWED_CANDIDATES_LAYOUT_PENDING',period:target.id,candidates:candidates,roster:roster,faceitOptional:true};
  console.log(JSON.stringify(result));return result;
}

// Public CDL schedule monitoring. These are discovery leads, not results.
var AM_CDL_HOME_URL='https://callofdutyleague.com/en-us/';
function newAmCdlScheduleLeads_(html) {
  if(typeof html!=='string' || html.length>4000000) throw Error('Invalid official schedule response');
  var plain=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ')
    .replace(/&amp;/gi,'&').replace(/&#35;/gi,'#').replace(/\s+/g,' ');
  var re=/(?:Challengers\s+Cup\s*#?\s*\d+(?:\s*-\s*(?:NA|EU|APAC|MENA|LATAM))?|(?:Challengers\s+)?Elite\s+(?:Season\s+\d+\s+)?Qualifier(?:\s*#?\s*\d+)?(?:\s*-\s*(?:NA|EU|APAC|MENA|LATAM))?|Minor\s+(?:[IVX]+|\d+)\s+Qualifier(?:\s*\(NA only\))?|Challengers\s+Open(?:\s*#?\s*\d+)?)/gi;
  var seen={},out=[],m;
  while((m=re.exec(plain))!==null && out.length<80) {
    var name=m[0],k=name.toLowerCase();
    if(seen[k]) continue;
    seen[k]=true;
    out.push({name:name,type:/minor/i.test(name)?'minor-qualifier':/elite/i.test(name)?'elite':/open/i.test(name)?'open':'cup'});
  }
  if(!out.length) throw Error('No recognizable CDL schedule records; review page/schema');
  return out;
}
function newAmPrimarySourceReport_(fetcher) {
  var urls=[AM_CDL_SCHEDULE_URL,AM_CDL_HOME_URL,AM_CDL_ELITE_URL],sources=[];
  urls.forEach(function(url){
    try {
      var res=fetcher(url);
      if(res.getResponseCode()!==200) throw Error('HTTP '+res.getResponseCode());
      sources.push({url:url,status:'LEADS',competitions:newAmCdlScheduleLeads_(res.getContentText())});
    } catch(e) { sources.push({url:url,status:'UNAVAILABLE',reason:String(e.message)}); }
  });
  return {status:sources.some(function(s){return s.status==='LEADS';})?'REVIEW_LEADS':'UNAVAILABLE',
    sources:sources,faceitOptional:true,qualificationVerified:false};
}
function previewNewAmPrimarySources() {
  var report=newAmPrimarySourceReport_(function(url){return UrlFetchApp.fetch(url,{muteHttpExceptions:true});});
  console.log(JSON.stringify(report));return report;
}
// Existing scheduler only. Three public CDL requests per six hours (even on
// failure); keep opt-in disabled until verified in an isolated project.
function newAmPrimaryMonitorTick_() {
  var props=PropertiesService.getScriptProperties(),k='newAm:primaryLast',now=Date.now();
  if(props.getProperty('NEW_AM_PRIMARY_MONITOR_ENABLED')!=='true' ||
      now-Number(props.getProperty(k)||0)<6*3600000) return;
  props.setProperty(k,String(now));
  var report=previewNewAmPrimarySources();
  // Never treat the schedule as qualification or write to the scoring workbook.
  return report;
}
