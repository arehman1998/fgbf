const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({console,statsKey_:s=>String(s||'').toLowerCase()});
for(const file of ['NewAm','NewAmDiscovery','NewAmQualification'])vm.runInContext(fs.readFileSync('feed/'+file+'.gs','utf8'),c);
const target={id:'min1.2',ev:'1246'};
const rosters=[
 ['Huntsmen','Purj','Swooty','Mince','Tkay'],
 ['Gentle Pink','Manny','KB','Ruper','Prodahh'],
 ['OMiT Brooklyn','Lunarz','Gio','IconZ','Nate'],
 ['Gentle Green','DiamondCon','Gwinn','Flames','Craze']
];
// Historical display names, synthetic IDs: no claims, registration or network calls.
const manifest={period:target.id,eventId:target.ev,reviewed:true,reviewer:'fixture',
 qualificationUrl:'https://callofdutyleague.com/en-us/news/2027-call-of-duty-challengers-season-announcement',
 teams:rosters.map(([team,...names],i)=>({team,bpTeamId:String(800+i),rosterUrl:'https://breakingpoint.gg/teams/'+(800+i),
 players:names.map((player,j)=>({player,bpPlayerId:String(1000+i*4+j),identityUrl:'https://breakingpoint.gg/players/'+(1000+i*4+j)}))}))};
const schedule=manifest.teams.map(t=>({event_id:1246,team_1_id:t.bpTeamId,team1:{name:t.team},team_2_id:26,team2:{name:'Pro'}}));
let history={complete:true,ids:{},tags:{}};
assert.equal(c.newAmReviewedCandidates_(manifest,target,schedule,history).length,16);
history={complete:true,ids:Object.fromEntries(manifest.teams.flatMap(t=>t.players.map(p=>[p.bpPlayerId,true]))),tags:{}};
assert.equal(c.newAmReviewedCandidates_(manifest,target,schedule,history).length,0);
assert.equal(c.newAmReviewedCandidates_(manifest,target,schedule,history,true).filter(p=>p.returning).length,16);
assert.throws(()=>c.newAmReviewedCandidates_(manifest,target,schedule.slice(1),history),/bracket/);
const first=manifest.teams[0].players[0], k=c.newAmKey_(first.player);
assert.throws(()=>c.newAmReviewedCandidates_(manifest,target,schedule,{...history,byTag:{[k]:'99999'}}),/tag\/ID conflict/);
const wrong=structuredClone(manifest);wrong.teams[0].players[0].identityUrl='https://breakingpoint.gg/players/99999';
assert.throws(()=>c.newAmReviewedCandidates_(wrong,target,schedule,history),/identity/);
assert.throws(()=>c.newAmReviewedCandidates_(manifest,target,schedule,{...history,complete:false}),/history/);
assert.throws(()=>c.newAmReviewedCandidates_({...manifest,reviewed:false},target,schedule,history),/reviewed/);
assert.throws(()=>c.newAmReviewedCandidates_({...manifest,qualificationUrl:'https://faceit.com/foo'},target,schedule,history),/reviewed/);
console.log('PASS sixteen historical AM names, returning-player exclusion, bracket, proof and incomplete-history guards (synthetic identities)');
const html='<div>Challengers Cup #5 - NA</div><p>Minor I Qualifier (NA only)</p><p>Challengers Elite Qualifier #1 - EU</p><p>Challengers Open #1</p><script>Challengers Cup #999</script>';
assert.deepEqual(Array.from(c.newAmCdlScheduleLeads_(html),x=>x.type),['cup','minor-qualifier','elite','open']);
assert.throws(()=>c.newAmCdlScheduleLeads_('<html>Access denied</html>'),/No recognizable/);
let requests=0;
const report=c.newAmPrimarySourceReport_(()=>{requests++;return {getResponseCode:()=>requests===2?503:200,getContentText:()=>html};});
assert.equal(requests,3);assert.equal(report.status,'REVIEW_LEADS');assert.equal(report.sources[1].status,'UNAVAILABLE');assert.equal(report.qualificationVerified,false);
console.log('PASS CDL public schedule discovery, four competition categories, bounded sources, partial outage and no schedule-based qualifications');

const jsonOnly='<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{schedule:[{heading:'Minor I Qualifier (NA only)'},{title:'Challengers Cup #5 - NA'}]}}})+'</script>';
assert.deepEqual(Array.from(c.newAmCdlScheduleLeads_(jsonOnly),x=>x.type).sort(),['cup','minor-qualifier']);
assert.throws(()=>c.newAmCdlScheduleLeads_('<script>Challengers Cup #999</script>'),/No recognizable/);
console.log('PASS bounded official Next.js data schedule leads; arbitrary scripts ignored');
