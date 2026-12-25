const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('js/app.js','utf8');
const b={owner:{ready:true,token:'t'},LU:{team:'ar',busy:false},route(){},Error};
let replies=[],sent=0;
b.ownerPost=async()=>{sent++;const r=replies.shift();if(r instanceof Error)throw r;return r;};
vm.runInNewContext(app.slice(app.indexOf('  // The sheet can write a lineup'),app.indexOf('  async function lineupCall')),b);
const run=async(...list)=>{replies=list;sent=0;return b.sendLineup({action:'save',session:'t'});};
(async()=>{
 const ok={ok:true,saved:true},lost={ok:false,error:'Request unconfirmed. Reload and check before retrying.'};
 assert.equal((await run(lost,ok)).saved,true);assert.equal(sent,2);
 assert.equal((await run(new Error('net'),ok)).saved,true);assert.equal(sent,2);
 assert.equal((await run({ok:false,error:'Lineups are locked.'})).ok,false);assert.equal(sent,1);
 assert.equal((await run(lost,lost)).ok,false);assert.equal(sent,2);
 console.log('PASS lineup save retries once when unconfirmed');
})().catch(e=>{console.error(e);process.exitCode=1;});
