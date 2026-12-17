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
assert.throws(()=>c.newAmReviewedCandidates_(manifest,target,schedule.slice(1),history),/bracket/);
assert.throws(()=>c.newAmReviewedCandidates_(manifest,target,schedule,{...history,complete:false}),/history/);
assert.throws(()=>c.newAmReviewedCandidates_({...manifest,reviewed:false},target,schedule,history),/reviewed/);
assert.throws(()=>c.newAmReviewedCandidates_({...manifest,qualificationUrl:'https://faceit.com/foo'},target,schedule,history),/reviewed/);
console.log('PASS sixteen historical AM names, returning-player exclusion, bracket, proof and incomplete-history guards (synthetic identities)');
