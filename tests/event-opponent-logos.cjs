const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const app = fs.readFileSync("js/app.js", "utf8");
const env = { window: {}, URLSearchParams, location: { search: "" }, D: { proSchedule: [{ home: "New AM", homeLogo: "https://example.test/am.png" }] } };
vm.runInNewContext(fs.readFileSync("js/config.js", "utf8"), env);
env.C = env.window.FGBF_CONFIG;
vm.runInNewContext([
  app.slice(app.indexOf("  const esc ="), app.indexOf("  const etTime =")),
  app.slice(app.indexOf("  const mono ="), app.indexOf("  const roleCls =")),
  app.slice(app.indexOf("  const ruleOf ="), app.indexOf("  // Plain-language explainers")),
  app.slice(app.indexOf("  function eventSeriesMaps"), app.indexOf("  function homeView"))
].join("\n"), env);
for (const [code, name] of Object.entries(env.C.proCodes)) {
  const html = env.opponentLabel(code);
  assert.equal(html, env.opponentLabel(name));
  assert.match(html, /class="pro"/);
  const src = html.match(/src="([^"]+)"/)[1];
  assert.ok(fs.existsSync(src), name + " needs a bundled asset");
}
const bd = { modes: [{ mode: "HP", maps: [
  ["M8G",17,25,45,13.5,1,1,0],
  ["LAT",24,18,76,37.6,1,2,0],
  ["Sentry",1,1,0,0,1,"Final",0]
]}] };
const series = [
  { opp:"Gentle Green", score:89.41 },
  { opp:"Los Angeles Thieves", score:82.90 },
  { opp:"Toronto KOI", score:97.40, oppLogo:"wrong.png" }
];
const detail = env.eventSeriesMaps(bd,series);
assert.match(detail, /Series 1 · vs .*gentle-green\.png.*Gentle Green.*89\.41/);
assert.match(detail, /Series 2 · vs .*los-angeles-thieves\.png.*Los Angeles Thieves.*82\.90/);
assert.match(detail, /Final · vs .*title="Sentry".*Sentry.*<b>—<\/b>/);
assert.doesNotMatch(detail, /sentry\.png|wrong\.png/);
assert.match(detail, /Official series points.*toronto-koi\.png.*97\.40/s);
assert.match(env.eventSeriesMaps(null,series), /gentle-green\.png/);
assert.match(env.opponentLabel("New AM"), /https:\/\/example\.test\/am\.png/);
assert.match(env.opponentLabel("Another AM","https://example.test/another.png"), /another\.png/);
assert.doesNotMatch(env.opponentLabel("<unknown>"), /<unknown>/);
assert.match(env.breakdownView(bd,89.41), /gentle-green\.png/);
console.log("PASS event series, official points, mode breakdown, all 16 team assets, unknown and new AM logos");
// The read-only feed must keep map names distinct from opponent names.
vm.runInNewContext(fs.readFileSync("js/feedmap.js","utf8"),env);
const grid = Array.from({length:40},()=>Array(150).fill(""));
grid[24][94] = "BEST OF 7 · GRAND FINAL";
const hp=grid[26], player=grid[27];
hp[3]="HP"; player[1]="Example";
function block(header,row,pts,marker,opp,mapName,k=18) {
  if(opp)header[pts-5]=opp;
  header[pts-4]=marker; header[pts-3]=mapName; header[pts-1]=1;
  row[pts-4]=k; row[pts-3]=10; row[pts-2]=35; row[pts-1]=30;
}
block(hp,player,13,"↓","M8G","Sentry");
block(hp,player,18,"↓",null,"Raid");
block(hp,player,23,"↓","LAT","a");
block(hp,player,98,"HP · Map 1","TOR","Raid");
block(hp,player,103,"HP · Map 4",null,"Sentry");
const hj=grid[30], hjPlayer=grid[31];
hj[3]="HJ"; hjPlayer[1]="Example";
block(hj,hjPlayer,13,"↓","M8G","Raid");
block(hj,hjPlayer,23,"","LAT","Sentry");
const decoded=env.window.FGBF_SCORING_PLAYERS(grid).example;
const hpMaps=decoded.modes[0].maps;
assert.deepEqual(Array.from(hpMaps,m=>[m[0],m[6],m[8],m[9]]),[
  ["M8G",1,"Sentry",null],["M8G",1,"Raid",null],["LAT",2,null,null],
  ["TOR","Final","Raid",1],["TOR","Final","Sentry",4]
]);
assert.deepEqual(Array.from(decoded.modes[1].maps,m=>[m[0],m[8]]),[["M8G","Raid"],["LAT","Sentry"]]);
const rendered=env.eventSeriesMaps(decoded,[]);
assert.match(rendered,/1 · Hardpoint<span class="event-map-name">Sentry<\/span>/);
assert.match(rendered,/Final · vs .*toronto-koi\.png/);
assert.match(rendered,/4 · Hardpoint<span class="event-map-name">Sentry<\/span>/);
assert.doesNotMatch(rendered,/vs .*title="Sentry"/);
assert.match(env.breakdownView(decoded,90),/event-map-name">Raid/);
console.log("PASS map names, missing markers, placeholders, opponent separation and BO7 map order");
