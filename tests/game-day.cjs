// Game day phone alert (Discord.gs gameDayPush_): once per owner per ET day, only for their own starters.
const assert = require("assert"), fs = require("fs"), vm = require("vm");
const queued = [], store = {};
const ctx = { console,
  Utilities: { formatDate: d => new Date(d.getTime() - 5 * 3600e3).toISOString().slice(0, 10) },
  OWNER_NAMES: { ar: "AR", chin: "Chin" } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + "/../feed/Discord.gs", "utf8"), ctx);
ctx.pushSettings_ = () => ({ mode: "live" });
ctx.pushQueue_ = (kind, id, owners) => (queued.push([kind, [...owners]]), true);
ctx.pushOwners_ = names => [...new Set(names.map(n => n.toLowerCase()))];
ctx.sheet_ = () => ({ periodId: "min1.1",
  mc: [["Simp", "Red"], ["Abe", "Blue"]],
  lc: [["AR", "", "(1-0)"], [], [], ["", "", "", "Simp"], [], [], [], [],
       ["Chin", "", "(0-1)"], [], [], ["", "", "", "Abe"]] });
const props = { getProperty: k => store[k] || null, setProperty: (k, v) => (store[k] = v) };
const at = s => new Date(s);
const match = (start, home, away) => ({ periodId: "min1.1", start: at(start), home, away, done: false });
const data = { matches: [match("2027-01-08T20:00:00Z", "Red", "Green"), match("2027-01-08T22:00:00Z", "Blue", "Red")] };
const run = now => ctx.gameDayPush_(() => data, props, at(now));
run("2027-01-08T19:00:00Z"); assert.strictEqual(queued.length, 0, "too early");
run("2027-01-08T19:50:00Z"); assert.deepStrictEqual(queued, [["gameDay", ["ar"]]]);
run("2027-01-08T19:55:00Z"); assert.strictEqual(queued.length, 1, "no repeat");
run("2027-01-08T21:50:00Z"); assert.deepStrictEqual(queued[1], ["gameDay", ["chin"]], "AR already told today");
console.log("game day alert: ok");
