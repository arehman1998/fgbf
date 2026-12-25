const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const app = fs.readFileSync("js/app.js","utf8");
const env = {window:{},URLSearchParams,location:{search:""},D:require("../data/sample.json"),esc:String};
vm.runInNewContext(fs.readFileSync("js/config.js","utf8"),env);
env.C=env.window.FGBF_CONFIG;
vm.runInNewContext([
  app.slice(app.indexOf("  const pts ="),app.indexOf("  const etTime =")),
  app.match(/  const mono = .*/)[0],app.match(/  const proSlug = .*/)[0],
  app.match(/  const canonName = .*/)[0],app.match(/  const roleCls = .*/)[0],
  app.slice(app.indexOf("  const proBadge ="),app.indexOf("  const roleCls =")),
  app.slice(app.indexOf("  const portraits="),app.indexOf('  document.addEventListener("load",e=>'))
].join("\n"),env);
for (const [code,name] of Object.entries(env.C.proCodes)) {
  const html=env.playerCrest({proTeam:code});
  assert.ok(html.includes('aria-label="'+name+'"'));
  const path=html.match(/src="([^"]+)"/)[1];
  assert.equal(fs.readFileSync(path).subarray(1,4).toString(),"PNG");
}
const players=["Simp","Ethan","Kremp","Reeal"];
env.st=players.map(n=>env.D.stats.find(p=>p.player===n));
Object.assign(env,{
  flagTag:()=>"",pscoreNum:()=>null,pscoreParts:()=>({main:"—"}),
  oppStrip:()=>""
});
vm.runInNewContext(app.slice(app.indexOf("  function pcell"),app.indexOf("  // Roster-news tag")),env);
const cards=env.st.map(p=>env.pcell(p,false,"l"));
const html=cards.join("");
assert.equal((html.match(/class="face"/g)||[]).length,4);
assert.equal((html.match(/class="playerCrest"/g)||[]).length,4);
for(const [index,p] of env.st.entries()){
  const card=cards[index];
  assert.ok(card.indexOf(p.proTeamLogo)>card.indexOf(p.player+"<"));
  assert.ok(card.indexOf('class="tag ')>card.indexOf(p.proTeamLogo));
}
assert.equal(env.playerCrest("Unlisted player"),"");
const cdlTeams = new Set(Object.entries(env.C.proCodes).filter(([code]) => !["HUNT","OMTB","GP","M8G"].includes(code)).map(([,name]) => name));
const cdlPlayers = env.D.stats.filter(p => cdlTeams.has(p.proTeam));
assert.equal(cdlPlayers.length, 48);
// Every known headshot loads the app's own copy first, with the source picture as the backup.
const faces = require("node:fs");
for (const player of cdlPlayers) assert.match(env.portrait(player), /src="logos\/faces\/[a-z0-9]+\.webp" data-face-fallback="https:\/\/telescope\.callofduty\.com\/[^" ]+\/headshots\/\d+\.png"/);
for (const [name, id] of [["Alluka",750],["Nemensions",753],["TJHaLy",97],["Owakening",227],["JoeDeceives",550],["04",586]]) {
  assert.match(env.portrait({player:name}), new RegExp(`/headshots/${id}\\.png`));
}
for (const player of env.D.stats) { const src = env.portrait(player).match(/src="(logos\/faces\/[^"]+)"/); if (src) assert.ok(faces.existsSync(src[1]), src[1]); }
assert.match(env.portrait({player:"Lunarz"}), /src="logos\/faces\/lunarz\.webp" data-face-fallback="https:\/\/[^" ]+supabase\.co\//);
assert.doesNotMatch(env.portrait({player:"Ronin"}), /<img/);
env.D={stats:[{player:"Scrap",proTeam:"TX"}]};
assert.match(env.playerLabel("Scrappy"),/optic-texas.png/);
env.D={lineups:[{bench:[{player:"Scrap",proTeam:"LAT"}]}]};
assert.match(env.roleBadge("Scrappy","AR/Flex"),/los-angeles-thieves.png.*tag ar/);
assert.doesNotMatch(env.roleBadge("Scrappy","AR/Flex"),/optic-texas/);
for (const [score, band] of [[1000,"base"],[172,172],[171.99,110],[100,100],[97.57,95],[94.93,90],[85,85],[80,80],[75,75],[70,70],[65,65],[60,60],[55,55],[50,50],[25,25],[6,0],[5.99,"low"],[0,"low"]]) {
  assert.ok(env.pointValue(score).includes(`data-point-band="${band}"`));
}
assert.equal(env.pointValue(null), "—");
console.log("PASS team assets, dashboard headshots and role order, aliases, bench, transfers and missing teams");
