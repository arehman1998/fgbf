const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const app = fs.readFileSync("js/app.js", "utf8");
const env = { window: {}, D: { proSchedule: [{ home: "New AM", homeLogo: "https://example.test/am.png" }] } };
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
