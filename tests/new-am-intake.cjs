const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({console,statsKey_:s=>String(s||'').toLowerCase()});
for(const f of ['NewAm','NewAmDiscovery','NewAmQualification','NewAmStructure','NewAmRegistration'])vm.runInContext(fs.readFileSync('feed/'+f+'.gs','utf8'),c);
const names=Array.from({length:12},(_,i)=>'Pro '+i),ams=Array.from({length:4},(_,i)=>'AM '+i);
const html='<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{blocks:[{cdlContainerBlockList:{items:[{key:'2027',blocks:[{tabs:{tabs:[{title:'Regular Season',blocks:[{cdlProStandings:{standings:names.map(name=>({teamCard:{name}}))}}]}]}}]}]}}]}}})+'</script>';
const pro=c.newAmOfficialPros_(html),target={id:'future-am',ev:'1250',start:'2027-04-01',end:'2027-04-03',status:'Active'};
const matches=names.concat(ams).map((name,i)=>({event_id:1250,team_1_id:i+1,team1:{name},team_2_id:1,team2:{name:names[0]}}));
const bracket=c.newAmBracketTeams_(target,matches,pro);
assert.equal(bracket.pro.length,12);assert.equal(bracket.am.length,4);
assert.throws(()=>c.newAmBracketTeams_(target,matches.slice(0,-1),pro),/Awaiting/);
const official='<h2>FUTURE PRO-AM</h2>'+ams.map(n=>'<div>'+n+'</div>').join('')+'<h2>Other event</h2>';
assert.equal(c.newAmCdlBracketProof_(official,'FUTURE PRO-AM',bracket.am),true);
assert.throws(()=>c.newAmCdlBracketProof_('<h2>FUTURE PRO-AM</h2><h2>Wrong tournament</h2>'+official.split('</h2>')[1],'FUTURE PRO-AM',bracket.am),/does not confirm/);
const rosterHtml='<img alt="AM 0 logo" src="https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/object/public/teams/am.png"><h1>AM 0</h1>'+[1,2,3,4].map(i=>'<a href="/players/'+(100+i)+'/Player'+i+'">Player'+i+'</a>').join('')+'<p>Last 5 Matches</p><a href="/players/999/Old">Old player</a>';
const team=c.newAmBpActiveRoster_(rosterHtml,bracket.am[0]);assert.equal(team.players.length,4);assert.equal(team.players[0].bpPlayerId,'101');assert.ok(team.logoUrl);
assert.throws(()=>c.newAmBpActiveRoster_(rosterHtml.replace('/players/104/Player4','/players/Player4'),bracket.am[0]),/stable player/);
const route={eventId:'1250',cdlUrl:'https://callofdutyleague.com/en-us/schedule?stage=major-3&tab=proam',heading:'FUTURE PRO-AM',placeholders:['A','B','C','D']};
const routes={'future-am':route};
assert.equal(c.newAmRoute_(target,routes),route);
assert.equal(c.newAmScheduledTarget_([target],routes,'2027-03-15').id,'future-am');
assert.equal(c.newAmScheduledTarget_([target],routes,'2027-02-01'),null);
assert.equal(c.newAmScheduledTarget_([{...target,status:'Final'}],routes,'2027-03-15'),null);
assert.throws(()=>c.newAmRoute_({...target,ev:'1251'},routes),/Unverified/);
console.log('PASS official pro classification, target bracket/active roster verification, future event routing, pre-event selection and fail-closed source guards (synthetic HTML)');
// Actual visible Huntsmen team page markup observed Dec 17, 2026.
const observed='<img alt="Huntsmen logo" src="https://wsrv.nl/?url=https%3A%2F%2Fdfpiiufxcciujugzjvgx.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2Fteams%2FTeam%2520Logos%2FOpen%2FHuntsmenlogo_square.webp&w=256&n=-1"><h1>HUNTSMEN</h1><a href="/players/656/Mince">Mince</a><a href="/players/98/Purj">Purj</a><a href="/players/250/Swooty">Swooty</a><a href="/players/705/Tkay">Tkay</a><p>Last 5 Matches</p>';
const real=c.newAmBpActiveRoster_(observed,{id:'744',name:'Huntsmen'});
assert.deepEqual(Array.from(real.players,p=>p.bpPlayerId).sort(),['250','656','705','98']);
assert.match(real.logoUrl,/Team%20Logos\/Open\/Huntsmenlogo_square\.webp$/);
assert.equal(c.newAmDirectLogo_('https://wsrv.nl/?url=https%3A%2F%2Fevil.test%2Flogo.png'),null);
console.log('PASS captured live Huntsmen visible roster links and direct logo extraction');
// Existing scheduler orchestration, not a live trigger or native write.
const state=new Map(),lock={tryLock:()=>true,releaseLock(){}};
const fakeSheet={getId:()=> 'isolated-copy'},roster=Array.from({length:16},(_,i)=>({player:'P'+i,period:target.id}));
let sourceCalls=0,installs=0,registrations=0,publishes=0,layoutReady=false,rows=[];
c.PropertiesService={getScriptProperties:()=>({getProperty:k=>state.get(k),setProperty:(k,v)=>state.set(k,v)})};
c.Utilities={formatDate:()=> '2027-03-15'};c.PERIOD_TZ='America/New_York';
c.seasonPeriods_=()=>[target];c.LockService={getUserLock:()=>lock,getScriptLock:()=>lock};
c.SpreadsheetApp={openById:()=>fakeSheet};
const realAutomatic=c.newAmAutomaticQualification_;
c.newAmAutomaticQualification_=()=>{sourceCalls++;return {period:target.id,roster,candidates:[roster[0]],teams:[]};};
c.movesCtx_=()=>({ss:fakeSheet,rows,phase:{kind:'fa',firstKnown:true,lockAt:new Date('2027-04-01T19:00:00Z')}});
c.newAmLayoutProof_=()=>layoutReady?null:'missing';
c.newAmInstallStructure_=()=>{installs++;layoutReady=true;return {status:'STAGING_LAYOUT_INSTALLED'};};
c.newAmRegisterBatch_=(_,es)=>{if(rows.length)return {requests:0,results:[]};registrations++;rows=[{id:'N-1',add:es[0].player,status:'AM open'}];return {requests:3,results:[{ok:true}]};};
c.newAmPublish_=()=>publishes++;
state.set('NEW_AM_EVENT_ROUTES',JSON.stringify(routes));state.set('SHEET_ID','isolated-copy');
c.newAmDiscoveryTick_();assert.equal(sourceCalls,0);
state.set('NEW_AM_DISCOVERY_ENABLED','true');assert.throws(()=>c.newAmDiscoveryTick_(),/structural installation disabled/);assert.equal(installs,0);
state.delete('newAm:lastDiscovery:'+target.id);state.set('NEW_AM_STRUCTURE_ENABLED','true');
c.newAmDiscoveryTick_();assert.equal(installs,1);assert.equal(registrations,1);assert.equal(publishes,1);
state.delete('newAm:lastDiscovery:'+target.id);c.newAmDiscoveryTick_();assert.equal(installs,1);assert.equal(registrations,1);
state.delete('newAm:lastDiscovery:'+target.id);state.set('newAm:structureUnconfirmed:isolated-copy:'+target.id,'true');
assert.throws(()=>c.newAmDiscoveryTick_(),/reconciliation/);assert.equal(registrations,1);
console.log('PASS scheduler opt-in, pre-event structural install, registration, idempotent retry and unreconciled-write guard');
// Exercise the real source pipeline, not a prebuilt qualification report.
// Four published teams, no played maps; historical identities from the
// verified Kickoff audit mixed with synthetic first-appearance players.
{
 c.newAmAutomaticQualification_=realAutomatic;
 const historical={player:'Purj',id:'98'}, rosterNames=ams.map((_,i)=>Array.from({length:4},(_,j)=>i===0&&j===0?historical.player:'Synthetic'+i+j));
 const rosterIds=ams.map((_,i)=>Array.from({length:4},(_,j)=>i===0&&j===0?historical.id:String(90000+i*4+j)));
 const history={complete:true,ids:{98:true},tags:{purj:true},byTag:{purj:'98'},byId:{98:{purj:true}}};
 let warmed=0,rosterReads=0,fixtureMatches=matches.slice(0,-1),officialHtml=official;
 const adapters={schedule:()=>fixtureMatches,history:()=>{warmed++;return history;},html:url=>{
   if(url.endsWith('/standings'))return html;
   if(url===route.cdlUrl)return officialHtml;
   const i=Number(url.split('/').pop())-13;assert.ok(i>=0&&i<4);rosterReads++;
   return '<img alt="'+ams[i]+' logo" src="https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/object/public/teams/am'+i+'.png"><h1>'+ams[i]+'</h1>'+rosterNames[i].map((n,j)=>'<a href="/players/'+rosterIds[i][j]+'/'+n+'">'+n+'</a>').join('')+'<p>Last 5 Matches</p>';
 }};
 assert.throws(()=>c.newAmAutomaticQualification_([],target,route,adapters),/Awaiting/);
 assert.equal(warmed,1);assert.equal(rosterReads,0);
 fixtureMatches=matches;
 let result=c.newAmAutomaticQualification_([],target,route,adapters);
 assert.equal(result.roster.length,16);assert.equal(result.candidates.length,15);
 assert.equal(result.roster.find(p=>p.player==='Purj').returning,true);
 assert.equal(result.candidates.some(p=>p.player==='Purj'),false);
 assert.equal(rosterReads,4);
 // Actual orchestration with real source adapters, simulated native writer.
 rows=[];layoutReady=false;installs=0;registrations=0;publishes=0;
 c.newAmAutomaticQualification_=((real)=>function(p,t,r){return real(p,t,r,adapters)})(c.newAmAutomaticQualification_);
 state.delete('newAm:structureUnconfirmed:isolated-copy:'+target.id);
 state.delete('newAm:lastDiscovery:'+target.id);
 c.newAmRegisterBatch_=(_,es)=>{assert.equal(es.length,15);assert.ok(es.every(p=>p.priorAppearances===0));if(rows.length)return{requests:0};rows=es.map((e,i)=>({id:'N-'+i,add:e.player,status:'AM open'}));registrations++;return{requests:45};};
 c.newAmDiscoveryTick_();assert.equal(installs,1);assert.equal(registrations,1);assert.equal(rows.length,15);
 state.delete('newAm:lastDiscovery:'+target.id);c.newAmDiscoveryTick_();assert.equal(registrations,1);
 officialHtml='<h2>OTHER EVENT</h2>'+ams.join(' ');
 state.delete('newAm:lastDiscovery:'+target.id);
 assert.throws(()=>c.newAmDiscoveryTick_(),/target bracket/);assert.equal(registrations,1);
 console.log('PASS pre-match automatic source-to-scheduler run, mixed historical/synthetic roster, 15 fresh waivers, returning exclusion, repeat poll and missing CDL bracket');
}
