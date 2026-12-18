// Mixed native helper: guards and two-step orchestration with stubbed I/O.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({console:{log(){}},statsKey_:s=>String(s||'').toLowerCase()});
for(const f of ['NewAm','NewAmQualification','NewAmStaging'])vm.runInContext(fs.readFileSync('feed/'+f+'.gs','utf8'),c);
const props=new Map([['SHEET_ID','isolated-copy'],['NEW_AM_MIXED_STAGE_SHEET_ID','mixed-copy']]);
c.PropertiesService={getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})};
c.newAmSyntheticStagingReport_=()=>({});
let name='FGBF 2027 — Issue 146 MIXED STAGING (disposable synthetic test)',hist=1;
const range={getFormulas:()=>[['=x']],getValues:()=>[[hist]]};
c.SpreadsheetApp={openById:id=>({getId:()=>id,getName:()=>name,getSheetByName:()=>({getRange:()=>range})})};
c.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
c.Utilities={base64Encode:x=>x,computeDigest:(_,s)=>s,DigestAlgorithm:{}};
const calls=[];const installed=new Set();
c.newAmInstallStructure_=(ss,apply,report)=>{calls.push(report.teams.map(t=>t.team));
  const pending=report.teams.filter(t=>!installed.has(t.team));pending.forEach(t=>installed.add(t.team));
  return {status:'STAGING_LAYOUT_INSTALLED',teams:pending.map(t=>t.team),placeholders:pending.length===1?['Gentle Green']:['Huntsmen','OMiT Brooklyn','Gentle Pink'],installedTeams:report.teams.filter(t=>!pending.includes(t)).map(t=>t.team),failures:[]};};
c.newAmLayoutProof_=(_,e)=>installed.has(e.team)?null:'missing';
let r=c.runNewAmMixedStructureStaging();
assert.equal(r.status,'MIXED_STAGING_PASS');assert.deepEqual(calls.map(x=>x.length),[1,4]);
assert.equal(r.step2.teams.length,3);assert.equal(r.layoutProofs,16);assert.equal(r.historicalScoreParity,true);
installed.clear();hist=1;c.newAmInstallStructure_=((real)=>(...a)=>{hist=2;return real(...a);})(c.newAmInstallStructure_);
assert.equal(c.runNewAmMixedStructureStaging().status,'MIXED_STAGING_FAIL'); // history changed
props.set('NEW_AM_MIXED_STAGE_SHEET_ID','16wbxrZbeQEJnjivgmYhmzOSRuZexzwawpEf-R5X0Wps');
assert.throws(()=>c.runNewAmMixedStructureStaging(),/separate disposable/);
props.set('NEW_AM_MIXED_STAGE_SHEET_ID','isolated-copy');assert.throws(()=>c.runNewAmMixedStructureStaging(),/separate disposable/);
props.set('NEW_AM_MIXED_STAGE_SHEET_ID','mixed-copy');name='FGBF 2027';assert.throws(()=>c.runNewAmMixedStructureStaging(),/mismatch/);
name='FGBF 2027 — Issue 146 MIXED STAGING (disposable synthetic test)';props.set('newAm:structureUnconfirmed:mixed-copy:min1.2','true');
assert.throws(()=>c.runNewAmMixedStructureStaging(),/inspection/);
console.log('PASS mixed helper: production/isolated IDs refused, name guard, prior-guard stop, one-then-three install, history parity check');
