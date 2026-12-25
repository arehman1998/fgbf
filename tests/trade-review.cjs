// Run from repository root. No external services.
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const props=new Map(), sent=[], batches=[], privateWrites=[];
const sheet=id=>({getSheetId:()=>id,getLastRow:()=>2,getRange:()=>({
  getFormula:()=>'',getDisplayValues:()=>[['AR','Spart'],['Huq','Mamba']],setValues:()=>{}
})});
const ss={getId:()=>1,getSheetByName:name=>sheet(name)};
const c={OWNER_NAMES:{ar:'AR',huq:'Huq'},SITE_URL:'https://example.org/',SUBMISSIONS_TAB:'subs',
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
  Sheets:{Spreadsheets:{batchUpdate:b=>batches.push(b.requests)}},
  readRosters_:()=>({ar:[{row:2,col:2,name:'Spart'}],huq:[{row:3,col:6,name:'Mamba'}]}),
  Utilities:{formatDate:d=>d.toISOString()},LINEUP_FILES:{ar:'a',huq:'b'},
  SpreadsheetApp:{flush(){},openById:id=>({getSheetByName:()=>({getRange:()=>({
    getDisplayValues:()=>[[id==='a'?'Spart':'Mamba']],setValue:x=>privateWrites.push(x)
  })})})},snapDrop_(){},CacheService:{getScriptCache:()=>({remove(){}})}};
vm.runInNewContext(fs.readFileSync('feed/Trades.gs','utf8'),c);
c.amPlayers_=()=>({});
const t={id:'T-test',row:2,status:'Under review',accepted:'yes',ends:new Date(1000),from:'ar',to:'huq',give:['Spart'],get:['Mamba'],vetoes:0};
const ctx={ss,tab:sheet('trades'),now:new Date(500),window:{open:true,known:true},rows:[t],
  rosters:{ar:['Spart'],huq:['Mamba']},rosterOf:k=>ctx.rosters[k]};
c.post_=()=>{throw Error('offline')};
assert.equal(c.announceReview_(t),false);
c.post_=(m,p)=>sent.push([m,p]);
c.announceReview_(t); c.announceReview_(t);
assert.equal(sent.length,1);assert.equal(sent[0][1],true);assert.match(sent[0][0],/Spart.*Huq.*Mamba/);
c.settleTrades_(ctx);ctx.now=new Date(2000);ctx.window.open=false;c.settleTrades_(ctx);
assert.equal(batches.length,0);
ctx.window.open=true;
const veto={...t,vetoes:4,id:'blocked'};
c.settleTrades_({...ctx,rows:[veto]});assert.equal(veto.status,'Vetoed');assert.equal(batches.length,0);
const commit=c.Sheets.Spreadsheets.batchUpdate;
c.Sheets.Spreadsheets.batchUpdate=()=>{throw Error('batch failed')};
assert.throws(()=>c.settleTrades_(ctx),/batch failed/);assert.equal(t.status,'Under review');assert.equal(privateWrites.length,0);
c.Sheets.Spreadsheets.batchUpdate=commit;
const originalCtx=c.tradeCtx_, originalSnap=c.tradeSnapPut_;
c.tradeCtx_=()=>ctx;c.tradeSnapPut_=()=>{};
c.tradeTick_();const sentOnce=sent.length;c.tradeTick_();
assert.equal(sent.length,sentOnce);
c.tradeCtx_=originalCtx;c.tradeSnapPut_=originalSnap;
assert.equal(t.status,'Processed');assert.equal(batches.length,1);
assert.equal(batches[0].find(r=>r.appendCells).appendCells.rows.length,2);
assert.equal(batches[0].filter(r=>r.updateCells?.start.sheetId==='subs').length,2);
assert.deepEqual(privateWrites,['Mamba','Spart']);
assert.equal(ctx.rosters.ar[0],'Mamba');assert.equal(ctx.rosters.huq[0],'Spart');
assert.match(sent.at(-1)[0],/Trade processed/);
console.log('PASS review retry, deadline, lock, veto, failed batch, swap, replay protection');
const app=fs.readFileSync('js/app.js','utf8');
const env={canonName:String,D:{trades:[{...t,status:'Under review',ends:new Date(Date.now()+3600000).toISOString()}]},TR:{},
 team:x=>x,tname:x=>x,myTeam:()=>null,esc:x=>x,etFull:()=>'12:12 PM ET',VETOES:4};
env.ENV='';env.setInterval=()=>{};env.document={addEventListener(){}};
vm.runInNewContext(app.slice(app.indexOf("  const portraits="),app.indexOf('  document.addEventListener("load",e=>')),env);
assert.match(env.playerLabel("Spart"),/class="face"/);
assert.match(env.playerLabel("Unknown"),/class="initials"/);
vm.runInNewContext(app.slice(app.indexOf('  const confirmedVotes'),app.indexOf('  function tradeCard')),env);
vm.runInNewContext(app.slice(app.indexOf('  function reviewBanner'),app.indexOf('  function route() {')),env);
assert.match(env.reviewBanner('home'),/href="#trades".*TRADE UNDER REVIEW/);
assert.match(env.reviewBanner('league'),/Spart.*Mamba/);
assert.match(env.reviewBanner('trades'),/Vote with your PIN/);
env.TR={team:'ar',view:{}};
assert.match(env.reviewBanner('moves'),/Your trade/);
env.D.trades[0].status='Proposed';
assert.equal(env.reviewBanner('home'),'');
env.D.trades[0].status='Under review';env.D.trades[0].ends=new Date(0).toISOString();
assert.equal(env.reviewBanner('home'),'');
console.log('PASS banner link, players, PIN, owner, privacy, expiry');

const sample={id:'T-009',status:'Under review',vetoes:0};
env.D.trades=[{...sample}];env.TR.view={reviews:[{...sample}]};
env.TR.sendingVeto=sample.id;
assert.match(env.voteCount(sample),/Saving veto/);
env.TR.sendingVeto=null;
env.applyVoteTotals([{...sample,vetoes:1}]);
assert.equal(env.D.trades[0].vetoes,1);
assert.equal(env.TR.view.reviews[0].vetoes,1);
env.D.trades=[{...sample}];env.applyVoteTotals([sample]);
assert.match(env.voteCount(env.D.trades[0]),/1 of 4/);
env.applyVoteTotals([{...sample,status:'Vetoed',vetoes:4}]);
assert.equal(env.D.trades[0].status,'Vetoed');assert.equal(env.TR.view.reviews.length,0);
const data=[['T-009','','AR','Huq','Spart','Mamba','Under review','accepted',new Date(Date.now()+60000).toISOString(),0],
 ['secret','','AR','Huq','x','y','Proposed']];
c.Sheets.Spreadsheets.Values={get:()=>({values:data}),update:({values},book,range)=>{
 assert.match(range,/G2:L2$/);data[0].splice(6,6,...values[0]);
}};
c.CacheService.getScriptCache=()=>({get(){},put(){},remove(){}});
assert.equal(c.submitVeto_('ar','T-009').ok,false);
for(const [i,owner] of ['a','b','c','d'].entries()){
 const result=c.submitVeto_(owner,'T-009');
 assert.equal(result.vote.vetoes,i+1);
 assert.equal(c.submitVeto_(owner,'T-009').ok,false);
}
assert.deepEqual(JSON.parse(c.voteTotals_()).totals,[{id:'T-009',status:'Vetoed',vetoes:4}]);
console.log('PASS fast vote, stale refresh, pending, duplicate, privacy and fourth veto');
