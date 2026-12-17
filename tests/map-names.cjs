const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const c = vm.createContext({});
vm.runInContext(fs.readFileSync('feed/Stats.gs','utf8'),c);
const grid = () => Array.from({length:40},()=>Array(150).fill(''));
const lay = {vals:grid(),forms:grid(),nc:150,bo7Ordered:true};
const plan = () => ({writes:[],issues:[]});
const source = {map:{name:'Raid'}};
function check(pts,marker,old,form,game,expected) {
  let p=plan(), r=27;
  lay.vals[r-1][pts-4]=marker;
  lay.vals[r-1][pts-3]=old;
  lay.forms[r-1][pts-3]=form;
  c.statsMapLabel_('min1.1',lay,r,pts,game,'match map',p);
  assert.equal(p.writes.length,expected);
  if(expected) {assert.equal(p.writes[0].col,pts-2);assert.equal(p.writes[0].row,r);assert.equal(p.writes[0].val,'Raid');assert.equal(p.writes[0].formula,false);}
  return p;
}
assert.equal(check(13,'↓','a','',source,1).issues.length,0);
assert.equal(check(18,'↓','','',source,1).issues.length,0);
assert.equal(check(c.statsPts_(15,lay),'↓','','',source,1).issues.length,0);
for(const pts of c.statsGfPts_(lay)) check(pts,'HP · Map 1','','',source,1);
check(13,'↓','Raid','',source,0);
assert.equal(check(13,'↓','Other map','',source,0).issues.length,1);
assert.equal(check(13,'↓','a','=A1',source,0).issues.length,1);
assert.equal(check(13,'','a','',source,0).issues.length,1);
assert.equal(check(13,'↓',42,'',source,0).issues.length,1);
assert.equal(check(13,'↓','','',{map_id:2},0).issues.length,1);
assert.equal(check(13,'↓','','',{map_name:'Raid',map:{name:'Other'}},0).issues.length,1);
assert.equal(c.statsMapName_({map_name:'Raid'}),'Raid');
assert.equal(c.statsMapName_({map:'Raid'}),'Raid');
assert.equal(c.statsMapName_({map_name:'=CMD()'}),'');
console.log('PASS map names: header coordinates, placeholder, BO5/BO7 and reordered overflow, idempotency, existing values/formulas, unknown and conflicting source fields.');
// Real fill path: two teams, four players each. Labels follow the identical
// map block mapping used for counts, but are not scoring writes.
const full={vals:Array.from({length:60},()=>Array(150).fill('')),forms:Array.from({length:60},()=>Array(150).fill('')),nc:150,bo7Ordered:true,teams:[]};
let records=[];
for(let t=0;t<2;t++){
  const header=3+t*20, players=[], names={};
  full.vals[header-1][9]='↓';
  for(let j=0;j<4;j++){
    const name='Player'+t+j;
    players.push({row:header+j+1,key:name.toLowerCase()});
    names[name.toLowerCase()]=1;
    records.push({team_id:t+1,player_tag:name,kills:5,deaths:3,hill_time:10});
  }
  full.teams.push({names,sections:{HP:{header,players}}});
}
let out={writes:[],issues:[]}, labels=plan();
c.statsFillTab_('min1.1',full,[{id:1,best_of:5,status:'live',team_1_id:1,team_2_id:2,team1:{name:'A'},team2:{name:'B'},games:[{mode_id:1,game_num:1,winner_id:1,map:{name:'Raid'},player_stats:records}]}],{},out,labels);
assert.equal(labels.writes.length,2);
assert(labels.writes.every(w=>w.col===11));
assert(!out.writes.some(w=>w.col===11 && (w.row===3||w.row===23)));
console.log('PASS live map-name planning uses both teams and leaves scoring writes separate.');

