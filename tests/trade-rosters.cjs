// Run from repository root with node tests/trade-rosters.cjs. No live requests.
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const owners = {ar:'AR', huq:'Huq'};
const rows = [['','AR','Avg 2.0','','','Huq','Avg 2.0']];
const ar = ['Simp','Ethan','Kremp','Reeal','IconZ','Spart'];
const huq = ['Abuzah','Ghosty','Kismet','Neptune','Nate','Mamba'];
ar.forEach((n,i) => rows.push(['',n,'','','',huq[i]]));
let reads = 0, cached = true;
const ss = {getSheetByName(name) {
  if (name === 'Trade Proposals') return {getLastRow:()=>1};
  if (name === 'List2.0') return {getLastRow:()=>13,getRange:()=>({getDisplayValues:()=>ar.concat(huq).map(n=>[n,'75'])})};
  assert.equal(name,'Rosters 2.0');
  return {getRange:()=>({getDisplayValues:()=>{reads++; return rows;}})};
}};
const c = {Sheets:{Spreadsheets:{Values:{batchGet(){reads++;return {valueRanges:[{values:rows},{}]};}}}},OWNER_NAMES:owners,LINEUP_FILES:owners,SpreadsheetApp:{openById:()=>ss},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>''})}};
for (const file of ['Moves','Trades']) vm.runInNewContext(fs.readFileSync('feed/'+file+'.gs','utf8'),c);
const windowState = {open:true,canAccept:true};
Object.assign(c,{checkOwnerCredential_:()=>null,tradeWindow_:()=>windowState,elimFast_:()=>({}),snapPut_:()=>{},
  snapGet_:()=>cached?{rows:[],window:windowState,elim:{}}:null});
for (const team of ['ar','huq']) {
  const before = reads;
  const view = c.handleTrade({team,action:'trade_load'}).view;
  assert.equal(reads,before+1);
  assert.deepEqual([...view.roster],team==='ar'?ar:huq);
  assert.deepEqual([...view.rosters.ar],ar);
  assert.deepEqual([...view.rosters.huq],huq);
  cached = false;
}
const ctx = c.tradeCtx_(new Date(),true,true);
for (const [from,to,give,get] of [['ar','huq','Skyz','Mamba'],['huq','ar','Vik','Spart'],['ar','huq','Spart','Mince']]) {
  assert.match(c.proposeTrade_(ctx,from,{to,give:[give],get:[get]}).error,/not on/);
}
assert.equal(c.analyzeTrade_({a:'ar',b:'huq',give:'Spart',get:'Mamba'}).ok,true);
ctx.rows.push({status:'Proposed',from:'ar',to:'huq',give:['Spart','Simp'],get:['Mamba','Nate']});
assert.match(c.proposeTrade_(ctx,'ar',{to:'huq',give:['Simp','Spart'],get:['Nate','Mamba']}).error,/already pending/);
rows[6][1]='NewPlayer';
assert.equal(c.handleTrade({team:'ar',action:'trade_load'}).view.roster[5],'NewPlayer');
rows[6][1]='Mamba';
assert.throws(()=>c.tradeCtx_(new Date()),/Invalid trade roster/);
console.log('PASS both owners, fresh reads, stale offers, analyzer, duplicate guard');
