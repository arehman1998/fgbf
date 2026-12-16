// Deterministic read requests with deliberately reordered replies. No live league traffic.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const app = fs.readFileSync("js/app.js", "utf8");
const code = app.slice(app.indexOf("  const ownerTabs ="),app.indexOf("  const mvOpt ="));
const screens = ["lineupView","tradesView","movesView"].map(fn=>{
  const start=app.indexOf("  function "+fn+"()");
  assert.ok(start>0);
  return app.slice(start,app.indexOf("\n  }",start)+4);
}).join("\n");
const tick = () => new Promise(resolve => setImmediate(resolve));
const actions = {lineup:"load",trades:"trade_load",moves:"moves_load"};
function setup(tab) {
  const requests=[], events={}, teams=[{id:"ar"},{id:"huq"}];
  let now = 0;
  const listen=(name,fn)=>{events[name]=fn;};
  const ctx = {
    LU:{}, TR:{}, MV:{}, location:{hash:"#"+tab}, D:{teams,trades:[]},
    myTeam:()=>"ar", team:id=>teams.find(t=>t.id===id), tname:t=>t.id, esc:String,
    C:{lineupUrl:"mock"}, $:()=>({}), roleOf:()=>"", roleCls:()=>"", canonName:String,
    flagTag:()=>"", flagOfName:()=>"", miniFace:()=>"", startSit:()=>"", playerName:String, playerLabel:String, playerCrest:()=>"", roleBadge:()=>"", lineupWarn:()=>"", waiverCard:()=>"", waiverStrip:()=>"", movesFeed:()=>"",
    amTag:()=>"", VETOES:4, route(){}, console:{info(){}}, performance:{now:()=>now}, Date:{now:()=>now},
    setTimeout(){},clearTimeout(){}, window:{addEventListener:listen},document:{addEventListener:listen},
    ownerPost(body,loading) {
      assert.equal(loading,true);
      return new Promise(resolve=>requests.push({body,resolve}));
    }
  };
  vm.runInNewContext(screens+code+'\nthis.session=()=>owner;',ctx);
  function reply(i,custom) {
    const {body,resolve}=requests[i];
    resolve(custom || (body.action==="load" ?
      {ok:true,lineup:{eligible:["A","B","C","D","E","F"],defaults:["A","B","C","D"],changes:["E"]}} :
      {ok:true,view:{roster:[body.team],reviews:[],offers:[]}}));
  }
  return {ctx,requests,reply,events,advance:ms=>now+=ms};
}
(async()=>{
  for(const tab of Object.keys(actions)){
    const {ctx,requests,reply,events,advance}=setup(tab);
    for(const name of Object.keys(actions)) assert.match(ctx[name+"View"](),/id="owner-login"/);
    const ready=ctx.signInOwner(tab,"ar","test-secret");
    ctx.signInOwner(tab,"ar","test-secret");
    assert.equal(requests.length,1);
    assert.equal(requests[0].body.action,actions[tab]);
    reply(0);await ready;
    assert.equal(requests.length,3);
    assert.deepEqual(requests.map(x=>x.body.action).sort(),Object.values(actions).sort());
    assert.equal(ctx.session().ready,true);
    assert.ok([ctx.TR.view,ctx.LU.data,ctx.MV.view].filter(Boolean).length===1);
    reply(2);reply(1);await tick();
    assert.equal(ctx.LU.picks.join(""),"EBCD");
    for(const k of Object.keys(actions)){
      ctx.location.hash="#"+k;events.hashchange();
      assert.match(ctx[k+"View"](),/Sign out/);
      assert.doesNotMatch(ctx.ownerBar(k),/test-secret|type="password"/);
    }
    assert.equal(requests.length,3);
    advance(46000);ctx.location.hash="#lineup";ctx.LU.dirty=true;
    events.hashchange();assert.equal(requests.length,3);
    ctx.LU.dirty=false;events.hashchange();assert.equal(requests.length,4);
    reply(3);await tick();advance(1800000);events.pageshow();
    assert.equal(ctx.session(),null);
    assert.ok(!ctx.LU.data && !ctx.TR.view && !ctx.MV.view);
    console.log("PASS first screen, background loads, warm navigation, draft, expiry",tab);
  }
  const {ctx,requests,reply}=setup("moves");
  let ready=ctx.signInOwner("moves","ar","wrong");
  reply(0,{ok:false,error:"Wrong PIN."});await ready;
  assert.equal(requests.length,1);assert.equal(ctx.session(),null);
  assert.match(ctx.ownerBar("moves"),/Wrong PIN/);
  ready=ctx.signInOwner("moves","ar","x");reply(1);await ready;
  ctx.clearOwner();
  ready=ctx.signInOwner("trades","huq","y");reply(4);await ready;
  reply(2);reply(3);await tick();
  assert.equal(ctx.TR.view.roster[0],"huq");assert.equal(ctx.LU.data,null);
  reply(5,{ok:false,error:"Service unavailable"});reply(6);await tick();
  assert.equal(ctx.LU.err,true);assert.equal(ctx.MV.view.roster[0],"huq");
  assert.equal(ctx.session().team,"huq");
  console.log("PASS one failed attempt, logout, cross-team isolation and partial failure");
})().catch(e=>{console.error(e);process.exitCode=1;});
