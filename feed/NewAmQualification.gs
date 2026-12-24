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
function newAmReviewedCandidates_(manifest,target,scheduled,history,includeReturning,verifiedProIds,automatic) {
  if(!manifest || manifest.period!==target.id || String(manifest.eventId)!==String(target.ev) ||
     (!automatic && (manifest.reviewed!==true || !manifest.reviewer)) || !newAmEvidenceUrl_(manifest.qualificationUrl,automatic?'bp':'cdl') ||
     !Array.isArray(manifest.teams) || manifest.teams.length<1 || manifest.teams.length>4) throw Error('One to four commissioner-reviewed CDL qualifiers required');
  var pro=verifiedProIds||AM_VERIFIED_PRO_IDS[String(target.ev)];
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
        layoutVerified:false,source:automatic?'BP event field (stable across polls) and BP active roster':'Commissioner-reviewed CDL qualification and BP roster',evidenceMode:automatic?'automatic-cross-source':'manual-reviewed'});
    });
  });
  return out;
}
function newAmPriorHistory_(periods,target,page,match) {
  var prior=periods.filter(function(p){return p.id!==target.id && p.start<target.start;});
  var events=periodEventIds_(prior).map(String),ids={},tags={},byTag={},byId={},coverage={};
  if(!events.length) return {complete:!prior.length,ids:ids,tags:tags};
  var completed=newAmStrictMatches_(events,'completed',page);
  if(prior.some(function(p){return p.id==='min1.1'&&String(p.ev)==='1245';})&&completed.filter(function(m){return String(m.event_id)==='1245';}).length!==34)
    throw Error('Incomplete Kickoff history: expected all 34 completed series');
  if(newAmStrictMatches_(events,'upcoming_live',page).some(function(m){
    return prior.some(function(p){return p.id===periodForMatch_(periods,m.event_id,m.datetime);})&&m.team_1_id&&m.team_2_id&&m.team1&&m.team2&&!/^tbd$/i.test(m.team1.name||'')&&!/^tbd$/i.test(m.team2.name||'');
  }))throw Error('Unresolved earlier fantasy series');
  completed.forEach(function(m){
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
  var pro=AM_VERIFIED_PRO_IDS[String(target.ev)];
  if(pro)return newAmQualificationReport_(periods,target,manifest);
  newAmRoute_(target,newAmRoutes_(props));
  var scheduled=newAmTargetSchedule_(periods,target);
  var bracket=newAmBracketTeams_(target,scheduled,newAmOfficialPros_(newAmFetchPublicHtml_('https://www.callofdutyleague.com/en-us/standings')));
  return newAmQualificationReport_(periods,target,manifest,scheduled,bracket.pro,false);
}
function newAmTargetSchedule_(periods,target) {
  return newAmStrictMatches_([String(target.ev)],'upcoming_live',newAmBpPage_).concat(newAmStrictMatches_([String(target.ev)],'completed',newAmBpPage_)).filter(function(m){
    return periodForMatch_(periods,m.event_id,m.datetime)===target.id;
  });
}
// Warm the completed history before qualification is published. This avoids
// waiting three polling intervals for the 34 Kickoff box scores after the
// last qualifier appears. Cache only a *complete*, finalized history snapshot.
function newAmVerifiedHistory_(periods,target) {
  var prior=periods.filter(function(p){return p.id!==target.id&&p.start<target.start;});
  var cache=CacheService.getScriptCache(),calls=0;
  var key='newAm:verifiedHistory:'+target.id+':'+prior.map(function(p){return p.id+':'+p.ev+':'+p.end;}).join('|');
  var cacheable=prior.every(newAmPeriodDone_)&&key.length<=250;
  if(cacheable){
    var hit=cache.get(key);
    if(hit){var parsed=JSON.parse(hit);if(parsed.complete===true)return parsed;}
  }
  var history=newAmPriorHistory_(periods,target,newAmBpPage_,function(m){
    var k='newAm:maps:'+m.id+':'+m.team_1_score+':'+m.team_2_score,hit=cache.get(k);
    if(hit) return JSON.parse(hit);
    if(++calls>12) throw Error('History fetch budget reached; retry after caching');
    var r=newAmMatchRosters_(m,sndMatchState_(m.id),true);
    if(r) cache.put(k,JSON.stringify(r),21600);
    return r;
  });
  if(cacheable){var value=JSON.stringify(history);if(value.length<90000)cache.put(key,value,21600);}
  return history;
}
function newAmQualificationReport_(periods,target,manifest,scheduled,pro,automatic,verifiedHistory) {
  scheduled=scheduled||newAmTargetSchedule_(periods,target);
  var history=verifiedHistory||newAmVerifiedHistory_(periods,target);
  var roster=newAmReviewedCandidates_(manifest,target,scheduled,history,true,pro,automatic);
  var candidates=roster.filter(function(p){return !p.returning;});
  // Incremental intake: each confirmed team is complete on its own (four
  // verified identities). fieldComplete is informational only.
  if(roster.length!==manifest.teams.length*4)throw Error('Every confirmed team needs four verified identities');
  var result={status:'VERIFIED_CANDIDATES_LAYOUT_PENDING',period:target.id,candidates:candidates,roster:roster,teams:manifest.teams,fieldComplete:manifest.teams.length===4,faceitOptional:true};
  console.log(JSON.stringify({status:result.status,period:result.period,teams:manifest.teams.length,rosterCount:roster.length,candidateCount:candidates.length}));return result;
}

// Public CDL schedule monitoring. These are discovery leads, not results.
var AM_CDL_HOME_URL='https://callofdutyleague.com/en-us/';
function newAmCdlScheduleLeads_(html) {
  if(typeof html!=='string' || html.length>4000000) throw Error('Invalid official schedule response');
  var plain=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ')
    .replace(/&amp;/gi,'&').replace(/&#35;/gi,'#').replace(/\s+/g,' ');
  // CDL uses Next.js for some public competition pages: the rendered HTML
  // may omit schedule labels while the official pageProps carries them.
  // Only inspect that bounded JSON document, never arbitrary script text.
  var next=String(html).match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if(next){
    try{
      var data=JSON.parse(next[1]),stack=[data.props&&data.props.pageProps],texts=[],nodes=0,total=0;
      while(stack.length&&nodes++<40000&&total<1000000){
        var v=stack.pop();
        if(typeof v==='string'){
          if(v.length<=200000){texts.push(newAmPlain_(v));total+=v.length;}
        }else if(v&&typeof v==='object')Object.keys(v).forEach(function(k){stack.push(v[k]);});
      }
      if(!stack.length&&total<=1000000)plain+=' '+texts.join(' ');
    }catch(ignored){/* HTML-only lead extraction remains available */}
  }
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

// Pre-event bracket verification. Route keys are Season Setup tab IDs, never
// a qualifier/Cup event ID. Additional Pro-Am routes can be approved without
// editing any scoring script. A missing route or incomplete public page is
// intentionally not evidence of qualification.
var AM_INTAKE_ROUTES={'min1.2':{eventId:'1246',cdlUrl:'https://www.callofdutyleague.com/en-us/schedule?stage=major-1&tab=minor',heading:'PRO-AM MINOR BRACKET',placeholders:['Huntsmen','OMiT Brooklyn','Gentle Pink','Gentle Green']}};
function newAmRoutes_(props) {
  var extra=JSON.parse(props.getProperty('NEW_AM_EVENT_ROUTES')||'{}');
  if(!extra||Array.isArray(extra)||typeof extra!=='object')throw Error('Invalid event route configuration');
  return Object.assign({},AM_INTAKE_ROUTES,extra);
}
function newAmRoute_(target,routes) {
  var route=routes[target.id];
  if(!route||String(route.eventId)!==String(target.ev)||!newAmEvidenceUrl_(route.cdlUrl,'cdl')||
      !/^https:\/\/(?:www\.)?callofdutyleague\.com\/(?:en-us\/)?schedule(?:\?|$)/i.test(route.cdlUrl)||
      !route.heading||!Array.isArray(route.placeholders)||route.placeholders.length!==4||
      new Set(route.placeholders.map(newAmKey_)).size!==4)throw Error('Unverified Pro-Am route for '+target.id);
  return route;
}
function newAmPlain_(html) {
  return String(html).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ').trim();
}
function newAmTeamKey_(s){
  var k=String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  return ({bostonm80:'m80boston',newyorkcloud9:'cloud9newyork',texasoptic:'optictexas',vegasfaze:'fazevegas'})[k]||k;
}
// BP uses an image resize proxy on team pages. Extract only the known
// direct, allowlisted origin; never store or fetch arbitrary proxy targets.
function newAmDirectLogo_(url) {
  if(!url)return null;
  var m=String(url).match(/^https:\/\/wsrv\.nl\/\?url=([^&]+)(?:&|$)/i);
  if(m){try{url=decodeURIComponent(m[1]);}catch(e){return null;}}
  return newAmTrustedLogo_(url)?url:null;
}
function newAmOfficialPros_(html) {
  // Same official Next.js standings data shape used by js/cdl-events.js.
  var m=String(html).match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if(!m)throw Error('Official standings unavailable');
  var blocks=JSON.parse(m[1]).props.pageProps.blocks;
  var season=blocks.flatMap(function(b){return (b.cdlContainerBlockList||{}).items||[];}).filter(function(x){return x.key==='2027';});
  if(season.length!==1)throw Error('Official season not unique');
  var regular=season[0].blocks.flatMap(function(b){return (b.tabs||{}).tabs||[];}).filter(function(t){return t.title==='Regular Season';});
  if(regular.length!==1)throw Error('Official regular season not unique');
  var rows=regular[0].blocks.filter(function(b){return !!b.cdlProStandings;});
  if(rows.length!==1)throw Error('Official standings missing');
  var names=rows[0].cdlProStandings.standings.map(function(r){return newAmTeamKey_((r.teamCard||{}).name);});
  if(names.length!==12||names.some(function(n){return !n;})||new Set(names).size!==12)throw Error('Incomplete official pro classification');
  return names;
}
function newAmBracketTeams_(target,scheduled,officialPros) {
  var teams={},pros=[],ams=[];
  scheduled.forEach(function(m){
    if(String(m.event_id)!==String(target.ev))return;
    [1,2].forEach(function(n){
      var t=m['team'+n],id=String(m['team_'+n+'_id']||'');
      if(!t||!t.name||!/^\d+$/.test(id)||/^tbd$/i.test(t.name))return;
      if(teams[id]&&teams[id].name!==t.name)throw Error('Conflicting BP team names');
      teams[id]={id:id,name:t.name};
    });
  });
  Object.keys(teams).forEach(function(id){var t=teams[id];(officialPros.indexOf(newAmTeamKey_(t.name))>=0?pros:ams).push(t);});
  // All 12 official pros must be present (so any other named team is a
  // non-pro berth). AM berths are accepted one at a time as BP fills them.
  if(pros.length!==12||new Set(pros.map(function(t){return newAmTeamKey_(t.name);})).size!==12)throw Error('Awaiting full 12-pro BP event field');
  if(!ams.length)throw Error('Awaiting first AM berth in BP event field');
  if(ams.length>4||new Set(ams.map(function(t){return newAmTeamKey_(t.name);})).size!==ams.length)throw Error('Unexpected AM field: more than four or duplicate names');
  return {pro:pros.map(function(t){return t.id;}),am:ams,complete:ams.length===4};
}
function newAmCdlBracketProof_(html,heading,teams) {
  var clean=String(html).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  var headings=Array.from(clean.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi));
  var found=headings.filter(function(h){return newAmPlain_(h[2]).toUpperCase()===String(heading).toUpperCase();});
  if(found.length!==1)throw Error('Official CDL target bracket not uniquely selected');
  var h=found[0],end=clean.length;
  headings.forEach(function(n){if(n.index>h.index&&Number(n[1])<=Number(h[1]))end=Math.min(end,n.index);});
  var section=clean.slice(h.index+h[0].length,end),texts=Array.from(section.matchAll(/>([^<>]+)</g)).map(function(x){return newAmTeamKey_(newAmPlain_(x[1]));});
  // Returns only the BP AM teams the official bracket section names. A team
  // missing from the section is simply not confirmed yet (never inferred).
  return teams.filter(function(t){return texts.indexOf(newAmTeamKey_(t.name))>=0;});
}
function newAmBpActiveRoster_(html,team) {
  var clean=String(html).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  var heads=Array.from(clean.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)).filter(function(h){return newAmTeamKey_(newAmPlain_(h[1]))===newAmTeamKey_(team.name);});
  if(heads.length!==1)throw Error('BP team heading unavailable: '+team.name);
  var h=heads[0],tail=clean.slice(h.index+h[0].length),last=tail.search(/>\s*Last 5 Matches\s*</i);
  if(last<0)throw Error('BP roster boundary unavailable: '+team.name);
  var rosterHtml=tail.slice(0,last),links=Array.from(rosterHtml.matchAll(/<a\b[^>]*href=["'](?:https:\/\/breakingpoint\.gg)?\/players\/(\d+)\/([^"'/?#]+)["'][^>]*>/gi));
  var players={},names={};
  links.forEach(function(link){
    var name=decodeURIComponent(link[2]),id=link[1],k=newAmKey_(name);
    if(!k||(players[id]&&players[id].player!==name)||(names[k]&&names[k]!==id))throw Error('Ambiguous active player link: '+name);
    names[k]=id;players[id]={player:k==='prodahh'?'Prodahh':name,bpPlayerId:id,identityUrl:'https://breakingpoint.gg/players/'+id+'/'+link[2]};
  });
  var list=Object.keys(players).map(function(id){return players[id];});
  if(list.length!==4)throw Error('BP active roster lacks exactly four stable player links: '+team.name);
  var logos=Array.from(clean.slice(Math.max(0,h.index-12000),h.index).matchAll(/<img\b[^>]*>/gi)).map(function(x){
    var a=x[0].match(/\balt=["']([^"']+)["']/i),u=x[0].match(/\bsrc=["']([^"']+)["']/i);
    return a&&u&&newAmTeamKey_(a[1])===newAmTeamKey_(team.name+' logo')?u[1].replace(/&amp;/g,'&'):null;
  }).map(newAmDirectLogo_).filter(Boolean);
  return {team:team.name,bpTeamId:team.id,rosterUrl:'https://breakingpoint.gg/teams/'+team.id,logoUrl:logos.length===1?logos[0]:null,players:list};
}
function newAmFetchPublicHtml_(url) {
  var res=UrlFetchApp.fetch(url,{muteHttpExceptions:true});
  if(res.getResponseCode()!==200)throw Error('Source unavailable: '+url+' (HTTP '+res.getResponseCode()+')');
  var html=res.getContentText();
  if(!html||html.length>5000000)throw Error('Unexpected public source response');
  return html;
}
var AM_BP_STABLE_MS=10*60000;
function newAmAutomaticQualification_(periods,target,route,adapters) {
  // Optional adapters are used only by deterministic staging fixtures.
  var io=adapters||{schedule:newAmTargetSchedule_,html:newAmFetchPublicHtml_,history:newAmVerifiedHistory_,now:function(){return Date.now();},
    seen:function(v){var p=PropertiesService.getScriptProperties(),k='newAm:bpSeen:'+target.id;if(v===undefined)return JSON.parse(p.getProperty(k)||'{}');p.setProperty(k,JSON.stringify(v));}};
  var scheduled=io.schedule(periods,target);
  // Complete BP field first; no per-team calls until all four slots are named.
  var pros=newAmOfficialPros_(io.html('https://www.callofdutyleague.com/en-us/standings'));
  var bracket;
  try{bracket=newAmBracketTeams_(target,scheduled,pros);}
  catch(e){
    // While bracket slots are unresolved, prewarm final history in bounded
    // slices. Source error is still authoritative; never register from leads.
    try{io.history(periods,target);}catch(warm){console.log('New AM history warmup: '+warm.message);}
    if(/Awaiting first AM/.test(e.message)&&io.seen)io.seen({});
    throw e;
  }
  // Per-team confirmation (commissioner decision Dec 18, 2026): the official
  // CDL bracket is loaded client-side from private endpoints, not a supported
  // public source. Default evidence is BP: all 12 pros present, the AM team
  // listed in the target event on two polls at least 10 minutes apart, then
  // four stable player IDs on its BP team page. route.evidence==='cdl-html'
  // keeps the old official-HTML proof for a future source that serves it.
  var confirmed;
  if(route.evidence==='cdl-html'){
    confirmed=newAmCdlBracketProof_(io.html(route.cdlUrl),route.heading,bracket.am);
    if(!confirmed.length)throw Error('Official CDL target bracket does not confirm any BP AM berth yet');
  } else {
    var now=io.now(),before=io.seen()||{},seen={};
    bracket.am.forEach(function(t){var k=t.id+':'+newAmTeamKey_(t.name);seen[k]=Number(before[k])||now;});
    io.seen(seen);
    confirmed=bracket.am.filter(function(t){return now-seen[t.id+':'+newAmTeamKey_(t.name)]>=AM_BP_STABLE_MS;});
    if(!confirmed.length)throw Error('Awaiting stable BP AM berth (second poll)');
  }
  // One team whose BP page has no complete roster yet (seen on Gentle Green and Gentle Pink, Dec 24) must not hold back
  // the others. It is skipped and tried again on the next poll; a roster is never guessed.
  var teams=[],waiting=[];
  confirmed.forEach(function(t){
    try{teams.push(newAmBpActiveRoster_(io.html('https://breakingpoint.gg/teams/'+t.id),t));}
    catch(e){waiting.push(e.message);console.log('New AM team waiting: '+e.message);}
  });
  if(!teams.length)throw Error(waiting.join(' | '));
  var report=newAmQualificationReport_(periods,target,{period:target.id,eventId:target.ev,qualificationUrl:route.evidence==='cdl-html'?route.cdlUrl:'https://breakingpoint.gg/events/'+target.ev,teams:teams},scheduled,bracket.pro,true,io.history(periods,target));
  // Teams in the bracket that aren't ready yet keep their own block if they already have one (NewAmStructure.gs).
  report.reserved=bracket.am.filter(function(t){return !teams.some(function(x){return x.bpTeamId===t.id;});}).map(function(t){return t.name;});
  return report;
}
