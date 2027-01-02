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
  let now = 0; const storage=new Map();
  const listen=(name,fn)=>{events[name]=fn;};
  const ctx = {
    LU:{}, TR:{}, MV:{}, crypto:require("node:crypto").webcrypto, MYKEY:"myteam", localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}, location:{hash:"#"+tab}, D:{teams,trades:[]},
    myTeam:()=>"ar", team:id=>teams.find(t=>t.id===id), tname:t=>t.id, esc:String,
    C:{lineupUrl:"mock"}, $:()=>({}), roleOf:()=>"", roleCls:()=>"", canonName:String,
    flagTag:()=>"", flagOfName:()=>"", miniFace:()=>"", startSit:()=>"", playerName:String, playerLabel:String, playerCrest:()=>"", roleBadge:()=>"", lineupWarn:()=>"", waiverCard:()=>"", waiverStrip:()=>"", movesFeed:()=>"",
    amTag:()=>"", VETOES:4, NEWLOOK:false, route(){}, console:{info(){}}, performance:{now:()=>now}, Date:{now:()=>now},
    setTimeout(){},clearTimeout(){}, window:{addEventListener:listen},document:{addEventListener:listen},
    ownerPost(body,loading) {
      assert.equal(loading,true);
      return new Promise(resolve=>requests.push({body,resolve}));
    }
  };
  vm.runInNewContext(screens+code+'\nthis.session=()=>owner;',ctx);
  function reply(i,custom) {
    const {body,resolve}=requests[i];
    resolve(custom || (body.action==="owner_session_login" ? {ok:true,verified:true,session:"a".repeat(96),until:now+1800000} : body.action==="load" ?
      {ok:true,lineup:{eligible:["A","B","C","D","E","F"],defaults:["A","B","C","D"],changes:["E"]}} :
      {ok:true,view:{roster:[body.team],reviews:[],offers:[]}}));
  }
  return {ctx,requests,reply,events,storage,advance:ms=>now+=ms};
}
(async()=>{
  for(const tab of Object.keys(actions)){
    const {ctx,requests,reply,events,advance}=setup(tab);
    for(const name of Object.keys(actions)) assert.match(ctx[name+"View"](),/id="owner-login"/);
    const ready=ctx.signInOwner(tab,"ar","test-secret");
    ctx.signInOwner(tab,"ar","test-secret");
    assert.equal(requests.length,1);
    assert.equal(requests[0].body.action,"owner_session_login");
    reply(0,{ok:true,verified:true,session:"a".repeat(96),until:1800000});await ready;
    assert.equal(requests[1].body.action,actions[tab]);
    assert.equal(requests.length,4);
    assert.deepEqual(requests.slice(1).map(x=>x.body.action).sort(),Object.values(actions).sort());
    assert.equal(ctx.session().ready,true); assert.ok(requests.slice(1).every(x=>x.body.session==="a".repeat(96)&&!("pin" in x.body)));
    assert.ok([ctx.TR.view,ctx.LU.data,ctx.MV.view].filter(Boolean).length===0);
    reply(3);reply(2);reply(1);await tick();
    assert.equal(ctx.LU.picks.join(""),"EBCD");
    for(const k of Object.keys(actions)){
      ctx.location.hash="#"+k;events.hashchange();
      assert.match(ctx[k+"View"](),/Sign out/);
      assert.doesNotMatch(ctx.ownerBar(k),/test-secret|type="password"/);
    }
    assert.equal(requests.length,4);
    advance(46000);ctx.location.hash="#lineup";ctx.LU.dirty=true;
    events.hashchange();assert.equal(requests.length,4);
    ctx.LU.dirty=false;events.hashchange();assert.equal(requests.length,5);
    reply(4);await tick();advance(1800000);events.pageshow();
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
  ready=ctx.signInOwner("trades","huq","y");reply(5);await ready;reply(6);
  reply(2);reply(3);reply(4);await tick();
  assert.equal(ctx.TR.view.roster[0],"huq");assert.equal(ctx.LU.data,null);
  reply(7,{ok:false,error:"Service unavailable"});reply(8);await tick();
  assert.equal(ctx.LU.err,true);assert.equal(ctx.MV.view.roster[0],"huq");
  assert.equal(ctx.session().team,"huq");
  console.log("PASS one failed attempt, logout, cross-team isolation and partial failure");
  const remembered=setup("signin");
  const login=remembered.ctx.signInOwner("signin","ar","private-pin",true);
  remembered.reply(0,{ok:true,verified:true,session:"b".repeat(96),until:14*86400000}); await login;
  assert.equal(remembered.ctx.location.hash,"matchup");
  assert.ok(!JSON.stringify([...remembered.storage]).includes("private-pin"));
  const saved=JSON.parse(remembered.storage.get("fgbf-owner-session-v1"));
  const reopened=setup("lineup"); reopened.storage.set("fgbf-owner-session-v1",JSON.stringify(saved));
  const restored=reopened.ctx.restoreOwner(saved);assert.equal(reopened.requests[0].body.action,"owner_session_resume");
  assert.equal(reopened.requests[0].body.pin,undefined);
  reopened.reply(0,{ok:true,verified:true,until:saved.until});await restored;
  assert.equal(reopened.ctx.session().ready,true);
  const signedOut=reopened.ctx.signOutOwner();
  assert.equal(reopened.requests[4].body.action,"owner_session_logout");
  reopened.reply(4,{ok:true,verified:true});await signedOut;
  assert.equal(reopened.ctx.session(),null);
  assert.equal(reopened.storage.has("fgbf-owner-session-v1"),false);
  console.log("PASS remembered token, reopen without PIN, revoking logout");
})().catch(e=>{console.error(e);process.exitCode=1;});

// No spreadsheet services in this context. Authentication must work without them.
{
  const server = {console};
  vm.runInNewContext(fs.readFileSync("feed/Lineups.gs","utf8"),server);
  server.checkPin_ = (team,pin) => team==="ar" && pin==="mock" ? null : "Wrong PIN.";
  const auth = pin => server.handleLineup({action:"owner_auth",team:"ar",pin});
  assert.deepEqual({...auth("mock")},{ok:true,verified:true});
  assert.equal(auth("bad").ok,false);
  server.PropertiesService={getScriptProperties:()=>({getProperty:()=>"league"})};
  const names=["A","B","C","D","E","F"];
  server.rosterRows_=()=>({ar:names.map(name=>({name}))});
  server.key_=String;
  server.Sheets={Spreadsheets:{Values:{get:id=>({values:id==="league"?[]:
    [["saved"],[],["","A","F"],["","B","former"],["","C"],["","D"]]})}}};
  const lineup=server.currentLineup_("ar");
  assert.equal(lineup.defaults.join(""),"ABCD");
  assert.equal(lineup.changes.join(""),"F");
  assert.equal(lineup.eligible.join(""),"ABCDEF");
  console.log("PASS PIN without Sheets, sparse private rows and former player filtering");
}
