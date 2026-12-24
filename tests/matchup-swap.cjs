// Tap-to-swap on the matchup screen: own side only, private picks, nothing sent until Save.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const app = fs.readFileSync("js/app.js", "utf8");
const code = app.slice(app.indexOf("  // Tap-to-swap on the matchup screen"), app.indexOf("  function matchupCard("));
let click; const calls = [];
const lineup = { defaults: ["A", "B", "C", "D"], changes: ["", "", "", ""], eligible: ["A", "B", "C", "D", "E", "F"] };
const ctx = { C: { lineupUrl: "x" }, LU: { data: { lineup, lock: { locked: false } }, picks: ["E", "B", "C", "D"], msg: "", dirty: true, swap: true },
  owner: { ready: true, team: "ar" }, loginReturn: "", location: { hash: "#matchup" }, esc: String, etTime: String,
  canonName: String, flagOfName: () => null, route: () => calls.push("route"), lineupCall: b => calls.push(b), loadOwnerTab: t => calls.push("load " + t),
  document: { addEventListener: (_, fn) => { click = fn; } } };
vm.createContext(ctx); vm.runInContext(code, ctx);
const tap = what => click({ target: { closest: () => ({ dataset: { swap: what } }) } });

assert.equal(ctx.swapState({ id: "ar" }, false), null);                 // locked week or another team's side
assert.equal(ctx.swapState({ id: "shah" }, true).ready, false);         // signed in as someone else
assert.equal(ctx.swapState({ id: "ar" }, true).ready, true);
const s = ctx.swapSides({ starters: [{ player: "A", role: "SMG" }], bench: [{ player: "E", role: "AR/Flex" }] });
assert.equal(s.starters[0].role, "AR/Flex");
assert.equal(s.bench.map(p => p.player).join(), "A,F");
assert.equal(s.keys.bench.join(), "b:A,b:F");
assert.doesNotMatch(ctx.swapBar(ctx.swapState({ id: "ar" }, true)), /data-swap="save" disabled/);
tap("save"); assert.equal(calls.pop().starters.join(), "E,B,C,D");
tap("cancel"); assert.equal(ctx.LU.picks.join(), "A,B,C,D"); assert.equal(ctx.LU.dirty, false); assert.equal(ctx.LU.swap, false);
ctx.LU.swap = true;
assert.match(ctx.swapBar(ctx.swapState({ id: "ar" }, true)), /data-swap="save" disabled/);   // nothing changed yet
ctx.LU.data.lock = { locked: true, reason: "LOCKED · Minor 1" };
assert.equal(ctx.swapState({ id: "ar" }, true).ready, false);
assert.match(ctx.swapBar(ctx.swapState({ id: "ar" }, true)), /🔒 Minor 1/);
ctx.owner = null; tap("start"); assert.equal(ctx.location.hash, "signin"); assert.equal(ctx.loginReturn, "matchup");
assert.equal(calls.filter(c => c.action).length, 0);
console.log("matchup-swap ok");
