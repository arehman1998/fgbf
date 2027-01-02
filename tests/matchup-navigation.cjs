const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const app = fs.readFileSync("js/app.js","utf8");
const sample = require("../data/sample.json");
const clone = x => JSON.parse(JSON.stringify(x));
const D = clone(sample);
D.period = {id:"min1.2",label:"Minor 1",start:"2027-01-08",end:"2027-01-10",status:"provisional"};
D.nextPeriod = {id:"1.1",label:"Qualifier 1",start:"2027-01-15",end:"2027-01-17"};
D.periods = [{id:"min1.1",start:"2026-12-04",end:"2026-12-13"},D.period,D.nextPeriod];
D.matchups = sample.matchups.map(m=>({...m,periodId:"min1.2",home:{...m.home,total:0},away:{...m.away,total:0}}));
D.lineups = sample.lineups.map(l=>({...l,periodId:"min1.2"}));
const pairRows = (periodId, week, final) => sample.matchups.flatMap(m =>
  [[m.home,m.away],[m.away,m.home]].map(([a,b]) => ({periodId,week,owner:a.teamId,opp:b.teamId,
    points:final ? a.total : 999,against:final ? b.total : 999,status:final?"final":"provisional",
    result:final ? (a.total > b.total ? "W":"L") : null})));
