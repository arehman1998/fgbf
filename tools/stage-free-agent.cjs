// Windows: run with Node from outside the clasp project. No deployment or pickups.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {execSync} = require('node:child_process'), crypto = require('node:crypto');
const id = '1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD';
const base = 'https://raw.githubusercontent.com/arehman1998/fgbf/e4712ea448d8ae60255916d3993469fef5cab4ed/feed/';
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
  const patched = await download('Moves.gs','12c069e182b180621a8a31dee2289006183a4a37622db4c28beadeb048491f45');
  const code = await download('Code.gs','ef9f5ecf7d56903ddd286f8873fc4645fb6e45e56e6b7da088291895752b9fbb');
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
  check(hash(fs.readFileSync(path.join(backup,'Code.js'),'utf8'))==='ef9f5ecf7d56903ddd286f8873fc4645fb6e45e56e6b7da088291895752b9fbb','Live Code.js differs. No push.');
  check(hash(original)==='2c5eb323fdeb91eb64b3e2e2f27169474327a596e5fa55a549fb7105beae06e3','Live Moves.js differs from reviewed source. No push. Compare first.');
  const current = JSON.parse(fs.readFileSync(path.join(backup,'appsscript.json'),'utf8'));
  current.dependencies ||= {};
  current.dependencies.enabledAdvancedServices ||= [];
  const services = current.dependencies.enabledAdvancedServices;
  check(Array.isArray(services) && !services.some(s=>(s.userSymbol==='Sheets'||s.serviceId==='sheets') && !(s.serviceId==='sheets'&&s.userSymbol==='Sheets'&&s.version==='v4')),'Review existing Sheets service first');
  check(current.oauthScopes?.includes('https://www.googleapis.com/auth/spreadsheets'),'Missing Sheets scope');
  if (!services.some(s=>s.userSymbol==='Sheets')) services.push(manifest.dependencies.enabledAdvancedServices[0]);
  fs.cpSync(backup,stage,{recursive:true});
  fs.writeFileSync(path.join(stage,'Code.js'),code);
  execSync('node --check Code.js',{cwd:stage,stdio:'inherit'});
  fs.writeFileSync(path.join(stage,'Moves.js'),patched);
  fs.writeFileSync(path.join(stage,'appsscript.json'),JSON.stringify(current,null,2));
  execSync('node --check Moves.js',{cwd:stage,stdio:'inherit'});
  if(process.argv.includes('--push')){
    execSync('clasp.cmd push --force',{cwd:stage,stdio:'inherit'});
    console.log('Saved. Run previewPickupSpeed before updating the existing deployment.');
    return;
  }
  console.log('Staged only. To save to Apps Script, run:');
  console.log("Set-Location -LiteralPath '"+stage.replaceAll("'","''")+"'");
  console.log('clasp.cmd push --force');
}
install().catch(e=>{console.error(e.message);process.exitCode=1;});
