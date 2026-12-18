const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({console,statsKey_:s=>String(s||'').toLowerCase()});
for(const f of ['NewAm','NewAmDiscovery','NewAmStaging'])vm.runInContext(fs.readFileSync('feed/'+f+'.gs','utf8'),c);

const states={}, matches=Array.from(c.AM_KICKOFF_MATCHES,(f,i)=>{
  const team=800+i;
  const m={id:Number(f.id),event_id:1245,team_1_id:team,team_2_id:26,team1:{name:f.team},team2:{name:'Pro'},team_1_score:0,team_2_score:3};
  const players=Object.entries(f.players).map(([name,id])=>({player_tag:name==='Prodahh'?'Prodah':name,player_id:Number(id),team_id:team,kills:5,deaths:5}));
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
console.log('PASS real Kickoff match IDs and known player IDs, alias, tampered/incomplete evidence, production staging guard (all 16 profile IDs verified; match payloads simulated)');
// Test-only delivery plan: no live provider or actual secrets.
vm.runInContext(fs.readFileSync('feed/Push.gs','utf8'),c);
c.fmtEt_=d=>d.toISOString();
const cfg={NEW_AM_STAGE_NOTIFY_ENABLED:'true',NEW_AM_STAGE_DISCORD_WEBHOOK:'https://discord.com/api/webhooks/123/test-token',
 NEW_AM_STAGE_ONESIGNAL_APP_ID:'11111111-1111-1111-1111-111111111111',NEW_AM_STAGE_ONESIGNAL_REST_API_KEY:'test-key',
 NEW_AM_STAGE_SUBSCRIPTION_ID:'22222222-2222-2222-2222-222222222222',NEW_AM_STAGE_SITE_URL:'https://staging.example.test/fgbf/'};
const prop={getProperty:k=>cfg[k]}, clk=new Date('2027-01-06T18:00:00Z');
const deliveries=c.newAmStagingDeliveryPlan_(prop,clk,()=> 'test-id').payloads;
assert.equal(deliveries.length,2);
assert.ok(deliveries.every(x=>x.push.include_subscription_ids.length===1 && x.discord.allowed_mentions.parse.length===0));
assert.ok(deliveries.every(x=>x.push.url==='https://staging.example.test/fgbf/#moves'));
assert.match(deliveries[0].discord.content,/2027-01-08T18:00:00/);
cfg.ONESIGNAL_APP_ID=cfg.NEW_AM_STAGE_ONESIGNAL_APP_ID;
assert.throws(()=>c.newAmStagingDeliveryPlan_(prop,clk,()=> 'test-id'),/Separate test/);
delete cfg.ONESIGNAL_APP_ID;cfg.NEW_AM_STAGE_NOTIFY_ENABLED='false';
assert.throws(()=>c.newAmStagingDeliveryPlan_(prop,clk,()=> 'test-id'),/disabled/);
console.log('PASS isolated start/clear transport payloads, one test subscription, no pings, staged deep links and production guard');

cfg.NEW_AM_STAGE_NOTIFY_ENABLED='true';
delete cfg.NEW_AM_STAGE_DISCORD_WEBHOOK;
assert.equal(c.newAmStagingDeliveryPlan_(prop,clk,()=> 'test-id','push').payloads.length,2);
assert.throws(()=>c.newAmStagingDeliveryPlan_(prop,clk,()=> 'test-id'),/Separate test/);
cfg.NEW_AM_STAGE_DISCORD_WEBHOOK='https://discord.com/api/webhooks/123/test-token';
delete cfg.NEW_AM_STAGE_ONESIGNAL_REST_API_KEY;
assert.equal(c.newAmStagingDeliveryPlan_(prop,clk,()=> 'test-id','discord').payloads.length,2);
assert.throws(()=>c.newAmStagingDeliveryPlan_(prop,clk,()=> 'test-id','push'),/Separate test/);
console.log('PASS individually isolated provider testing, combined sender still fails closed');
