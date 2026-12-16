const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8');
const c={console};
for(const f of ['Lineups','Trades','Moves']) vm.runInNewContext(read('feed/'+f+'.gs'),c);
let locked=0;
c.checkPin_=()=>null;
c.LockService={getUserLock:()=>({tryLock(ms){assert.equal(ms,1500);locked++;return false;}})};
c.SpreadsheetApp={openById:()=>({getSheetByName:()=>({})})};
for(const action of ['moves_claim','trade_veto','trade_accept','save']){
  const f=action==='save'?c.handleLineup:action.startsWith('moves')?c.handleMoves:c.handleTrade;
  assert.match(f({action,team:'ar'}).error,/Nothing submitted/);
}
assert.equal(locked,4);
const grid=[['','AR','Avg 2.0']], players=['A','B','C','D','E','F'];
players.forEach(n=>grid.push(['',n]));
grid[1][17]='Free';grid[1][20]='Wait';
c.OWNER_NAMES={ar:'AR'}; c.movesPhase_=()=>({kind:'fa',periodId:'p'});
c.PropertiesService={getScriptProperties:()=>({getProperty:()=>1})};
let calls=0;
c.Sheets={Spreadsheets:{Values:{batchGet(id,opt){
  calls++;assert.equal(opt.ranges.length,6);
  return {valueRanges:[grid,[['W1','','AR','p',1,'Free','A','Pending'],[]],[['Team','Waiver'],['AR',1]],
    [['A',20],['Free',12]],[[],['Pro']],[['Free','SMG']]].map(values=>({values}))};
}}}};
const view=c.handleMoves({action:'moves_load',team:'ar'}).view;
assert.equal(calls,1);assert.deepEqual([...view.roster],players);assert.equal(view.claims.length,1);
assert.equal(view.available.length,2);assert.equal(view.available[0].avg,'12.00');
assert.equal(view.available[1].onWaivers,true);assert.equal(view.waiverSpot,1);
const app=read('js/app.js');
const b={owner:{ready:true,pin:'mock'},C:{lineupUrl:'mock'},TR:{team:'ar'},route(){},AbortController,setTimeout,clearTimeout};
vm.runInNewContext(app.slice(app.indexOf('  const unknownWrite'),app.indexOf('  async function lineupCall'))+
 app.slice(app.indexOf('  async function tradeCall'),app.indexOf('  document.addEventListener',app.indexOf('  async function tradeCall'))),b);
(async()=>{
 let sends=0,finish;
 b.fetch=()=>{sends++;return new Promise(resolve=>finish=r=>resolve({ok:true,json:async()=>r}));};
 const req={action:'trade_propose'}, first=b.tradeCall(req);
 await b.tradeCall(req);assert.equal(sends,1);assert.equal(b.TR.busy,true);
 finish({ok:true});await first;assert.equal(b.TR.err,true);assert.match(b.TR.msg,/No confirmation/);
 const next=b.tradeCall(req);finish({ok:true,msg:'Offer T1 sent',view:{offers:[]}});await next;
 assert.match(b.TR.msg,/T1 sent.*Confirmed/);assert.equal(b.TR.busy,false);
 const vote=b.tradeCall({action:'trade_veto',id:'T1'});finish({ok:true,vote:{id:'T2',vetoes:1}});await vote;
 assert.equal(b.TR.err,true);
 console.log('PASS lock contention, batched moves, double submit, missing and mismatched receipts');
})().catch(e=>{console.error(e);process.exitCode=1;});
