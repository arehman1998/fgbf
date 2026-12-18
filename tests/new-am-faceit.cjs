const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=vm.createContext({console});
vm.runInContext(fs.readFileSync('feed/NewAmFaceit.gs','utf8'),c);
const seed={organizer:'activision',game:'cod'}, now=new Date('2027-01-06T22:00:00Z');
const period={id:'min1.2',start:'2027-01-08',end:'2027-01-10'};
const actual={championship_id:'qualifier',organizer_id:seed.organizer,game_id:seed.game,
  name:'Call of Duty NA Challengers Minor I Qualifier',championship_start:Date.parse('2027-01-05T17:00:00Z')/1000,status:'finished'};
const ranks=[1,2,3,4].map(n=>({bounds:{left:n,right:n},placements:[{id:'team'+n,name:'Team '+n,type:'team'}]}));
const subs=[1,2,3,4].map(n=>{
 const ids=[1,2,3,4].map(i=>'faceit-'+n+'-'+i);
 return {roster:ids,substitutes:['bench-'+n],team:{team_id:'team'+n,name:'Team '+n,members:ids.map((id,i)=>({user_id:id,nickname:'Player '+n+'-'+i})).concat([{user_id:'bench-'+n,nickname:'Bench'}])}};
});
let calls=[];
function get(path,q) {
 calls.push([path,q]);
 if(path.endsWith('/championships'))return {items:[actual,{...actual,championship_id:'cup',name:'Call of Duty NA Challengers Cup 4 Day 2'},{...actual,championship_id:'elite',name:'Call of Duty Elite Season 1'},{...actual,championship_id:'open',name:'Call of Duty Challengers Open'},{...actual,championship_id:'unofficial',organizer_id:'other'}]};
 if(path==='/championships/qualifier')return actual;
 if(path.endsWith('/results'))return {items:ranks};
 if(path.endsWith('/subscriptions'))return {items:subs};
 throw Error(path);
}
let r=c.newAmFaceitReport_(get,seed,[period],now,{});
assert.equal(r.status,'MONITORING');assert.equal(calls.length,1);
assert.deepEqual(Array.from(r.competitions,x=>x.type),['minor-qualifier','cup','elite','open']);
assert.equal(r.qualified.length,0);
r=c.newAmFaceitReport_(get,seed,[period],now,{'min1.2':'qualifier'});
assert.equal(r.status,'QUALIFIER_ROSTERS_FOUND');assert.equal(r.qualified.length,4);
assert.equal(r.qualified[0].players.length,4);assert.equal(r.qualified[0].players[0].faceitId,'faceit-1-1');
assert.equal(r.qualified[0].qualificationVerified,undefined);
assert.equal(c.newAmFaceitReport_(get,seed,[{...period,ev:'1246'}],now,{}).status,'QUALIFIER_ROSTERS_FOUND');
const split=(path,q)=>path.endsWith('/championships')?{items:[{...actual,name:actual.name+' Day 1'}]}:get(path,q);
assert.equal(c.newAmFaceitReport_(split,seed,[{...period,ev:'1246'}],now,{}).status,'QUALIFIER_ID_REVIEW');
assert.throws(()=>c.newAmFaceitTopFour_(ranks.slice(0,3)),/Four confirmed/);
assert.throws(()=>c.newAmFaceitTopFour_([...ranks.slice(0,3),{bounds:{left:4,right:5},placements:[]}]),/Unresolved/);
assert.equal(c.newAmFaceitTopFour_([...ranks.slice(0,2),{bounds:{left:3,right:4},placements:ranks.slice(2).flatMap(g=>g.placements)}]).length,4);
assert.throws(()=>c.newAmFaceitRosters_(c.newAmFaceitTopFour_(ranks),subs.slice(0,3)),/subscription/);
assert.throws(()=>c.newAmFaceitRosters_(c.newAmFaceitTopFour_(ranks),[{...subs[0],roster:[...subs[0].roster.slice(0,3),'bench-1']},...subs.slice(1)]),/identity/);
assert.throws(()=>c.newAmFaceitPages_(()=>({items:[1,2]}),'/test',2,2),/page limit/);
const pending=(path,q)=>path==='/championships/qualifier'?{...actual,status:'ongoing'}:get(path,q);
assert.equal(c.newAmFaceitReport_(pending,seed,[period],now,{'min1.2':'qualifier'}).status,'WAITING_FOR_FINAL_QUALIFIER');
const wrong=(path,q)=>path==='/championships/qualifier'?{...actual,name:'Call of Duty Challengers Cup 4'}:get(path,q);
assert.throws(()=>c.newAmFaceitReport_(wrong,seed,[period],now,{'min1.2':'qualifier'}),/official pre-event/);
assert.throws(()=>c.newAmFaceitClient_('',()=>{}),/missing/);
let opts;
let api=c.newAmFaceitClient_('secret-test-key',(url,o)=>{opts=o;return {getResponseCode:()=>429};});
assert.throws(()=>api('/championships/abc',{}),/^Error: FACEIT HTTP 429$/);
assert.equal(opts.headers.Authorization,'Bearer secret-test-key');assert.equal(opts.followRedirects,false);
assert.throws(()=>api('/other/abc',{}),/Unexpected/);
console.log('PASS official FACEIT inventory, four qualified teams, registered roster IDs, ambiguity, source scope, auth and bounded pagination');