D.weeks = [...pairRows("min1.1",1,true),...pairRows("min1.2",2,false),...pairRows("1.1",3,false)];
D.bp = [];
D.eventResults = [];
const player = D.lineups.find(l => l.teamId === "ar").starters[0];
const s= D.stats.find(p=>p.player===player.player);
s.proTeam="Paris Gentle Mates";
player.proTeam=s.proTeam;
s.series=[{periodId:"min1.1",opp:"Houston Empire",score:90}];
D.eventResults=[{id:"fixture",periodId:"min1.1",t1:"Paris Gentle Mates",t2:"Houston Empire",w:1,s1:3,s2:1,start:"2026-12-05T12:00:00Z"}];
const archive={player:player.player,score:88.12,modes:[{mode:"HP",avg:46,maps:[["HOU",30,20,60,46,1,1,0]]}]};
const picker={innerHTML:""}, listeners={}, loc={hash:"#matchup"};
const context={
  window:{},D, C:{timeZone:"America/New_York",proCodes:{HOU:"Houston Empire"}},
  $:()=>picker, document:{addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn)}},
  location:loc, esc:String,
  periodName:id=>({ "min1.1":"Kickoff Pro-Am", "min1.2":"Minor 1","1.1":"Qualifier 1" })[id],
  phaseBadge:(_,phase)=>phase, periodPhase:()=>"up", record:r=>r.w+"–"+r.l,
  pct0:n=>Math.round(n*100), estMatch:()=>null, tname:t=>t.name || t.owner,
  crest:t=>"<img alt='"+t.id+"'>", portrait:p=>"<i>"+p.player+"</i>", canonName:String,
  playerTeamInfo:n=>({name:D.stats.find(s=>s.player===n)?.proTeam}),
  proSlug:n=>n.toLowerCase().replaceAll(" ","-"), roleOf:()=>null, roleBadge:()=>"<i>role</i>",
  roleCls:()=>"", NEWLOOK:false, pstate:()=>({k:"pre"}), pscoreHtml:()=> "—", pscoreNum:p=>p.score,
  oppName:c=>({HOU:"Houston Empire"})[c], playedOrb:(s,r)=>"<i class='ob "+(r?r.won?"w":"l":"neutral")+"'>"+s.opp+"</i>",
  eventStats:g=>g.id==="min1.1"?{[player.player.toLowerCase()]:archive}:{},
  eventSeries:(s,g)=>(s?.series||[]).filter(x=>x.periodId===g.id),
  archivedMatchup:()=>({teams:Object.fromEntries(sample.lineups.map(l=>[l.teamId,l]))}),
  eventArchives:new Map([["min1.1",{data:{}}]]), loadEventArchive:()=>{},
  myTeam:()=>"ar", team:id=>D.teams.find(t=>t.id===id),
  range:(a,b)=>a+"–"+b, md:s=>s, etTime:s=>s, h2hView:()=>"",seasonView:()=>"",
  flagTag:()=>"", startSit:()=>"",lineupWarn:()=>"", dayStrip:()=>"",
  starBtn:()=>"",pageBtn:()=>"",formGraph:(s,label)=>"<div>"+label+":"+s.series?.map(x=>x.score).join(",")+"</div>",
  AVG_NOTE:"",ROUND_NOTE:"",breakdownView:bd=>"Where the points came from · "+bd.modes[0].mode,
  dashboardWeek:()=> "Weekly analytics", dashboardSeason:()=> "Season performance", eventSeriesMaps:()=> "Series and map stats", Date:class extends Date{constructor(...args){super(...(args.length?args:["2026-12-16T19:00:00Z"]))}}
};
vm.createContext(context);
vm.runInContext(app.slice(app.indexOf("  const pts ="),app.indexOf("  const etTime =")),context);
assert.equal(vm.runInContext("ownerPoints(332.82)",context),'<span class="owner-points">332.82</span>');
assert.match(vm.runInContext("pointValue(97.51)",context),/data-point-band="95"/);
assert.equal(vm.runInContext("ownerPoints(null)",context),"—");
vm.runInContext(fs.readFileSync("js/cdl-events.js","utf8"),context);
vm.runInContext(app.slice(app.indexOf("  // Matchup navigation uses"),app.indexOf("  // Every team's live roster")),context);
const list=context.matchupPeriods();
assert.equal(list.map(x=>x.id).join(","),"min1.1,min1.2,1.1");
assert.equal(list[0].final,true);
assert.equal(list[2].future,true);
const initial=context.matchupSelection("matchup");
assert.equal(initial.g.id,"min1.2");
assert.equal(initial.selected.owner,"ar");
assert.equal(initial.index,0);
assert.equal(initial.pairings.length,4);
const unique=initial.pairings.flatMap(p=>[p.owner,p.opp]);
assert.equal(new Set(unique).size,8);
let html=context.teamView("matchup");
assert.match(html,/data-match-swipe/);
assert.match(html,/Previous period/);
assert.match(html,/Next period/);
assert.match(html,/<span class="mp-mid">up/);
assert.doesNotMatch(html,/999\.00/);
assert.doesNotMatch(html,/Head-to-head<\/a>/);
const future=context.matchupSelection("match/1.1/ar");
assert.equal(context.matchupLineup(future.g,"ar").preview,true);
html=context.teamView("match/1.1/ar");
assert.match(html,/Current roster preview/);
assert.doesNotMatch(html,/999\.00/);
assert.match(html,/data-match-period="1.1"/);
const past=context.matchupSelection("match/min1.1/ar");
assert.equal(context.matchupLineup(past.g,"ar").preview,undefined);
assert.equal(past.selected.owner,"ar");
html=context.teamView("match/min1.1/ar");
assert.match(html,/data-match-period="min1.1"/);
assert.match(html,/ob [wl]/);
assert.match(html,/Winner|Loss/);
assert.match(html,/<b class="mtot"><span class="owner-points">[\d.]+<\/span><\/b>/);
assert.match(html,/<strong class="sc"><span class="point-value" data-point-band=/);
assert.match(html,/class="mp-dot-crests"/);
const modal=context.matchupPlayerSheet(player.player,past.g,"ar");
assert.match(modal,/Kickoff Pro-Am score/);
assert.match(modal,/Selected period:90/);
assert.match(modal,/Where the points came from/);
assert.match(modal,/Series and map stats/);
assert.doesNotMatch(modal,/Minor 1 score/);
const up=context.matchupPlayerSheet(player.player,future.g,"ar");
assert.match(up,/Qualifier 1 score/);
assert.match(up,/has not started/);
const css=fs.readFileSync("css/site.css","utf8");
assert.match(css,/\.owner-points\{color:light-dark\(#18212c,#fff\)/);
assert.match(css,/body\.xmas\{\s*--match-accent:/);
assert.match(css,/--match-score-accent:#6ce5bc/);
assert.match(css,/--match-score-accent:#edcb83/);
assert.doesNotMatch(up,/Where the points came from/);
const el={dataset:{next:"match/min1.2/lij",prev:""},isConnected:true};
for(const fn of listeners.touchstart) fn({target:{closest:()=>el},touches:[{clientX:300,clientY:100}]});
for(const fn of listeners.touchend) fn({changedTouches:[{clientX:100,clientY:105}]});
assert.equal(loc.hash,el.dataset.next);
loc.hash="initial";
for(const fn of listeners.touchstart) fn({target:{closest:()=>el},touches:[{clientX:300,clientY:100}]});
for(const fn of listeners.touchend) fn({changedTouches:[{clientX:275,clientY:300}]});
assert.equal(loc.hash,"initial");
console.log("PASS matchup schedule, own team, unique pairings, period changes, no future scores, archived detail, swipe and vertical-scroll guard");

// Event renders the identical period selector within its header card and uses
// Event-only period routes (including future weeks with no posted scores).
context.playerLabel = name => name;
context.preEvent = () => true;
context.refreshEventStandings = () => {};
vm.runInContext(app.slice(app.indexOf("  const eventRoute ="),app.indexOf("  const eventSeries =")),context);
vm.runInContext(app.slice(app.indexOf("  function eventMatchupScores("),app.indexOf("  function refreshEventStandings()")),context);
vm.runInContext(app.slice(app.indexOf("  function eventView("),app.indexOf('  document.addEventListener("click", e => {\n    const button = e.target.closest("[data-event-sort]")')),context);
s.series.push({periodId:"1.1",score:999,opp:"Houston Empire"});
let event = context.eventView("event");
assert.equal(picker.innerHTML,"");
assert.match(event,/<section class="event-week">[\s\S]*<h2>Event<\/h2>[\s\S]*<div class="mp-period">/);
assert.match(event,/href="#event\/min1\.1" aria-label="Previous period"/);
assert.match(event,/href="#event\/1\.1" aria-label="Next period"/);
assert.match(event,/<option value="event" selected>Week 2 · Minor 1<\/option>/);
assert.match(event,/<small>2027-01-08–2027-01-10<\/small>/);
assert.doesNotMatch(event,/999\.00/);
event=context.eventView("event/min1.1");
assert.match(event,/mp-arrow disabled/);
assert.match(event,/<option value="event\/min1\.1" selected>Week 1 · Kickoff Pro-Am<\/option>/);
assert.match(event,/href="#event" aria-label="Next period"/);
assert.match(event,/88\.12/);
event=context.eventView("event/1.1");
assert.match(event,/href="#event" aria-label="Previous period"/);
assert.match(event,/<option value="event\/1\.1" selected>Week 3 · Qualifier 1<\/option>/);
assert.match(event,/mp-arrow disabled/);
assert.doesNotMatch(event,/999\.00|data-event-name=/);
assert.match(event,/Player scores appear here once Qualifier 1 starts/);
console.log("PASS shared Event header period selector, chronological arrows, selected dates, boundary controls, historical scores and future placeholders");

// Desktop strip: all four matchups, one marked current, no live number shown before play starts.
const strip=context.teamView("matchup").match(/<nav class="d-strip[\s\S]*?<\/nav>/)[0];
assert.equal(strip.match(/<a href=/g).length,4);
assert.equal(strip.match(/aria-current="page"/g).length,1);
assert.ok(!strip.includes("999"));
