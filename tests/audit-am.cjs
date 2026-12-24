// The weekly audit's AM warning goes by List2.0's Pro/AM column, so a pro whose team had no match is never called an AM.
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
let am = { craze: true };
const ctx = vm.createContext({ key_: s => String(s).trim().toLowerCase(), amPlayers_: () => am });
vm.runInContext(fs.readFileSync('feed/Audit.gs', 'utf8'), ctx);
assert.deepEqual(Array.from(ctx.auditAms_(['CleanX', 'Craze'])), ['Craze']);
am = null; assert.equal(ctx.auditAms_(['CleanX']), null);
console.log('PASS: audit AM warning uses the Pro/AM column');
