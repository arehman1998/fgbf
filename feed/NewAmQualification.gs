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
function newAmReviewedCandidates_(manifest,target,scheduled,history) {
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
      if(!pid || !k || ids[pid] || tags[k] || !newAmEvidenceUrl_(p.identityUrl,'bp'))
        throw Error('Missing or duplicate reviewed player identity');
      ids[pid]=true;tags[k]=true;
      if(history.ids[pid] || history.tags[k]) return;
      out.push({player:p.player,playerId:pid,team:name,period:target.id,classification:'AM',
        qualificationVerified:true,activeRosterVerified:true,seasonHistoryComplete:true,priorAppearances:0,
        layoutVerified:false,source:'Commissioner-reviewed CDL qualification and BP roster',evidenceMode:'manual-reviewed'});
    });
  });
  return out;
}
function newAmPriorHistory_(periods,target,page,match) {
  var prior=periods.filter(function(p){return p.id!==target.id && p.start<target.start;});
  var events=periodEventIds_(prior).map(String),ids={},tags={},coverage={};
  if(!events.length) return {complete:!prior.length,ids:ids,tags:tags};
  newAmStrictMatches_(events,'completed',page).forEach(function(m){
    var pid=periodForMatch_(periods,m.event_id,m.datetime);
    if(!prior.some(function(p){return p.id===pid;})) return;
    var maps=match(m,true);
    if(!maps || !maps.length) throw Error('Incomplete prior box score '+m.id);
    coverage[pid]=true;
    maps.forEach(function(r){Object.keys(r).forEach(function(t){r[t].forEach(function(p){
      ids[p.id]=true;tags[newAmKey_(p.name)]=true;
    });});});
  });
  if(prior.some(function(p){return !coverage[p.id];})) throw Error('Missing earlier fantasy period');
  return {complete:true,ids:ids,tags:tags};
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
  var candidates=newAmReviewedCandidates_(manifest,target,scheduled.concat(finished),history);
  var result={status:'REVIEWED_CANDIDATES_LAYOUT_PENDING',period:target.id,candidates:candidates,faceitOptional:true};
  console.log(JSON.stringify(result));return result;
}
