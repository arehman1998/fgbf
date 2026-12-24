// Both feed readers must build the same feed from the same workbook.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const book={
  'Lineup Center':{rows:60,cols:15,v:{'1,1':'x','2,1':'Kickoff • min1.1'}},
  'average2.0':{rows:40,cols:30,v:{'3,3':'avg','3,2':'',"4,2":'Scrap','4,3':'10.5'},f:{'3,2':"='Season Setup'!$B$29"}},
  'Season Setup':{rows:60,cols:8,v:{'2,1':'Kickoff','29,1':'FaZe Vegas'},f:{'29,2':'=IMAGE("https://x/l.png")'}},
  'Standings 2.0':{rows:50,cols:23,v:{'1,1':'Owner','2,1':'AR','2,17':'101.00'},n:{'2,17':101.004}},
  'min1.1':{rows:30,cols:20,v:{'2,2':'Scrap'}},
};
const size=(t,r,c,nr,nc)=>[Math.min(nr,book[t].rows-r+1),Math.min(nc,book[t].cols-c+1)];
const cell=(t,kind,y,x)=>{const k=y+','+x,b=book[t];
  if(kind==='f')return b.f?.[k]||'';if(kind==='n'&&b.n&&k in b.n)return b.n[k];return b.v[k]??'';};
const grid=(t,kind,r,c,nr,nc)=>Array.from({length:nr},(_,y)=>Array.from({length:nc},(_,x)=>cell(t,kind,r+y,c+x)));
const sheet=t=>book[t]&&{getMaxRows:()=>book[t].rows,getMaxColumns:()=>book[t].cols,getRange:(r,c,nr,nc)=>({
  getDisplayValues:()=>grid(t,'v',r,c,nr,nc),getValues:()=>grid(t,'n',r,c,nr,nc),getFormulas:()=>grid(t,'f',r,c,nr,nc)})};
let calls=0,broken=false;
// The API: plain values where there's no formula, and trailing blanks dropped.
const cut=rows=>{rows=rows.map(r=>{let n=r.length;while(n&&r[n-1]==='')n--;return r.slice(0,n);});let m=rows.length;while(m&&!rows[m-1].length)m--;return rows.slice(0,m);};
const api={get:()=>{if(broken)throw Error('api down');return {sheets:Object.entries(book).map(([title,b])=>({properties:{title,gridProperties:{rowCount:b.rows,columnCount:b.cols}}}))};},
  Values:{batchGet:(_,o)=>{calls++;return {valueRanges:o.ranges.map(a=>{const m=a.match(/^'(.*)'!R(\d+)C(\d+):R(\d+)C(\d+)$/),t=m[1],[r,c,r2,c2]=m.slice(2).map(Number);
    const rows=grid(t,o.valueRenderOption==='UNFORMATTED_VALUE'?'n':'v',r,c,r2-r+1,c2-c+1);
    if(o.valueRenderOption==='FORMULA')rows.forEach((row,y)=>row.forEach((_,x)=>{row[x]=cell(t,'f',r+y,c+x)||row[x];}));
    return {values:cut(rows)};})};}}};
let points;
const c={console:{log(){},error(){}},Sheets:{Spreadsheets:api},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='SHEET_ID'?'id':null,getProperties:()=>({})})},
  SpreadsheetApp:{openById:()=>({getSheetByName:t=>sheet(t)||null})},
  DriveApp:{getFileById:()=>({getLastUpdated:()=>0})},Utilities:{formatDate:()=>'2026-12-24T00:00:00-05:00'},
  estimates_:()=>null,allPlay_:r=>{points=r[0][4];return null;},gradesFeed_:()=>null,cachedTransfers_:()=>[],
  newAmTrustedLogo_:()=>true,CacheService:{getScriptCache:()=>({get:()=>'[]',put(){}})}};
vm.createContext(c);
for(const f of ['Code','FastRead'])vm.runInContext(fs.readFileSync(`feed/${f}.gs`,'utf8'),c);
const plain=x=>JSON.parse(JSON.stringify(x));
const slow=plain(c.buildRawFrom_('id',c.sheetReader_('id')));assert.equal(points,101.004);
points=0;const fast=plain(c.buildRaw());assert.equal(points,101.004);
assert.deepEqual(fast,slow);assert.equal(calls,4);
assert.equal(fast.raw.scoring[1][1],'Scrap');assert.equal(fast.raw.teamAssets[0][0],'FaZe Vegas');assert.equal(fast.raw.avgForms[2][1],"='Season Setup'!$B$29");
broken=true;assert.deepEqual(plain(c.buildRaw()),slow);
console.log('PASS both feed readers build the same feed; a failed quick read falls back');
