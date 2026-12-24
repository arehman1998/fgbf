const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({console,statsKey_:n=>String(n||'').trim().toLowerCase()});
for(const f of ['NewAm','NewAmStructure'])vm.runInContext(fs.readFileSync('feed/'+f+'.gs','utf8'),c);
function grid(id,rows,cols){return {id,rows,cols,v:Array.from({length:rows},()=>Array(cols).fill('')),f:Array.from({length:rows},()=>Array(cols).fill(''))}}
const g={score:grid(1,420,150),avg:grid(2,220,85),list:grid(3,165,24),mapping:grid(4,80,11),logos:grid(5,60,4),blocks:[],points:[13,18,93]};
function put(t,r,col,v,formula){t[formula?'f':'v'][r-1][col-1]=v}
const old=['Huntsmen','OMiT Brooklyn','Gentle Pink','Gentle Green'];
const historical=[['Purj','Mince','Swooty','Tkay'],['Lunarz','Gio','IconZ','Nate'],['Manny','KB','Ruper','Prodahh'],['DiamondCon','Flames','Gwinn','Craze']];
const logo=r=>"='Season Setup'!$B$"+r;
old.forEach((name,i)=>{
 const lr=29+i;put(g.logos,lr,1,name);put(g.logos,lr,2,'=IMAGE("old")',true);
 const names=historical[i],b={sections:{}};
 for(const [j,mode] of ['HP','SnD','HJ'].entries()){
  const header=292+i*22+j*7;put(g.score,header-1,13,logo(lr),true);put(g.score,header,4,mode);
  b.sections[mode]={header,players:names.map((n,k)=>{put(g.score,header+k+1,2,n);return {key:n.toLowerCase(),row:header+k+1}})};
 }
 g.blocks.push(b);let sr=2+i*5;
 put(g.score,sr-1,11,logo(lr),true);
 names.forEach((n,k)=>{put(g.score,sr+k,11,n);put(g.score,sr+k,12,'=SUM(G1,G2,G3)',true);put(g.avg,50+i*8+k,2,n);});
});
// Real observed formula shape in the ranking helper.
put(g.list,2,2,'=IFERROR(CHOOSECOLS(SORT(FILTER(K2:S165,ISNUMBER(M2:M165),L2:L165<>""),3,FALSE,2,TRUE),2,3,4,5,6,7,8,9,1),"")',true);
for(let col=3;col<=11;col++)put(g.avg,123,col,'=IFERROR(AVERAGE(FILTER($M123:$CG123,$M121:$CG121<>"")),"")',true);
for(let col=13;col<=19;col++)put(g.list,62,col,'=IFERROR(AVERAGE(FILTER(average2.0!$M123:$CG123,average2.0!$M121:$CG121<>"")),"")',true);
put(g.avg,122,3,'Avg');put(g.avg,123,2,'Tmpl');put(g.list,62,12,'=average2.0!B123',true);put(g.list,62,11,'Gentle Green');
const teams=old.map((_,i)=>({team:'New team '+i,logoUrl:'https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/object/public/teams/team'+i+'.png',players:Array.from({length:4},(_,j)=>({player:'New'+i+j,playerId:String(90000+i*4+j),classification:'AM',qualificationVerified:true,activeRosterVerified:true,seasonHistoryComplete:true,priorAppearances:0}))}));
const p=c.newAmStructurePlan_(g,teams);
assert.equal(p.teams.length,4);assert.equal(p.mappingStart,66);assert.equal(p.averageStart,129);
assert.equal(p.requests[0].appendDimension.length,1);
const writes=p.requests.filter(x=>x.updateCells).map(x=>x.updateCells);
const addresses=new Set(writes.map(x=>[x.start.sheetId,x.start.rowIndex,x.start.columnIndex].join(':')));
assert.equal(addresses.size,writes.length);
assert.equal(writes.filter(x=>x.start.sheetId===1&&x.start.columnIndex===1).length,48);
assert.ok(writes.some(x=>x.start.sheetId===2&&x.start.rowIndex===130&&x.start.columnIndex===2&&x.rows[0].values[0].userEnteredValue.formulaValue.includes('$M131:$CG131')));
assert.ok(writes.some(x=>x.start.sheetId===3&&x.start.columnIndex===12&&x.rows[0].values[0].userEnteredValue.formulaValue.includes('average2.0!$M131:$CG131')));
assert.ok(writes.every(x=>x.start.sheetId!==1||x.start.columnIndex===1||x.start.columnIndex===10||x.start.columnIndex===12));
assert.throws(()=>c.newAmStructurePlan_(g,teams.map((t,i)=>i?t:{...t,logoUrl:'https://evil.test/logo'})),/logo/);
const returning=structuredClone(teams);returning[0].players[0].player='Purj';
assert.throws(()=>c.newAmStructurePlan_(g,returning),/returning/);
// Actual Kickoff name, synthetic ID; verify the existing formulas and mapping are untouched.
put(g.avg,49,2,logo(29),true);put(g.avg,49,3,'Avg');put(g.avg,50,3,'=AVERAGE(M50:CG50)',true);
put(g.list,50,11,'Huntsmen');put(g.list,50,12,'Purj');put(g.list,50,12,'=average2.0!B50',true);
put(g.list,50,13,'=average2.0!C50',true);put(g.list,50,21,'Purj');put(g.list,50,24,'AM');
put(g.mapping,50,10,'Purj');put(g.mapping,50,11,'Huntsmen');
const mixed=structuredClone(teams);mixed[0].team='Huntsmen';mixed[0].players[0]={...mixed[0].players[0],player:'Purj',priorAppearances:1};
const mix=c.newAmStructurePlan_(g,mixed), mw=mix.requests.filter(x=>x.updateCells).map(x=>x.updateCells);
assert.equal(mw.filter(x=>x.start.sheetId===1&&x.start.columnIndex===1).length,48);
assert.equal(mw.filter(x=>x.start.sheetId===5&&x.start.columnIndex===0).length,3);
assert.equal(mw.filter(x=>x.start.sheetId===4&&x.start.columnIndex===9).length,15);
assert.ok(mw.every(x=>![2,3,4].includes(x.start.sheetId)||x.start.rowIndex!==49));
const transfer=structuredClone(mixed);transfer[0].team='New transfer team';
for(let col=3;col<=11;col++)put(g.avg,50,col,'=IFERROR(AVERAGE(FILTER($M50:$CG50,$M48:$CG48<>"")),"")',true);
for(let col=13;col<=19;col++)put(g.list,50,col,'=IFERROR(AVERAGE(FILTER(average2.0!$M50:$CG50,average2.0!$M48:$CG48<>"")),"")',true);
put(g.avg,48,13,'min1.1');put(g.avg,49,13,logo(30),true);
put(g.avg,50,13,'=min1.1!G300',true);put(g.avg,50,13,99);
put(g.avg,50,14,'=IFERROR(min1.1!G301/0,"")',true);
const moved=c.newAmStructurePlan_(g,transfer),cut=moved.requests.find(x=>x.cutPaste).cutPaste;
assert.equal(cut.source.startRowIndex,49);const dest=cut.destination.rowIndex;
const mw2=moved.requests.filter(x=>x.updateCells).map(x=>x.updateCells);
const val=(id,row,col)=>mw2.find(x=>x.start.sheetId===id&&x.start.rowIndex===row&&x.start.columnIndex===col)?.rows[0].values[0].userEnteredValue;
assert.equal(val(2,dest,12).formulaValue,'=min1.1!G300');
assert.equal(val(2,49,13).formulaValue,'=IFERROR(min1.1!G301/0,"")');
assert.equal(val(2,49,1).stringValue,'AM transfer archive: Purj');
assert.match(val(2,dest,2).formulaValue,new RegExp('M'+(dest+1)+':'));
assert.equal(val(4,49,10).stringValue,'New transfer team');
assert.equal(val(3,49,11).formulaValue,'=average2.0!B'+(dest+1));
assert.ok(val(3,49,12).formulaValue.includes('average2.0!$M'+(dest+1)+':$CG'+(dest+1)));
assert.ok(val(3,49,12).formulaValue.includes('average2.0!$M'+(dest-1)+':$CG'+(dest-1)));
put(g.avg,48,13,'min1.2');
assert.throws(()=>c.newAmStructurePlan_(g,transfer),/historical formula migration/);
put(g.avg,48,13,'min1.1');
put(g.score,g.blocks[0].sections.HP.header,13,1);
assert.throws(()=>c.newAmStructurePlan_(g,teams),/already played/);
console.log('PASS four-team blank-placeholder structural plan, preserved raw scores/history, four logos, 16 mappings and formulas, capacity, returning and played guards');
put(g.score,g.blocks[0].sections.HP.header,13,'');
g.period='future-am';g.placeholders=old;g.priorPeriods=['min1.1','min1.2'];
put(g.avg,48,14,'min1.2');put(g.avg,50,14,55);put(g.avg,50,14,'=min1.2!G301',true);
const future=c.newAmStructurePlan_(g,transfer);
assert.ok(future.requests.some(x=>x.updateCells?.rows[0].values[0].userEnteredValue?.stringValue==='AM_TRANSFER:future-am'));
assert.equal(future.historyChecks[0].series.length,2);
assert.ok(future.historyChecks[0].series.some(x=>x.formula==='=min1.2!G301'));
console.log('PASS later-event multi-period transfer planning preserves both played periods');
// Incremental intake: one team at a time into the right free placeholder.
{
 const names=p=>p.requests.filter(x=>x.updateCells&&x.updateCells.start.sheetId===1&&x.updateCells.start.columnIndex===1).length;
 const one=c.newAmStructurePlan_(g,[teams[1]]);
 assert.deepEqual(Array.from(one.placeholders),['Huntsmen']);assert.equal(names(one),12);
 const pink=c.newAmStructurePlan_(g,[{...structuredClone(teams[2]),team:'Gentle Pink'}]);
 assert.deepEqual(Array.from(pink.placeholders),['Gentle Pink']);
 assert.equal(pink.requests.filter(x=>x.updateCells&&x.updateCells.start.sheetId===5).length,0); // existing logo row reused
 // Huntsmen qualified but isn't ready: nobody else gets its block, and it can still take it itself.
 g.reserved=['Huntsmen'];
 assert.deepEqual(Array.from(c.newAmStructurePlan_(g,[teams[1]]).placeholders),['OMiT Brooklyn']);
 assert.deepEqual(Array.from(c.newAmStructurePlan_(g,[{...structuredClone(teams[1]),team:'Huntsmen'}]).placeholders),['Huntsmen']);
 g.reserved=[];
 g.installedTeams=['Huntsmen'];
 assert.deepEqual(Array.from(c.newAmStructurePlan_(g,[teams[1]]).placeholders),['OMiT Brooklyn']);
 // Purj is still listed in the Huntsmen placeholder: his new team must take that block, or wait.
 g.installedTeams=[];
 assert.deepEqual(Array.from(c.newAmStructurePlan_(g,[transfer[0]]).placeholders),['Huntsmen']);
 const split=structuredClone(transfer[0]);split.players[1]={...split.players[1],player:'DiamondCon',playerId:'67',priorAppearances:1};
 const wait=c.newAmStructurePlan_(g,[split]);
 assert.equal(wait.status,'STAGING_LAYOUT_DEFERRED');assert.deepEqual(Array.from(wait.deferred),['New transfer team']);assert.equal(wait.requests.length,0);
 // A team that already owns an installed block but changed its roster: fail closed.
 put(g.logos,45,1,'Installed X');put(g.logos,45,2,'=IMAGE("x")',true);
 const gg=g.blocks[3].sections.HP.header-1;put(g.score,gg,13,logo(45),true);
 assert.throws(()=>c.newAmStructurePlan_(g,[{...structuredClone(teams[0]),team:'Installed X'}]),/roster changed/);
 assert.deepEqual(Array.from(c.newAmStructurePlan_(g,[teams[1],teams[2],teams[3]]).placeholders),['Huntsmen','OMiT Brooklyn','Gentle Pink']);
 put(g.score,gg,13,logo(32),true);put(g.logos,45,1,'');put(g.logos,45,2,'',true);
 console.log('PASS incremental placement: single team, same-name requalifier, installed-team skip, returning-player block, deferral, changed-roster guard');
}
assert.equal(c.newAmPeriodDone_({status:'Complete'}),true);assert.equal(c.newAmPeriodDone_({status:'Final'}),true);
assert.equal(c.newAmPeriodDone_({status:'Active'}),false);assert.equal(c.newAmPeriodDone_({status:'Ready'}),false);
console.log('PASS Season Setup "Complete" counts as a finished prior period');

