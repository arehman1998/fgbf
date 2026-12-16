const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = vm.createContext({window:{}, console});
for(const f of ['feed/Stats.gs','feed/AverageFill.gs','js/feedmap.js']) vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
for(const ordered of [false,true]){
  const lay={bo7Ordered:ordered};
  assert.equal(ctx.statsPts_(14,lay),83);
  assert.equal(ctx.statsPts_(15,lay),ordered?88:110);
  assert.equal(ctx.statsPts_(16,lay),115);
  const final=Array.from(ctx.statsGfPts_(lay));
  assert.deepEqual(final,ordered?[98,103,108]:[93,98,103]);
  const sc=Array.from({length:32},()=>Array(150).fill(''));
  sc[24][ordered?94:89]='BEST OF 7 • GRAND FINAL';
  const hdr=sc[26], player=sc[27]; hdr[3]='HP'; player[1]='Sample';
  const block=(pts,marker,opp,k)=>{
    if(opp)hdr[pts-5]=opp;
    hdr[pts-4]=marker; hdr[pts-1]=1;
    player[pts-4]=k; player[pts-3]=10; player[pts-2]=20; player[pts-1]=2*k-8;
  };
  block(83,'↓','TOR',20);
  block(ctx.statsPts_(15,lay),'↓',null,25);
  block(final[0],'HP · Map 1','FV',15);
  block(final[1],'HP · Map 4',null,12);
  const maps=ctx.window.FGBF_SCORING_PLAYERS(sc).sample.modes[0].maps;
  const actual=Array.from(maps,m=>[m[0],m[6],m[7],m[1]]);
  assert.deepEqual(actual.filter(m=>m[1]===8),[['TOR',8,0,20],['TOR',8,1,25]]);
  assert.deepEqual(actual.filter(m=>m[1]==='Final'),[['FV','Final',0,15],['FV','Final',1,12]]);
  const formula=ctx.averageBo7Formula_('min1.1',27,34,41,28,35,42,final);
  assert(formula.includes('IFERROR(IF(AND('));
  const letters=final.map(c=>ctx.colLetter_(c));
  assert(formula.includes(letters[2]+'34>0'));
  assert(formula.includes(letters[2]+'35*'));
  assert(formula.includes(letters[1]+'42'));
  assert(!formula.includes(letters[2]+'42'));
}
console.log('BO7 layout, matchup decoding, and weighted final formulas passed.');

// Native in-cell team logos are not match data. Accept only the expected
// logo row/column and reject numbers, text, other objects, or images elsewhere.
const imageType = Symbol('IMAGE');
ctx.SpreadsheetApp = {ValueType:{IMAGE:imageType}};
const logoRows = {26:true,33:true,114:true};
const image = {valueType:imageType};
assert.equal(ctx.kickoffTemplateLogo_(image,26,88,logoRows),true);
assert.equal(ctx.kickoffTemplateLogo_(image,33,88,logoRows),true);
for (const [value,row,col] of [[image,27,88],[image,26,87],[1,26,88],['logo',26,88],[{},26,88],[null,26,88]]) {
  assert.equal(ctx.kickoffTemplateLogo_(value,row,col,logoRows),false);
}
console.log('Decorative CJ logos accepted; unexpected image positions and raw stats rejected.');