assert.equal(c.statsMapName_({map_id:10,maps:{id:10,name:'Raid'}}),'Raid');
assert.equal(c.statsMapName_({map_id:10,maps:{map_name:'Raid'}}),'Raid');
assert.equal(c.statsMapName_({map_id:10,maps:[{id:11,name:'Other'},{id:10,name:'Raid'}]}),'Raid');
assert.equal(c.statsMapName_({map_id:10,maps:[{id:11,name:'Other'}]}),'');
assert.equal(c.statsMapName_({map_id:10,maps:[{name:'Raid'},{name:'Other'}]}),'');
assert.equal(c.statsMapName_({map_id:10,maps:{id:10,name:'Raid'},map_name:'Other'}),'');
assert.equal(check(13,'↓','a','',{map_id:10,maps:{id:10,name:'Raid'}},1).issues.length,0);
console.log('PASS plural BP maps join, exact ID selection, conflicting names and mismatched IDs.');

const hj = {mode_id:7,maps:{name:'Raid'}};
const hjLayout = {vals:grid(),forms:grid(),nc:150};
const h=27, pts=23, r=h-1;
hjLayout.vals[r][3]='HJ'; hjLayout.vals[r][18]='HOU';
hjLayout.vals[r][22]=1; hjLayout.forms[r][21]="='Season Setup'!$B$34";
function hjCheck(game, logoRow, expected) {
  const p=plan();
  c.statsMapLabel_('min1.1',hjLayout,h,pts,game,'match HJ map',p,logoRow);
  assert.equal(p.writes.length,expected);
  if(expected) {assert.equal(p.writes[0].col,21);assert.equal(p.writes[0].val,'Raid');}
}
hjCheck(hj,34,1);
hjCheck(hj,35,0);
hjCheck({...hj,mode_id:1},34,0);
hjLayout.vals[r][22]=0; hjCheck(hj,34,0); hjLayout.vals[r][22]=1;
hjLayout.forms[r][19]='=A1'; hjCheck(hj,34,0); hjLayout.forms[r][19]='';
hjLayout.vals[r][20]='Other'; hjCheck(hj,34,0); hjLayout.vals[r][20]='';
hjLayout.forms[r][20]='=A1'; hjCheck(hj,34,0); hjLayout.forms[r][20]='';
hjLayout.vals[r][18]=''; hjCheck(hj,34,0);
console.log('PASS verified missing Hijack arrow layout and rejection of mismatched logo, mode, count, opponent or protected destination.');

const winPlan={writes:[],colors:[],issues:[]}, losePlan={writes:[],colors:[],issues:[]};
hjLayout.vals[r][18]='HOU';
c.statsMapLabel_('min1.1',hjLayout,h,pts,{...hj,winner_id:1},'map',winPlan,34,1,[1,2]);
c.statsMapLabel_('min1.1',hjLayout,h,pts,{...hj,winner_id:1},'map',losePlan,34,2,[1,2]);
assert.equal(winPlan.colors[0].hex,'#d9ead3');
assert.equal(losePlan.colors[0].hex,'#f4cccc');
assert.equal(winPlan.colors[0].col,21);
hjLayout.vals[r][20]='Raid';
hjLayout.mapBackgrounds=grid(); hjLayout.mapBackgrounds[r][20]='#d9ead3';
const same={writes:[],colors:[],issues:[]};
c.statsMapLabel_('min1.1',hjLayout,h,pts,{...hj,winner_id:1},'map',same,34,1,[1,2]);
assert.equal(same.writes.length,0); assert.equal(same.colors.length,0);
const correction={writes:[],colors:[],issues:[]};
c.statsMapLabel_('min1.1',hjLayout,h,pts,{...hj,winner_id:2},'map',correction,34,1,[1,2]);
assert.equal(correction.writes.length,0);assert.equal(correction.colors[0].hex,'#f4cccc');
const unknown={writes:[],colors:[],issues:[]};
c.statsMapLabel_('min1.1',hjLayout,h,pts,{...hj,winner_id:3},'map',unknown,34,1,[1,2]);
assert.equal(unknown.colors.length,0);assert.equal(unknown.issues.length,1);
const calls=[];
c.statsApplyMapColors_({getRangeList(cells){return {setBackground(hex){calls.push([Array.from(cells),hex]);}};}},[...winPlan.colors,...losePlan.colors]);
assert.equal(calls.length,2);assert.equal(calls[0][0][0],'U27');
console.log('PASS per-map opposing win/loss backgrounds, idempotency, winner correction, unknown winner, grouped formatting.');