// Template row archived by an earlier transfer: fall back to another verified row.
{
 put(g.avg,123,2,'AM transfer archive: Tmpl');for(let col=3;col<=11;col++)put(g.avg,123,col,'',true);
 put(g.avg,126,2,'Tmpl2');put(g.avg,126,2,'=min1.1!B361',true);put(g.list,63,12,'=average2.0!B126',true);
 for(let col=3;col<=11;col++)put(g.avg,126,col,'=IFERROR(AVERAGE(FILTER($M126:$CG126,$M121:$CG121<>"")),"")',true);
 for(let col=13;col<=19;col++)put(g.list,63,col,'=IFERROR(AVERAGE(FILTER(average2.0!$M126:$CG126,average2.0!$M121:$CG121<>"")),"")',true);
 const p2=c.newAmStructurePlan_(g,[teams[1]]),w=p2.requests.filter(x=>x.updateCells).map(x=>x.updateCells);
 const f=(id,col)=>w.filter(x=>x.start.sheetId===id&&x.start.columnIndex===col).map(x=>x.rows[0].values[0].userEnteredValue.formulaValue).filter(Boolean);
 const avgC=f(2,2),listM=f(3,12);assert.equal(avgC.length,4);assert.equal(listM.length,4);
 assert.ok(avgC.every(x=>!/\$M126:|\$M121:/.test(x)));assert.ok(listM.every(x=>!/\$M126:|\$M121:/.test(x)));
 put(g.list,63,12,'',true);put(g.list,50,12,'',true);assert.throws(()=>c.newAmStructurePlan_(g,[teams[1]]),/template row/);
 console.log('PASS template fallback after the template player was transferred; no stale row references');
}
