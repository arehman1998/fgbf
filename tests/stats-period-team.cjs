const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const app = fs.readFileSync("js/app.js","utf8");
const html = fs.readFileSync("index.html","utf8");
const manifest = JSON.parse(fs.readFileSync("manifest.webmanifest","utf8"));
const final = {id:"kickoff",final:true}, active = {id:"minor"}, future = {id:"major",future:true};
const series = (periodId,score,opp) => ({periodId,score,opp,oppLogo:opp+".png"});
const players = [
  {player:"Alpha",proTeam:"Paris Gentle Mates",avg:85,series:[series("kickoff",100,"HOU"),series("kickoff",80,"MIA"),series("minor",85,"HOU")]},
  {player:"Bravo",proTeam:"FaZe Vegas",avg:98,series:[series("kickoff",110,"HOU"),series("kickoff",100,"TOR"),series("major",999,"MIA")]},
  {player:"Charlie",proTeam:"FaZe Vegas",avg:60,series:[series("kickoff",50,"HOU"),series("kickoff",60,"MIA")]},
  {player:"Delta",proTeam:"Paris Gentle Mates",avg:70,series:[series("kickoff",71,"HOU")]},
];
const stats = {kickoff:{alpha:{player:"Alpha",score:83.19},bravo:{player:"Bravo",score:91.45}},minor:{alpha:{player:"Alpha",score:84.25}}};
const D={season:2027,stats:players,period:active,weeks:[{week:1,periodId:"kickoff"},{week:2,periodId:"minor"},{week:3,periodId:"major"}],lineups:[]};
const el={innerHTML:"",focus(){}};
let archiveCalls=0;
const context = { D, $:()=>el, document:{addEventListener(){}}, matchMedia:()=>({matches:true}),
  canonName:String, matchupPhase:g=>g.future?"up":g.final?"final":"live",
  matchupPeriods:()=>[final,active,future], eventStats:g=>stats[g.id]||{},
  archivedMatchup:()=>({teams:{ar:{starters:[{player:"Charlie",score:61.22}],bench:[]}}}),
  pscoreNum:p=>p.score, eventSeries:(p,g)=>p.series.filter(x=>x.periodId===g.id && Number.isFinite(x.score)),
  eventArchives:new Map([["kickoff",{data:stats.kickoff}]]), loadEventArchive:()=>{archiveCalls++},
  refreshEventStandings:()=>{}, periodName:id=>id, phaseWord:()=>"Live",
  esc:String, isWatched:()=>false, isAm:name=>name==="Charlie", roleCls:()=>"", portrait:()=>"", roleBadge:()=>"", availLabel:()=>"Free agent",
  proBadge:()=>"", playerTeamInfo:name=>({name:players.find(p=>p.player===name)?.proTeam}),
  spark:()=>"", pointValue:v=>v==null?"—":v.toFixed(2), AVG_NOTE:"",
  window:{FGBF_CDL:{standings:()=>new Map([["faze vegas",{points:100,rank:1}],["paris gentle mates",{points:90,rank:2}]]),
    teamKey:name=>name.toLowerCase(),compareTeams:(a,b,table)=>table.get(b.toLowerCase()).points-table.get(a.toLowerCase()).points}}
};
vm.createContext(context);
vm.runInContext(app.slice(app.indexOf('  let statSort'),app.indexOf('  // ---- Players: shared lookups')),context);
let rowhtml = vm.runInContext('statWeek="1"; statsView()',context);
assert.equal(archiveCalls,1);
assert.match(rowhtml,/aria-label="Pro or AM"/);
assert.match(rowhtml,/data-skind="am" aria-pressed="false">AM<\/button>/);
assert.match(rowhtml,/83\.19<\/b><span>Period pts<\/span><span class="stat-series-avg">Series avg <strong>90\.00/);
assert.match(rowhtml,/61\.22<\/b><span>Period pts/); // published lineup archive fallback
assert.match(rowhtml,/—<\/b><span>Period pts<\/span><span class="stat-series-avg">Series avg <strong>71\.00/); // no fabricated official score
assert.match(rowhtml,/HOU\.png/);
assert.match(rowhtml,/MIA\.png/);
assert.match(rowhtml,/100\.00/);
assert.match(rowhtml,/80\.00/);
assert.doesNotMatch(rowhtml,/\d+×/);
assert.ok(rowhtml.indexOf('data-player="Bravo"')<rowhtml.indexOf('data-player="Alpha"'));
rowhtml=vm.runInContext('statGroup="team"; statsView()',context);
assert.ok(rowhtml.indexOf('FaZe Vegas</span><small>100 CDL pts')<rowhtml.indexOf('Paris Gentle Mates</span><small>90 CDL pts'));
assert.ok(rowhtml.indexOf('data-player="Charlie"')<rowhtml.indexOf('data-player="Alpha"'));
assert.match(rowhtml,/data-stat-group="team" aria-pressed="true"/);
rowhtml=vm.runInContext('statWeek="2"; statGroup="score"; statsView()',context);
assert.match(rowhtml,/84\.25<\/b><span>Period pts/);
rowhtml=vm.runInContext('statWeek="3"; statsView()',context);
assert.match(rowhtml,/Not started yet/);
assert.doesNotMatch(rowhtml,/999\.00/);
assert.doesNotMatch(rowhtml,/Series avg <strong>/);
rowhtml=vm.runInContext('statWeek="1"; statKind="am"; statsView()',context);
assert.match(rowhtml,/data-skind="am" aria-pressed="true">AM<\/button>/);
assert.match(rowhtml,/data-player="Charlie"/);
assert.doesNotMatch(rowhtml,/data-player="Alpha"/);
const css=fs.readFileSync("css/site.css","utf8");
assert.doesNotMatch(css,/body\[data-view="event"\] #cta/);
assert.match(css,/body\[data-view="event"\] #side\{display:none\}/);
assert.match(html,/id="cta" class="waiver"/);
assert.match(app,/\["Browse Free Agents", "#moves"\]/);
assert.ok(html.indexOf('data-grp="team"')<html.indexOf('data-grp="manage"'));
assert.match(html,/href="#home" data-grp="manage"/);   // Home lives under My team
assert.match(html,/id="league" href="#matchup"/);
assert.equal(manifest.start_url,"./#matchup");
// Verify route dispatch for new / legacy PWA launches and live/archived Event links.
const routeCode=app.slice(app.indexOf('    const hash = location.hash.slice(1);',app.indexOf('  function route()')),app.indexOf('    if (TR.view) reconcileVotes',app.indexOf("  function route()")));
for(const [hash,wantK,wantTab] of [["","matchup","team"],["#home","home","home"],["#myteam","home","home"],["#matchup","matchup","team"],["#event","event","event"],["#event/kickoff","event/kickoff","event"],["#event-player/kickoff/Alpha","event-player/kickoff/Alpha","event"],["#stats","stats","stats"]]){
  const output=vm.runInNewContext(routeCode+"\n[k,tab]",{location:{hash}});
  assert.equal(output[0],wantK); assert.equal(output[1],wantTab);
}
console.log("PASS period official scores, series averages, archive fallback, missing scores, CDL groups, future scores hidden and primary Matchup routes");
