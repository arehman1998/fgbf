const assert = require("node:assert/strict"), fs=require("node:fs"),vm=require("node:vm");
const app=fs.readFileSync("js/app.js","utf8");
const D={period:{id:"current"},stats:[{player:"Hydra",avg:99,series:[{periodId:"old",score:80,opp:"Houston"},{periodId:"current",score:118,opp:"Toronto"}]},{player:"Other",avg:95,series:[{periodId:"old",score:95}]}],breakdown:{}};
const old={player:"Hydra",score:80,modes:[{mode:"HP",maps:[["HOU",40,20,70,60,1,1,0]]},{mode:"SND",maps:[["HOU",10,5,2,30,10,1,0]]}]};
const current={player:"Hydra",score:118,modes:[{mode:"HP",maps:[["TOR",10,20,30,10,1,1,0]]},{mode:"SND",maps:[["TOR",6,9,null,20,12,1,0]]},{mode:"HJ",maps:[["TOR",20,10,40,35,1,1,0],["TOR",8,null,20,25,1,1,1]]}]};
D.breakdown.hydra=current;
const e={window:{},D,C:{feedUrl:"https://example.test"},eventArchives:new Map([["old",{data:{hydra:old}}]]),canonName:String,esc:String,
  periodName:String,pointValue:v=>Number.isFinite(v)?v.toFixed(2):"—",opponentLabel:n=>String(n||"TBD"),modeName:m=>m,ruleOf:m=>({obj:m==="HP"?"Hill time":"Objectives"}),spark:()=>"<svg></svg>",
  matchupPeriods:()=>[{id:"old",final:true},{id:"current",final:false},{id:"future",future:true}],matchupPhase:g=>g.id==="future"?"up":"live",
  eventStats:g=>g.id==="current"?D.breakdown:{hydra:old},document:{addEventListener(){},querySelectorAll:()=>[]}};
vm.createContext(e);
vm.runInContext(fs.readFileSync("js/player-dashboard.js","utf8"),e);
vm.runInContext(app.slice(app.indexOf("  // Player dashboard: display-only"),app.indexOf("  function playerSheet(name")),e);
const a=e.window.FGBF_PLAYER_DASHBOARD;
const summaries=a.summarize([{id:"old",breakdown:old},{id:"current",breakdown:current},{id:"old",breakdown:old}]);
assert.equal(summaries.overall.maps,6);
assert.equal(summaries.overall.paired,5);
assert.equal(summaries.overall.kills,86);
assert.equal(summaries.overall.deaths,64);
assert.equal(summaries.overall.kd,86/64);
const hp=summaries.modes.find(m=>m.mode==="HP"),snd=summaries.modes.find(m=>m.mode==="SND");
assert.equal(hp.kd,50/40); assert.equal(hp.killsAvg,25); assert.equal(hp.objAvg,50); assert.equal(hp.pointsAvg,35);
assert.equal(snd.killsPerRound,16/22); assert.equal(snd.objectiveMaps,1); assert.equal(snd.objectives,2);
assert.equal(a.summarize([{id:"zero",breakdown:{modes:[{mode:"HP",maps:[[null,10,0,0]]}]}}]).overall.kd,null);
assert.equal(a.seriesSummary(D.stats[0].series).last5,99);
assert.equal(a.rank(99,[99,99,98]).position,1);
let html=e.dashboardSeasonContents("Hydra");
for (const text of ["2 of 2 played/final periods checked","1.34","86","64","Season by game mode","1.25","0.73","Some map stats missing","Season best series","118.00","Last 5 series avg"]) assert.ok(html.includes(text),text);
assert.match(e.dashboardWeek({id:"current"},D.stats[0],current,[D.stats[0].series[1]],118),/118.00/);
e.eventArchives.delete("old");
html=e.dashboardSeasonContents("Hydra");assert.match(html,/1 historical period/);assert.match(html,/totals are partial/);
e.eventArchives.set("old",{failed:true});
html=e.dashboardSeasonContents("Hydra");assert.match(html,/Incomplete map coverage/);assert.match(html,/Retry unavailable archives/);
e.D.breakdown={};html=e.dashboardSeasonContents("Hydra");assert.match(html,/Season map statistics will appear/);
assert.match(app,/data-stat-period/);assert.match(app,/dashboardSeason\(base.player\)/);assert.match(app,/dashboardSeason\(name\)/);
assert.match(fs.readFileSync("index.html","utf8"),/player-dashboard\.js[\s\S]*js\/app\.js/);
assert.match(fs.readFileSync("sw.js","utf8"),/js\/player-dashboard\.js/);
console.log("PASS weekly/season rank, weighted K/D, mode averages, round rate, deduplicated period totals, missing and failed archive coverage, dashboard wiring");
// Background archive loader does not request anything if no player dashboard is open.
let requestCount=0;e.loadEventArchive=async()=>{requestCount++};
e.pumpSeasonArchives().then(()=>assert.equal(requestCount,0));
// Event player detail: the large portrait is the only headshot; the heading uses
// an escaped name and a team crest, not playerLabel (which contains miniFace).
Object.assign(e,{$:()=>({innerHTML:""}),eventRoute:g=>"event/"+g.id,eventSeries:()=>[],phaseBadge:()=>"",portrait:()=>'<span class="portrait"><img class="face"></span>',playerLabel:()=>'<span class="miniFace"><img class="face"></span>',playerCrest:()=>'<span class="playerCrest"><img class="pro"></span>',roleCls:()=>"",eventSeriesMaps:()=>"",breakdownView:()=>"",formGraph:()=>""});
vm.runInContext(app.slice(app.indexOf("  function eventPlayerView"),app.indexOf("  function eventSeriesMaps")),e);
e.D.breakdown.hydra=current;
const detail=e.eventPlayerView("event-player/current/Hydra");
assert.equal((detail.match(/class="face"/g)||[]).length,1);
assert.match(detail,/Hydra<span class="playerCrest"/);
assert.doesNotMatch(detail,/class="miniFace"/);
assert.match(fs.readFileSync("css/site.css","utf8"),/\.pd-score b>\.point-value\{font:inherit\}/);
console.log("PASS event header renders exactly one portrait, retains crest and restores hero score typography");
