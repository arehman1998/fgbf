// A tab left open reloads once when the site's files change, and picks up team pictures. Needs Playwright.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..');let bump=false;
const srv=http.createServer((q,r)=>{let f=decodeURIComponent(q.url.split('?')[0]);if(f==='/')f='/index.html';
  try{let b=fs.readFileSync(path.join(root,f));if(f==='/index.html'&&bump)b=String(b).replace(/app\.js\?v=\d+/,'app.js?v=999999999999');
    r.writeHead(200,{'content-type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'}[path.extname(f)]||'application/octet-stream'});r.end(b);}
  catch{r.writeHead(404);r.end();}});
(async()=>{await new Promise(ok=>srv.listen(0,ok));const b=await chromium.launch(),p=await b.newPage({serviceWorkers:'block',viewport:{width:360,height:800}});
  await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
  await p.clock.install();let loads=0;p.on('load',()=>loads++);
  await p.goto(`http://localhost:${srv.address().port}/`);
  const back=async()=>{await p.clock.fastForward(61000);await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await new Promise(ok=>setTimeout(ok,700));};
  await back();assert.equal(loads,1,'same files: no reload');
  bump=true;
  await p.evaluate(()=>{const i=document.createElement('input');i.id='typed';i.value='half a message';document.body.appendChild(i);});
  await back();assert.equal(loads,1,'something typed: wait');
  await p.evaluate(()=>document.getElementById('typed').remove());
  await back();assert.equal(loads,2,'new files: reload');
  await back();assert.equal(loads,2,'once per version');
  await b.close();srv.close();console.log('site update: ok');})().catch(e=>{console.error(e);process.exit(1);});
