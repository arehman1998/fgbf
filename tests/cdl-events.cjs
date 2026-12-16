const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const names = ["FaZe Vegas", "Paris Gentle Mates", "Toronto KOI", "OpTic Texas", "Houston Empire", "M80 Boston",
  "Los Angeles Thieves", "Vancouver Surge", "Riyadh Falcons", "Cloud9 New York", "Miami Heretics", "Carolina Royal Ravens"];
const points = [30,25,20,15,10,10,5,5,0,0,0,0];
const standings = names.map((name,i) => ({teamCard:{name}, standing:{rank:i+1,cdlPoints:points[i]}}));
const regular = {title:"Regular Season", blocks:[{cdlProStandings:{standings}}]};
const season = {key:"2027", blocks:[{tabs:{tabs:[regular]}}]};
const payload = {props:{pageProps:{blocks:[{cdlContainerBlockList:{items:[season]}}]}}};
const store = new Map();
let requests = 0;
const context = {window:{}, AbortSignal, localStorage:{getItem:k => store.get(k),setItem:(k,v) => store.set(k,v)},
  fetch:async () => {
    requests++;
    return {ok:true,text:async () => `<script id="__NEXT_DATA__">${JSON.stringify(payload)}</script>`};
  }};
vm.runInNewContext(fs.readFileSync("js/cdl-events.js","utf8"), context);
const cdl = context.window.FGBF_CDL;

async function run() {
  await cdl.refresh(2027, () => {});
  await cdl.refresh(2027, () => {});
  assert.equal(requests, 1);
  assert.equal(JSON.parse(store.get("fgbf-cdl-standings-2027")).rows.length, 12);
  const table = cdl.standings(2027);
  assert.deepEqual(["Huntsmen", "M80 Boston", "Paris Gentle Mates", "FaZe Vegas", "Houston Empire", ""]
    .sort((a,b) => cdl.compareTeams(a,b,table)), ["FaZe Vegas", "Paris Gentle Mates", "Houston Empire", "M80 Boston", "Huntsmen", ""]);

  const archive = cdl.resultsFor({eventResults:[]}, "min1.1");
  assert.equal(archive.length, 34);
  assert.equal(cdl.resultsFor({eventResults:[archive[0]]}, "min1.1").length, 34);
  const series = [{opp:"Houston Empire",score:90}, {opp:"Houston Empire",score:95}];
  const matches = [{t1:"Houston Empire",t2:"Paris Gentle Mates",s1:3,s2:1,w:1},{t1:"Paris Gentle Mates",t2:"Houston Empire",s1:3,s2:0,w:1}];
  const orbs = cdl.playerSeries(series, null, "Paris Gentle Mates", matches, () => null);
  assert.deepEqual(Array.from(orbs, orb => [orb.result.won,orb.result.score]), [[false,"1–3"],[true,"3–0"]]);
  assert.equal(cdl.playerSeries(series.slice(0,1), null, "Paris Gentle Mates", matches, () => null)[0].result, null);
  const archiveMaps = {modes:[{maps:[["HOU",15,10,0,0,0,1],["HOU",13,12,0,0,0,1]]}]};
  assert.equal(cdl.playerSeries([], archiveMaps, "Paris Gentle Mates", matches.slice(0,1), () => "Houston Empire").length, 1);
  assert.equal(cdl.eventTeam("player", "Current", "2026-12-13", [{tag:"Player",date:"2026-12-14",from:"Previous"}], String), "Previous");
  console.log("PASS official standings cache and tie order, complete Kickoff archive, rematches, map fallback and transfers");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
