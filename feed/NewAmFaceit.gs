/**
 * Official FACEIT Data API intake (#146). Read-only, independently opt-in.
 * A finished qualifier is qualification evidence, not proof of a current CDL
 * roster or cross-platform player identity. Never feeds unverified data to Moves.
 * Docs: https://docs.faceit.com/api/data/
 */
var AM_FACEIT_SEED = '628a5c1e-9af4-4499-918a-2c0e5e6abb0e'; // official Activision NA Cup 4 day 2
var AM_FACEIT_SEASON_START = Date.UTC(2026,10,1)/1000;
function newAmFaceitClient_(key,fetcher) {
  if (!key) throw Error('FACEIT_API_KEY missing (server-side key required)');
  var calls=0;
  return function(path,query) {
    if (++calls>16) throw Error('FACEIT request budget reached');
    if (!/^\/(championships|organizers)\/[a-zA-Z0-9-]+(?:\/(championships|tournaments|results|subscriptions))?$/.test(path))
      throw Error('Unexpected FACEIT API path');
    var qs=Object.keys(query||{}).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(query[k]);}).join('&');
    var res=fetcher('https://open.faceit.com/data/v4'+path+(qs?'?'+qs:''),{
      headers:{Authorization:'Bearer '+key},muteHttpExceptions:true,followRedirects:false});
    if(res.getResponseCode()!==200) throw Error('FACEIT HTTP '+res.getResponseCode());
    return JSON.parse(res.getContentText());
  };
}
function newAmFaceitPages_(get,path,limit,maxPages,query) {
  var out=[];
  for(var page=0;page<maxPages;page++) {
    var offset=page*limit, res=get(path,Object.assign({},query||{},{offset:offset,limit:limit}));
    if(!res || !Array.isArray(res.items) || res.items.length>limit) throw Error('Invalid FACEIT page');
    out=out.concat(res.items);
    if(res.items.length<limit) return out;
  }
  throw Error('FACEIT page limit reached; refusing incomplete results');
}
function newAmFaceitType_(name) {
  name=String(name||'');
  if(!/call of duty/i.test(name)) return null;
  if(/minor\b.*qualif|qualif.*\bminor/i.test(name)) return 'minor-qualifier';
  if(/challengers.*cup/i.test(name)) return 'cup';
  if(/elite/i.test(name)) return 'elite';
  if(/\bopen\b/i.test(name)) return 'open';
  return null;
}
function newAmFaceitSeed_(get) {
  var d=get('/championships/'+AM_FACEIT_SEED,{});
  if(!d || d.championship_id!==AM_FACEIT_SEED || !d.organizer_id || !d.game_id ||
      !/call of duty.*challengers cup 4 day 2/i.test(d.name||''))
    throw Error('Official Activision seed championship could not be validated');
  return {organizer:d.organizer_id,game:d.game_id};
}
// Select only result groups wholly inside the four qualifying positions.
// Ties spanning fourth/fifth, duplicates or missing ranks cannot qualify.
function newAmFaceitTopFour_(groups) {
  var ids={}, names={}, ranks={}, out=[];
  groups.forEach(function(g){
    var b=g.bounds||{}, left=b.left,right=b.right;
    if(!Number.isInteger(left)||!Number.isInteger(right)||left<1||right<left)
      throw Error('Invalid FACEIT placement bounds');
    if(left>4) return;
    if(right>4 || !Array.isArray(g.placements) || g.placements.length!==right-left+1)
      throw Error('Unresolved top-four placement');
    for(var i=left;i<=right;i++){if(ranks[i]) throw Error('Duplicate placement');ranks[i]=true;}
    g.placements.forEach(function(p){
      var name=String(p.name||'').trim(), k=name.toLowerCase();
      if(!p.id || !name || ids[p.id] || names[k] || String(p.type).toLowerCase()!=='team')
        throw Error('Unverified FACEIT result team');
      ids[p.id]=true;names[k]=true;out.push({id:p.id,name:name,from:left,to:right});
    });
  });
  if(out.length!==4 || [1,2,3,4].some(function(x){return !ranks[x];})) throw Error('Four confirmed qualifiers unavailable');
  return out;
}
// Subscription's roster (not all organization members or substitutes) is the
// tournament entry. Keep FACEIT IDs separate from BP IDs and canonical tags.
function newAmFaceitRosters_(teams,subscriptions) {
  var players={}, teamNames={};
  return teams.map(function(t){
    var matches=subscriptions.filter(function(s){return s.team && s.team.team_id===t.id;});
    if(matches.length!==1) throw Error('Missing or ambiguous qualifier subscription');
    var s=matches[0], team=s.team, roster=s.roster;
    if(!Array.isArray(roster)||roster.length!==4||!Array.isArray(team.members)||
        !team.name || team.name.trim().toLowerCase()!==t.name.toLowerCase() || teamNames[team.name.toLowerCase()])
      throw Error('Unverified four-player qualifier roster');
    teamNames[team.name.toLowerCase()]=true;
    var members=roster.map(function(id){
      var found=team.members.filter(function(m){return m.user_id===id;});
      if(!id || players[id] || found.length!==1 || !found[0].nickname || (s.substitutes||[]).indexOf(id)>=0)
        throw Error('Unverified or duplicate roster identity');
      players[id]=true;return {faceitId:id,nickname:found[0].nickname};
    });
    return {faceitTeamId:t.id,team:t.name,players:members,avatar:team.avatar||null,placement:[t.from,t.to]};
  });
}
// Monitor published official competition inventory. Only a specifically matched
// official CDL Minor qualifier is actionable; avoid guessing based on titles.
// Date/type match is a candidate for commissioner review, not authority.
function newAmFaceitReport_(get,seed,periods,now,approved) {
  var raw=get('/organizers/'+seed.organizer+'/championships',{offset:0,limit:100,sort:'-createdAt',publishedOnly:true});
  if(!raw || !Array.isArray(raw.items)) throw Error('Invalid FACEIT competition inventory');
  var seen={}, competitions=[];
  raw.items.forEach(function(c){
    var type=newAmFaceitType_(c.name);
    if(!type || c.game_id!==seed.game || c.organizer_id!==seed.organizer ||
        !Number.isFinite(c.championship_start) || c.championship_start<AM_FACEIT_SEASON_START) return;
    if(!c.championship_id||seen[c.championship_id]) throw Error('Invalid FACEIT championship identity');
    seen[c.championship_id]=true;
    competitions.push({id:c.championship_id,name:c.name,type:type,start:new Date(c.championship_start*1000).toISOString(),status:c.status});
  });
  var upcoming=periods.filter(function(p){return p.end>=now.toISOString().slice(0,10);}).sort(function(a,b){return a.start.localeCompare(b.start);})[0];
  var report={status:'MONITORING',competitions:competitions,inventoryTruncated:raw.items.length===100,period:upcoming&&upcoming.id,qualified:[]};
  if(!upcoming) return report;
  var id=approved && approved[upcoming.id];
  // Official CDL's published Minor I qualifier dates: January 5–6, NA only.
  // Refuse to select one day of a split championship or an ambiguous bracket.
  if(!id && upcoming.ev==='1246' && upcoming.start==='2027-01-08') {
    var eligible=competitions.filter(function(c){
      return c.type==='minor-qualifier' && /\b(?:NA|North America)\b/i.test(c.name) &&
        /\bminor\s+(?:I|1)\b/i.test(c.name) && /^2027-01-0[56]T/.test(c.start);
    });
    if(eligible.length===1 && !/\bday\s*\d/i.test(eligible[0].name)) id=eligible[0].id;
    else if(eligible.length) {report.status='QUALIFIER_ID_REVIEW';return report;}
  }
  if(!id) return report;
  // Use the direct official championship endpoint even if inventory is truncated.
  var c=get('/championships/'+id,{});
  if(!c || c.championship_id!==id || c.organizer_id!==seed.organizer || c.game_id!==seed.game ||
       newAmFaceitType_(c.name)!=='minor-qualifier' || !Number.isFinite(c.championship_start) ||
       c.championship_start<AM_FACEIT_SEASON_START || c.championship_start*1000>=Date.parse(upcoming.start+'T00:00:00Z'))
    throw Error('Configured qualifier is not a verified official pre-event Minor qualifier');
  if(String(c.status).toLowerCase()!=='finished') {report.status='WAITING_FOR_FINAL_QUALIFIER';return report;}
  var path='/championships/'+id;
  var teams=newAmFaceitTopFour_(newAmFaceitPages_(get,path+'/results',20,3));
  var subscriptions=newAmFaceitPages_(get,path+'/subscriptions',10,4);
  report.qualified=newAmFaceitRosters_(teams,subscriptions);
  report.status='QUALIFIER_ROSTERS_FOUND';
  report.qualifierId=id;
  report.reason='Qualifier roster only: current CDL roster, cross-source identity, history and structural evidence still required';
  return report;
}
function newAmReadFaceit_(now,periods,useCache) {
  var props=PropertiesService.getScriptProperties(), key=props.getProperty('FACEIT_API_KEY');
  if(!key) return {status:'OPTIONAL_FACEIT_NOT_CONFIGURED',competitions:[],qualified:[]};
  var get=newAmFaceitClient_(key,function(url,opts){return UrlFetchApp.fetch(url,opts);});
  var cache=CacheService.getScriptCache(), hit=useCache&&cache.get('newAm:faceitSeed');
  var seed=hit?JSON.parse(hit):newAmFaceitSeed_(get);
  if(useCache&&!hit) cache.put('newAm:faceitSeed',JSON.stringify(seed),21600);
  var approved=JSON.parse(props.getProperty('NEW_AM_FACEIT_QUALIFIERS')||'{}');
  return newAmFaceitReport_(get,seed,periods,now,approved);
}
// Editor preview, no writes to workbook, waiver ledger, push or Discord.
function previewNewAmFaceit() {
  var report=newAmReadFaceit_(new Date(),seasonPeriods_(),false);
  console.log(JSON.stringify(report));return report;
}
// Existing scheduler only, throttle even on failure. No registrations from a
// FACEIT nickname, a Cup winner or a stale tournament roster.
function newAmFaceitMonitorTick_() {
  var props=PropertiesService.getScriptProperties();
  if(props.getProperty('NEW_AM_FACEIT_MONITOR_ENABLED')!=='true') return;
  var now=new Date(), k='newAm:faceitLast';
  if(+now-Number(props.getProperty(k)||0)<30*60000) return;
  props.setProperty(k,String(+now));
  try {
    var report=newAmReadFaceit_(now,seasonPeriods_(),true);
    console.log('FACEIT AM monitor: '+JSON.stringify(report));
  } catch(e) {console.error('FACEIT AM monitor blocked: '+e.message);}
}
