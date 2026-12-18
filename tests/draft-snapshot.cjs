const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const staticData=require('../data/static.json'),snapshot=require('../data/sample.json');
const cfg={feedUrl:'',snapshotUrl:'data/sample.json',staticUrl:'data/static.json'};
let calls=[];
const c={window:{FGBF_CONFIG:cfg},document:{hidden:false},console,AbortController,setTimeout,clearTimeout,fetch:async url=>{
 calls.push(url);if(url==='unavailable')throw Error('offline');return {ok:true,json:async()=>structuredClone(url===cfg.staticUrl?staticData:snapshot)};
}};
vm.createContext(c);
for(const f of ['js/feedmap.js','js/adapter.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c);
(async()=>{
 let d=await c.window.FGBF_ADAPTER.load(cfg);
 assert.equal(d.live,false);assert.equal(d.draft.picks.length,48);assert.deepEqual(calls.sort(),[cfg.snapshotUrl,cfg.staticUrl].sort());
 d=await c.window.FGBF_ADAPTER.load({...cfg,staticUrl:'unavailable'});
 assert.equal(d.draft,null);
 console.log('PASS snapshot-only draft fallback without invoking a live feed');
})().catch(e=>{console.error(e);process.exitCode=1});
