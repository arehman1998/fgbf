// Windows: run with Node from outside the clasp project. No deployment or pickups.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {execSync} = require('node:child_process'), crypto = require('node:crypto');
const id = '1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD';
const base = 'https://raw.githubusercontent.com/arehman1998/fgbf/28b5e1b5b28e7435cf5585930b7ea1029a5bbcc3/feed/';
const hash = s => crypto.createHash('sha256').update(s.replace(/\r\n/g,'\n').trim()).digest('hex');
function check(ok,msg){if(!ok) throw Error(msg);}
async function download(file,expected) {
  const response = await fetch(base+file);
  check(response.ok,'Download failed: '+file+' '+response.status);
  const text = await response.text();
  check(hash(text)===expected,'Unexpected download: '+file);
  return text;
}
async function install(){
  const patched = await download('Moves.gs','029c4f8ce5b68865544723c02fd8304114f1bdc710e126648021cc94b8201988');
  const manifest = JSON.parse(await download('appsscript.json','f83a5f74a3b785b3cd3e2b8676fd44289055013b289c117b14fbe319f5cb4f9c'));
  const root = fs.mkdtempSync(path.join(os.homedir(),'FGBF-fix-'));
  const backup = path.join(root,'backup'), stage = path.join(root,'stage');
  fs.mkdirSync(backup);
  execSync('clasp.cmd clone '+id,{cwd:backup,stdio:'inherit'});
  console.log('Live backup:',backup);
  check(JSON.parse(fs.readFileSync(path.join(backup,'.clasp.json'))).scriptId===id,'Wrong project');
  const files = fs.readdirSync(backup);
  check(files.includes('Moves.js') && files.filter(f=>f.endsWith('.js')).length===16,'Script inventory changed. Stop for review.');
  const original = fs.readFileSync(path.join(backup,'Moves.js'),'utf8');
  check(hash(original)==='1448068188c9ec090e5e695dfaf84a99c70ff761bd7c5688bf30a9c10e0b7ceb' || hash(original)==='133b24d5891935137c310251d3137a6fd6dc06a93d4a217c47a0880084c0e44d','Live Moves.js differs from reviewed source. No push. Compare first.');
  const current = JSON.parse(fs.readFileSync(path.join(backup,'appsscript.json'),'utf8'));
  current.dependencies ||= {};
  current.dependencies.enabledAdvancedServices ||= [];
  const services = current.dependencies.enabledAdvancedServices;
  check(Array.isArray(services) && !services.some(s=>(s.userSymbol==='Sheets'||s.serviceId==='sheets') && !(s.serviceId==='sheets'&&s.userSymbol==='Sheets'&&s.version==='v4')),'Review existing Sheets service first');
  check(current.oauthScopes?.includes('https://www.googleapis.com/auth/spreadsheets'),'Missing Sheets scope');
  if (!services.some(s=>s.userSymbol==='Sheets')) services.push(manifest.dependencies.enabledAdvancedServices[0]);
  fs.cpSync(backup,stage,{recursive:true});
  fs.writeFileSync(path.join(stage,'Moves.js'),patched);
  fs.writeFileSync(path.join(stage,'appsscript.json'),JSON.stringify(current,null,2));
  execSync('node --check Moves.js',{cwd:stage,stdio:'inherit'});
  console.log('Staged only. To save to Apps Script, run:');
  console.log("Set-Location -LiteralPath '"+stage.replaceAll("'","''")+"'");
  console.log('clasp.cmd push --force');
}
install().catch(e=>{console.error(e.message);process.exitCode=1;});
