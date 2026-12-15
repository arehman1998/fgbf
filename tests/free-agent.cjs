// Run from repository root with node tests/free-agent.cjs
const vm = require('node:vm'), fs = require('node:fs'), assert = require('node:assert/strict');
const source = fs.readFileSync('feed/Moves.gs','utf8');
function run(mode) {
  const events = [], now = new Date('2026-12-15T06:00:00Z');
  const names = ['Rosters 2.0','Rosters','Transactions','Lineup Submissions','Waiver Claims'];
  const sheets = names.map((name,i)=>({
    getName:()=>name,getSheetId:()=>i,getLastRow:()=>2,
    getRange:(r,c)=>({
      getDisplayValues:()=>i===3?[['AR','Skyz']]:[['']],
      getFormulas:()=>[['']],getFormula:()=>'',canEdit:()=>!(i===0 && mode==='protected'),
      isPartOfMerge:()=>i===0 && c===2 && mode.startsWith('merge'),
      getMergedRanges:()=>[{getRow:()=>r,getColumn:()=>mode==='mergeInterior'?1:c,getNumRows:()=>mode==='mergeVertical'?2:1,
        getNumColumns:()=>2,canEdit:()=>mode!=='mergeProtected',getA1Notation:()=>'B16:C16'}],getA1Notation:()=>'B16'
    })
  }));
  const roster = () => ['A','B','C','D','E','Skyz'].map((name,i)=>({name,row:11+i,col:2}));
  const ctx = {now, phase:{kind:'fa',periodId:'test'}, rows:[],waivers:[],tab:sheets[4],
    rosters:{ar:roster()},pool:[{name:'Spart',status:'Free agent'}],
    ss:{getId:()=>1,getSheetByName:n=>mode==='missing'&&n==='Transactions'?null:sheets[names.indexOf(n)]}};
  let requests;
  const env = {console:{log:()=>{},error:()=>{}},OWNER_NAMES:{ar:'AR'},SUBMISSIONS_TAB:names[3],
    key_:s=>s.toLowerCase(),amPlayers_:()=>({}),iso_:d=>d.toISOString(),fmtEt_:String,
    Utilities:{formatDate:()=> 'date'},LINEUP_FILES:{ar:'test'},
    SpreadsheetApp:{flush(){},openById(){events.push('private');if(mode==='private')throw Error();
      return {getSheetByName:()=>({getRange:()=>({getDisplayValues:()=>[]})})};}},
    Sheets:{Spreadsheets:{batchUpdate(p){events.push('batch');requests=p.requests;if(mode==='reject')throw Error();}}},
    post_(msg,ping){events.push(ping?'ping':'silent');if(mode==='discord')throw Error();},
    snapDrop_(){},CacheService:{getScriptCache:()=>({remove(){}})},checkPin_:()=>null,
    LockService:{getUserLock:()=>({waitLock(){},releaseLock(){}})}};
  vm.runInNewContext(source,env);
  env.movesCtx_=()=>ctx;env.settleMoves_=()=>{};env.movesView_=()=>{if(mode==='view')throw Error();return {};};
  env.readRosters_=(_,tab)=>({ar:mode==='split'&&tab==='Rosters 2.0'?[]:roster()});
  const submit=()=>env.handleMoves({action:'moves_add',team:'ar',add:'Spart',drop:'Skyz'});
  if(mode==='waiver')ctx.waivers.push('Spart');
  if(mode==='locked')ctx.phase.kind='locked';
  const result=submit();
  if(['mergeProtected','mergeInterior','mergeVertical','split','protected','missing','locked','waiver'].includes(mode)){
    assert.equal(result.ok,false);assert.deepEqual(events,[]);return;
  }
  if(mode==='reject'){assert.equal(result.ok,false);assert.deepEqual(events,['batch']);return;}
  assert.equal(result.ok,true);
  assert.deepEqual(events,['batch','ping','private']);
  assert.equal(requests.length,6);
  assert.deepEqual(Array.from(requests.slice(0,4),r=>[r.updateCells.start.sheetId,r.updateCells.start.columnIndex,
    r.updateCells.rows[0].values[0].userEnteredValue.stringValue]),[[0,1,'Spart'],[0,20,'Skyz'],[0,17,'Skyz'],[3,1,'Spart']]);
  const values=i=>Array.from(requests[i].appendCells.rows[0].values,x=>x.userEnteredValue.stringValue);
  assert.deepEqual(values(4).slice(1,5),['AR','Free agent','Spart','Skyz']);
  assert.equal(Date.parse(values(5)[10])-now.getTime(),86400000);
  if(mode==='discord'||mode==='private')assert.match(result.msg,/Do not resubmit/);
  assert.equal(submit().ok,false);assert.equal(events.length,3);
}
for(const mode of ['ok','mergeAnchor','mergeProtected','mergeInterior','mergeVertical','split','protected','missing','locked','waiver','reject','discord','private','view']){
  run(mode);console.log('PASS',mode);
}

const env={key_:s=>s.toLowerCase()};
vm.runInNewContext(source,env);
assert.deepEqual(Array.from(env.ROSTER_TABS),['Rosters 2.0']);
const pool=env.activePlayerPool_({getSheetByName(n){
  assert.ok(['List2.0','Rosters 2.0'].includes(n));
  return {getLastRow:()=>4,getRange:(r,c)=>({
    getValues:()=>[['Spart',73.48],['Skyz',52.13],['Blank','']],
    getDisplayValues:()=>c===21?[['Spart','Flex']]:[['spart'],['Extra']]})};
}},['Skyz']);
assert.deepEqual(Array.from(pool,p=>p.name),['Spart','Skyz','Extra']);
assert.equal(pool[1].status,'Waivers');
assert.equal(pool[0].role,'Flex');
console.log('PASS active sheets only');
