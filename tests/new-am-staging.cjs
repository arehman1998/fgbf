const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({console,statsKey_:s=>String(s||'').toLowerCase()});
for(const f of ['NewAm','NewAmDiscovery','NewAmStaging'])vm.runInContext(fs.readFileSync('feed/'+f+'.gs','utf8'),c);
let next=90000;
const states={}, matches=Array.from(c.AM_KICKOFF_MATCHES,(f,i)=>{
  const team=800+i;
  const m={id:Number(f.id),event_id:1245,team_1_id:team,team_2_id:26,team1:{name:f.team},team2:{name:'Pro'},team_1_score:0,team_2_score:3};
  const players=Object.entries(f.players).map(([name,id])=>({player_tag:name==='Prodahh'?'Prodah':name,player_id:Number(id||next++),team_id:team,kills:5,deaths:5}));
  const pro=Array.from({length:4},(_,j)=>({player_tag:'Pro'+j,player_id:10000+j,team_id:26,kills:5,deaths:5}));
  states[m.id]={id:m.id,team_1_id:team,team_2_id:26,games:[1,2,3].map(n=>({game_num:n,winner_id:26,player_stats:players.concat(pro)}))};
  return m;
});
const report=c.newAmKickoffAudit_(matches,m=>states[m.id]);
assert.equal(report.identities.length,16);
assert.equal(report.history.complete,false); // not an exhaustive season-history proof
assert.equal(report.history.ids['656'],true);
assert.equal(report.history.tags.prodahh,true);
assert.equal(report.identities.find(p=>p.player==='Prodahh').sourceTag,'Prodah');
assert.throws(()=>c.newAmKickoffAudit_(matches.slice(1),m=>states[m.id]),/Missing/);
const state=states[358237];state.games[0].player_stats[0].player_id=123;
assert.throws(()=>c.newAmKickoffAudit_(matches,m=>states[m.id]),/identity mismatch/);
let id='16wbxrZbeQEJnjivgmYhmzOSRuZexzwawpEf-R5X0Wps';
c.PropertiesService={getScriptProperties:()=>({getProperty:()=>id})};
c.SpreadsheetApp={openById:()=>({})};
assert.throws(()=>c.newAmStagingWorkbook_(),/production ID is forbidden/);
id='copied-workbook';assert.ok(c.newAmStagingWorkbook_());
console.log('PASS real Kickoff match IDs and known player IDs, alias, tampered/incomplete evidence, production staging guard (remaining IDs simulated)');
