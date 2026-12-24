// The site's next period, lock time and remaining series come from Season Setup and Breaking Point.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const setup = [["Kickoff Pro-Am","1245","2026-12-04","2026-12-13","min1.1","Complete"],["Minor 1","1246","2027-01-08","2027-01-10","min1.2","Active"],
  ["1.1","1247","2027-01-15","2027-01-17","1.1","Ready"],["1.2","1247","2027-01-22","2027-01-24","1.2","Ready"]];
const bp = [{id:"1",ev:1246,start:"2027-01-08T15:00:00+00:00",t1:"FaZe Vegas",t2:null},{id:"2",ev:1246,start:"2027-01-10T18:00:00+00:00",t1:null,t2:null},
  {id:"3",ev:1247,start:"2027-01-15T19:00:00+00:00",t1:"FaZe Vegas",t2:"Miami Heretics"}];
async function at(now, active, locked = false, matches = bp, rows = setup) {
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return RealDate.parse(now); } }
  const cfg = {feedUrl:"feed", staticUrl:"static"};
  const mapped = {season:2027, updatedAt:now, period:{id:active,label:active,locked}, teams:["ar","chin","huq","ilya","lij","roho","shah","tan"].map((id,i) => ({id,owner:id,name:id,record:{w:0,l:0,t:0},standing:i+1})),
    matchups:[], lineups:[], nextPeriod:{id:"min1.2",label:"Minor 1",start:"2027-01-08",end:"2027-01-10"}};
  const c = vm.createContext({Date:FakeDate, URL, AbortController, AbortSignal, setTimeout, clearTimeout, console, document:{hidden:true},
    fetch:async u => ({ok:true, json:async () => String(u).startsWith("feed") ? {raw:{seasonPeriods:rows, bp:matches}} : {}, text:async () => "{}"})});
  c.window = c; c.FGBF_CONFIG = cfg; c.FGBF_TOFEED = () => structuredClone(mapped);
  vm.runInContext(fs.readFileSync("js/adapter.js","utf8"), c);
  return c.FGBF_ADAPTER.load(cfg);
}
(async () => {
  let d = await at("2026-12-24T13:00:00Z","min1.2");
  assert.equal(d.nextPeriod.id,"min1.2"); assert.equal(d.nextPeriod.lockAt,"2027-01-08T15:00:00.000Z");
  d = await at("2027-01-09T17:00:00Z","min1.2",true);           // mid-event: the stale status tab must not win
  assert.equal(d.nextPeriod.id,"1.1"); assert.equal(d.nextPeriod.lockAt,"2027-01-15T19:00:00.000Z");
  assert.ok(d.proSchedule.some(s => s.breakingPointMatch === "2" && s.periodId === "min1.2"));
  d = await at("2027-01-12T15:00:00Z","1.1");                    // after the handoff
  assert.equal(d.nextPeriod.id,"1.1"); assert.equal(d.nextPeriod.lockAt,"2027-01-15T19:00:00.000Z");
  d = await at("2027-01-12T15:00:00Z","1.1",false,bp.slice(0,2)); // no matches posted: a date, never a guessed time
  assert.equal(d.nextPeriod.start,"2027-01-15"); assert.equal(d.nextPeriod.lockAt,undefined);
  d = await at("2027-01-23T15:00:00Z","1.2",true);                // last listed period
  assert.equal(d.nextPeriod,null);
  d = await at("2027-01-12T15:00:00Z","1.1",false,bp,[]);         // older feed without Season Setup rows: as before
  assert.equal(d.nextPeriod.id,"min1.2");
  console.log("PASS: next period, lock time and remaining series");
})().catch(e => { console.error(e); process.exit(1); });
