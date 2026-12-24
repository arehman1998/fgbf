// average2.0: text period labels, and the one-time S1–S4 formula swap.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const src = fs.readFileSync("feed/AverageFill.gs","utf8");
const old = (r,l) => ["min1.1","2.*","3.*","4.*"].map(t => `=IFERROR(AVERAGEIF(M$${l}:CG$${l},"${t}",M${r}:CG${r}),"")`);
const grid = [["","","",""],["","","",""],old(3,1),["=average(M4:U4)","","",""],old(5,1)];
const sheet = {getLastRow:() => grid.length, getRange:(r,c,h) => h ? {getFormulas:() => grid.map(x => x.slice())} : {setFormula:f => { grid[r-1][c-4] = f; }}};
const c = vm.createContext({Logger:{log(){}}, PropertiesService:{getScriptProperties:() => ({getProperty:() => "x"})}, SpreadsheetApp:{openById:() => ({getSheetByName:() => sheet})}});
vm.runInContext(src, c);
assert.equal(c.previewStageAverages(),8); assert.equal(grid[2][0],old(3,1)[0]);
assert.equal(c.fixStageAverages(),8); assert.equal(c.fixStageAverages(),0);
assert.equal(grid[4][0],'=IFERROR(AVERAGE(FILTER($M5:$CG5,ISNUMBER($M5:$CG5),REGEXMATCH(TO_TEXT($M$1:$CG$1),"^(min1[.]|1[.]|Major 1)"))),"")');
assert.equal(grid[3][0],"=average(M4:U4)");
const stage = t => vm.runInContext("AVG_STAGES",c).map((p,i) => new RegExp(p).test(t) ? i+1 : 0).filter(Boolean).join();
const want = {"min1.1":"1","min1.2":"1","1.1":"1","1.10":"1","1.4":"1","Major 1":"1","Minor 2":"2","Qualifier Tournament 1":"2","Major 2":"2","Minor 3":"3","3.4":"3","Major 3":"3","4.3":"4","Major 4":"4","Champs":"","EWC 2027":""};
for (const [t,s] of Object.entries(want)) assert.equal(stage(t),s,t);
assert.match(src,/setNumberFormat\('@'\)\.setValue\(w\.val\)/);
console.log("PASS: stage averages and text period labels");
