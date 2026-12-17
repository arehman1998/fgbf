/**
 * #146 source adapter. Deliberately separate from scoring's tolerant fetch.
 * Official CDL 2027 format: 12 pro teams, four AM qualifiers per Minor.
 * Verified BP event 1246 (Minor I) has these 12 pro-team IDs. The whitelist
 * is scoped to this event; do not infer classification for another event.
 * Match box scores prove participation, NOT pre-match roster membership.
 */
var AM_VERIFIED_PRO_IDS = {'1246':['26','63','1','1189','2','1176','27','4','743','62','12','3']};
function newAmStrictMatches_(events, status, fetchPage) {
  var out=[], seen={}, cursors={}, cursor=null;
  for(var i=0;i<20;i++) {
    var pg=fetchPage(events,status,cursor);
    if(!pg || !Array.isArray(pg.data)) throw Error('Breaking Point page unavailable');
    pg.data.forEach(function(m){
      if(!m || !m.id || !m.datetime || events.indexOf(String(m.event_id))<0 || seen[m.id])
        throw Error('Unexpected or duplicated Breaking Point match');
      seen[m.id]=true;out.push(m);
    });
    if(!pg.nextCursor) return out;
    var k=JSON.stringify(pg.nextCursor);
    if(!pg.data.length || cursors[k]) throw Error('Invalid Breaking Point pagination');
    cursors[k]=true;cursor=pg.nextCursor;
  }
  throw Error('Breaking Point history page limit reached');
}
function newAmBpPage_(events,status,cursor) {
  var q={seasonId:2027,status:status,cdlOnly:false,teamIds:[],eventIds:events.map(Number),pageSize:100,slug:'cod'};
  if(cursor) q.cursor=cursor;
  var res=UrlFetchApp.fetch('https://breakingpoint.gg/api/trpc/cached.matches.fetchMatchesPage?batch=1&input='+encodeURIComponent(JSON.stringify({'0':{json:q}})),{muteHttpExceptions:true});
  if(res.getResponseCode()!==200) return null;
  return (((JSON.parse(res.getContentText())[0]||{}).result||{}).data||{}).json||null;
}
// Require every completed map, unique participants and the original IDs.
function newAmMapRoster_(state,g) {
  var teams=[String(state.team_1_id),String(state.team_2_id)], players=(g.player_stats||[]).filter(function(p){return !p.deleted_at;});
  if(!g.winner_id || teams.indexOf(String(g.winner_id))<0 || players.length!==8) return null;
  var out={}, tags={}, ids={};
  teams.forEach(function(t){out[t]=[];});
  for(var i=0;i<players.length;i++) {
    var p=players[i], t=String(p.team_id), k=newAmKey_(p.player_tag);
    if(!out[t] || !k || !p.player_id || tags[k] || ids[p.player_id] || p.kills==null || p.deaths==null) return null;
    tags[k]=true;ids[p.player_id]=true;out[t].push({name:p.player_tag,id:String(p.player_id)});
  }
  return teams.every(function(t){return out[t].length===4;})?out:null;
}
function newAmMatchRosters_(m,state,complete) {
  if(!state || String(state.id)!==String(m.id) || !Array.isArray(state.games) ||
    String(state.team_1_id)!==String(m.team_1_id) || String(state.team_2_id)!==String(m.team_2_id)) return null;
  var played=state.games.filter(function(g){return g.winner_id!=null;});
  if(complete && (!Number.isInteger(m.team_1_score) || !Number.isInteger(m.team_2_score) ||
    played.length!==m.team_1_score+m.team_2_score || played.length<3)) return null;
  var maps=[],nums={};
  for(var i=0;i<played.length;i++) {
    var g=played[i], roster=newAmMapRoster_(state,g);
    if(!roster || !g.game_num || nums[g.game_num]) return null;
    nums[g.game_num]=true; maps.push(roster);
  }
  return maps;
}
function newAmSourceReport_(periods,target,now,page,match) {
  var pro=AM_VERIFIED_PRO_IDS[String(target.ev)];
  if(!pro) return {status:'BLOCKED',reason:'No verified CDL pro-team classification for this event',candidates:[]};
  var prior=periods.filter(function(p){return p.id!==target.id && p.start<target.start;});
  var events=periodEventIds_(prior.concat([target])).map(String);
  var completed=newAmStrictMatches_(events,'completed',page), live=newAmStrictMatches_([String(target.ev)],'upcoming_live',page);
  var history={}, tags={}, candidates={}, current=[], priorCount=0;
  completed.forEach(function(m){
    var pid=periodForMatch_(periods,m.event_id,m.datetime);
    if(pid===target.id) current.push(m);
    else if(prior.some(function(p){return p.id===pid;})) {
      var maps=match(m,true);
      if(!maps || !maps.length) throw Error('Incomplete historical box score '+m.id);
      priorCount++;
      maps.forEach(function(r){Object.keys(r).forEach(function(t){r[t].forEach(function(p){history[p.id]=true;tags[newAmKey_(p.name)]=true;});});});
    }
  });
  if(prior.length && !priorCount) throw Error('No earlier fantasy appearances returned');
  if(prior.some(function(p){return !completed.some(function(m){return periodForMatch_(periods,m.event_id,m.datetime)===p.id;});}))
    throw Error('At least one previous fantasy period lacks completed matches');
  var seen={};current.forEach(function(m){seen[m.id]=true;});
  live.forEach(function(m){if(!seen[m.id] && new Date(m.datetime)<=now && periodForMatch_(periods,m.event_id,m.datetime)===target.id) current.push(m);});
  current.sort(function(a,b){return new Date(a.datetime)-new Date(b.datetime);});
  current.forEach(function(m){
    var maps=match(m,seen[m.id]===true);
    if(!maps) throw Error('Incomplete current box score '+m.id);
    maps.forEach(function(r){
      Object.keys(r).forEach(function(t){
        if(pro.indexOf(t)>=0) return;
        var team=String(((String(m.team_1_id)===t?m.team1:m.team2)||{}).name||'').trim();
        if(!team) throw Error('Missing team name');
        if(pro.indexOf(String(m.team_1_id))<0 && pro.indexOf(String(m.team_2_id))<0) {
          // AM-only match is permitted only inside the verified pro-am event,
          // not a Challenger qualifier or unrelated tournament.
          if(String(m.event_id)!==String(target.ev)) throw Error('Unverified event');
        }
        r[t].forEach(function(p){
          if(history[p.id] || tags[newAmKey_(p.name)]) return;
          if(candidates[p.id] && candidates[p.id].team!==team) throw Error('Player team changed within event');
          candidates[p.id]={player:p.name,playerId:p.id,team:team,period:target.id,qualificationVerified:true,
            activeRosterVerified:true,classification:'AM',seasonHistoryComplete:true,priorAppearances:0,layoutVerified:false,
            source:'Breaking Point played map',matchId:String(m.id)};
        });
      });
    });
  });
  return {status:current.length?'PLAYED_MAP_EVIDENCE':'WAITING_FOR_PUBLISHED_ROSTER',period:target.id,priorMatches:priorCount,
    candidates:Object.keys(candidates).map(function(k){return candidates[k];}),
    reason:'Played maps prove appearance only; no verified pre-match roster endpoint'};
}
function newAmReadSource_(periods,target,now) {
  var cache=CacheService.getScriptCache(), calls=0;
  return newAmSourceReport_(periods,target,now,newAmBpPage_,function(m,done){
    var key='newAm:maps:'+m.id+':'+m.team_1_score+':'+m.team_2_score, hit=done && cache.get(key);
    if(hit) return JSON.parse(hit);
    if(++calls>12) throw Error('Discovery fetch budget reached; cached prior matches retained for next run');
    var r=newAmMatchRosters_(m,sndMatchState_(m.id),done);
    if(done && r) cache.put(key,JSON.stringify(r),21600);
    return r;
  });
}
function previewNewAmDiscovery() {
  var periods=seasonPeriods_(),now=new Date(),w=periodWindows_(periods,cachedBp_()).filter(function(x){return x.to>now;})[0];
  var target=w && periods.filter(function(p){return p.id===w.periodId;})[0], report;
  try {report=target?newAmReadSource_(periods,target,now):{status:'BLOCKED',reason:'No upcoming period'};}
  catch(e){report={status:'BLOCKED',reason:String(e.message)};}
  console.log(JSON.stringify(report));return report;
}
