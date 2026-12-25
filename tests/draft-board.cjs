const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const app = fs.readFileSync("js/app.js","utf8");
const ctx = {window:{}, URLSearchParams, location:{search:""}, D:require("../data/sample.json"), $:()=>({}), esc:String, portrait:p=>'<span class="portrait">'+p.player+'</span>', crest:t=>'<span class="crest"></span>',
  proBadge:(n,l)=>'<img src="'+l+'">', playerTeamInfo:()=>null,
  team:id=>ctx.D.teams.find(t=>t.id===id), proSlug:n=>n.toLowerCase().replace(/[^a-z0-9]+/g,"-"), canonName:n=>n, ownerId:n=>n.toLowerCase()==="han"?"roho":n.toLowerCase()};
vm.runInNewContext(fs.readFileSync("js/config.js","utf8"),ctx);
ctx.C=ctx.window.FGBF_CONFIG;
vm.runInNewContext(fs.readFileSync("js/feedmap.js","utf8"),ctx);
ctx.D.draft=ctx.window.FGBF_DRAFT(require("../data/static.json").draft);
vm.runInNewContext(app.slice(app.indexOf("  const draftClubs2027"),app.indexOf("  // League history page:")),ctx);
const html=ctx.draftView();
assert.equal(ctx.D.draft.picks.length,48);
assert.deepEqual(Array.from(ctx.D.draft.owners),["Chin","Han","Ilya","AR","Lij","Tan","Huq","Shah"]);
assert.equal((html.match(/class="draft-pick"/g)||[]).length,48);
assert.equal((html.match(/class="draft-club"/g)||[]).length,48);
assert.equal((html.match(/class="draft-reverse"/g)||[]).length,3);
const numbers=[...html.matchAll(/class="draft-number">#(\d+)/g)].map(x=>Number(x[1]));
assert.deepEqual(numbers,Array.from({length:6},(_,i)=>Array.from({length:8},(_,j)=>i*8+(i%2?8-j:j+1))).flat());
for(const pick of ctx.D.draft.picks) assert.ok(html.includes('Pick '+pick.pick+': '+pick.player+', drafted by '+pick.owner));
for(const src of html.matchAll(/src="(logos\/pro\/[^"]+)"/g)) assert.ok(fs.existsSync(src[1]),src[1]);
assert.match(app,/draft: "league"/);
assert.match(app,/tab === "draft" \? draftView\(\)/);
ctx.D.draft=null;
assert.match(ctx.draftView(),/isn't available/);
console.log("PASS 48 original draft picks, all 48 club logos, alternating round order, owners, routes, empty fallback");
