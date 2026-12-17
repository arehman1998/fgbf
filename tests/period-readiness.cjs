const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ctx = vm.createContext({statsKey_: s => String(s).trim().toLowerCase()});
vm.runInContext(fs.readFileSync('feed/Readiness.gs','utf8'),ctx);
const players=['Alpha','Bravo','Charlie','Delta'];
const rows = ['HP','SnD','HJ'].flatMap(mode=>[['','',mode],...players.map(p=>[p,'','']),[]]);
const base = {period:'min1.2',scoringRows:rows,scoringColumns:150,requiredColumns:150,
  listRows:players.map(p=>[p,'','','AM']),teamRows:players.map(p=>[p,'Known']),
  avgRows:[[],['','Avg'],...players.map(p=>[p,''])],avgFirst:13,avgLast:85,
  logoRows:[['Known']],matches:[{t1:'Known',t2:null}],scheduleAvailable:true,periods:['min1.2']};
const check = x => ctx.readinessInspect_({...base,...x});
let r=check({});
assert.equal(r.status,'PRELIMINARY_ONLY'); assert.equal(r.scoringBlocks,1); assert.equal(r.avgSeriesColumns,73); assert.equal(r.unresolvedMatches,1); assert.equal(r.issues.length,0);
r=check({matches:[{t1:'Known',t2:'New AM'}]}); assert.equal(r.status,'ISSUES'); assert.ok(r.issues.some(x=>x.includes('New AM')));
r=check({teamRows:[...base.teamRows,['Echo','Known']]}); assert.ok(r.issues.some(x=>x.includes('Echo')&&x.includes('scoring tab')));
r=check({listRows:base.listRows.slice(1)}); assert.ok(r.issues.some(x=>x.includes('Missing List2.0 player: Alpha')));
r=check({avgRows:base.avgRows.slice(0,-1)}); assert.ok(r.issues.some(x=>x.includes('Missing average2.0 player: Delta')));
r=check({scoringColumns:140}); assert.ok(r.issues.some(x=>x.includes('capacity')));
r=check({scoringRows:rows.concat(rows)}); assert.ok(r.issues.some(x=>x.includes('multiple scoring blocks')));
r=check({scheduleAvailable:false,matches:[]}); assert.equal(r.status,'PRELIMINARY_ONLY'); assert.ok(r.notes.some(x=>x.includes('qualification cannot be verified')));
const label=Array(84).fill('');label[83]='min1.2';
r=check({avgRows:[label,...base.avgRows.slice(1)]});assert.equal(r.appendableLabelColumns,0);assert.ok(r.issues.some(x=>x.includes('No appendable')));
r=check({scoringRows:rows.filter((_,i)=>i!==8)});assert.ok(r.issues.some(x=>x.includes('inconsistent')));
console.log('PASS: 10 read-only readiness cases (unknown teams, missing players, capacity, duplicate rows, unpublished schedule, inconsistent sections)');
