/**
 * Staged Minor I structural installer. Only fills a copied workbook, prior to
 * the event, with four verified teams; reuses the unplayed AM placeholders.
 * Historical scores/average rows are never repurposed. AverageFill will create
 * per-series columns/formulas once play starts. Unknown or transferred-returner templates
 * fail closed. No owner messages or waiver ledger writes during installation.
 */
function newAmTrustedLogo_(url) {
  return typeof url==='string' && url.length<=1000 &&
    /^https:\/\/(?:dfpiiufxcciujugzjvgx\.supabase\.co\/storage\/v1\/object\/public\/teams\/|images\.blz-contentstack\.com\/v3\/assets\/)[A-Za-z0-9_./%()@?&=+~-]+$/i.test(url);
}
function newAmStructureGrid_(sh,rows,cols) {
  var nr=Math.min(rows,sh.getMaxRows()),nc=Math.min(cols,sh.getMaxColumns()),r=sh.getRange(1,1,nr,nc);
  return {id:sh.getSheetId(),rows:sh.getMaxRows(),cols:sh.getMaxColumns(),v:r.getValues(),f:r.getFormulas()};
}
function newAmStructurePlan_(g,teams) {
  var req=[],a=g.avg,l=g.list,m=g.mapping,s=g.score,z=g.logos;
  function v(t,r,c){return (t.v[r-1]||[])[c-1];}
  function f(t,r,c){return (t.f[r-1]||[])[c-1];}
  function empty(t,r,c){var x=v(t,r,c);return (x===''||x==null)&&!f(t,r,c);}
  function cell(t,r,c,value,formula){
    req.push({updateCells:{start:{sheetId:t.id,rowIndex:r-1,columnIndex:c-1},rows:[{values:[{userEnteredValue:formula?{formulaValue:value}:{stringValue:String(value)}}]}],fields:'userEnteredValue'}});
  }
  function blank(t,r1,r2,c1,c2){for(var r=r1;r<=r2;r++)for(var c=c1;c<=c2;c++)if(!empty(t,r,c))return false;return true;}
  function slot(t,start,end,c1,c2,size){
    for(var r=start;r+size-1<=end;r++)if(blank(t,r,r+size-1,c1,c2))return r;
    throw Error('No isolated capacity in sheet '+t.id);
  }
  function key(v){return newAmKey_(v);}
  function logoFormula(r){return "='Season Setup'!$B$"+r;}
  function isLogo(t,r,c,old){return String(f(t,r,c)||'')===logoFormula(old);}
  if(!Array.isArray(teams)||teams.length!==4)throw Error('Exactly four verified complete teams required');
  var keys={},ids={},teamKeys={},prior={},existingLogos={};
  function add(k,kind,row){if(k){var p=prior[k]||(prior[k]={avg:[],helper:[],role:[],map:[]});p[kind].push(row);}}
  for(var n=2;n<=220;n++)add(key(v(a,n,2)),'avg',n);
  for(n=2;n<=165;n++){add(key(v(l,n,12)),'helper',n);add(key(v(l,n,21)),'role',n);}
  for(n=2;n<=199;n++)add(key(v(m,n,10)),'map',n);
  for(n=29;n<=60;n++){var lk=key(v(z,n,1));if(lk){if(existingLogos[lk])throw Error('Duplicate team logo');existingLogos[lk]=n;}}
  var fresh=0,newTeams=0,returning={};
  teams.forEach(function(t){
    var tk=key(t.team),logo=existingLogos[tk];
    if(!tk||teamKeys[tk]||(!logo&&!newAmTrustedLogo_(t.logoUrl))||!Array.isArray(t.players)||t.players.length!==4)throw Error('Missing unique team, verified logo or roster');
    teamKeys[tk]=1;if(!logo)newTeams++;
    t.players.forEach(function(p){
      var k=key(p.player),id=String(p.playerId||''),old=prior[k];
      if(!k||!/^[0-9]+$/.test(id)||keys[k]||ids[id]||p.classification!=='AM'||p.qualificationVerified!==true||p.activeRosterVerified!==true||p.seasonHistoryComplete!==true||![0,1].includes(p.priorAppearances))
        throw Error('Duplicate or unverified player: '+p.player);
      keys[k]=true;ids[id]=true;
      if(p.priorAppearances===0){if(old)throw Error('Unverified returning identity: '+p.player);fresh++;return;}
      if(!old||!['avg','helper','role','map'].every(function(x){return old[x].length===1;}))
        throw Error('Missing or duplicate returning player rows: '+p.player);
      var ar=old.avg[0],h=old.helper[0],rr=old.role[0],mr=old.map[0],head=ar-1;
      while(head>1&&v(a,head,2)&&v(a,head,3)!=='Avg')head--;
      if(!logo||v(a,head,3)!=='Avg'||!isLogo(a,head,2,logo)||key(v(l,h,11))!==tk||key(v(m,mr,11))!==tk)
        throw Error('Transferred returning player requires historical formula migration: '+p.player);
      if(String(v(l,rr,24)).toUpperCase()!=='AM'||!f(a,ar,3)||!f(l,h,12)||!f(l,h,13)||String(v(a,ar,2))!==p.player)
        throw Error('Returning player classification, spelling or formulas not verified: '+p.player);
      returning[k]=true;
    });
  });
  var placeholders=['Huntsmen','OMiT Brooklyn','Gentle Pink','Gentle Green'].map(function(team){
    var oldLogo=0;for(var r=29;r<=60;r++)if(key(v(z,r,1))===key(team)){if(oldLogo)throw Error('Duplicate logo');oldLogo=r;}
    if(!oldLogo)throw Error('Missing placeholder logo '+team);
    var blocks=g.blocks.filter(function(b){return b.sections.HP&&isLogo(s,b.sections.HP.header-1,13,oldLogo);});
    if(blocks.length!==1)throw Error('Unrecognized Minor I placeholder '+team);
    var b=blocks[0], names=b.sections.HP.players.map(function(p){return p.key;});
    if(names.length!==4||!['HP','SnD','HJ'].every(function(mode){var sec=b.sections[mode];return sec&&sec.players.length===4&&sec.players.every(function(p,i){return p.key===names[i];});}))throw Error('Placeholder roster inconsistent');
    ['HP','SnD','HJ'].forEach(function(mode){
      var sec=b.sections[mode];
      g.points.forEach(function(pc){
        if(!empty(s,sec.header,pc))throw Error('Placeholder already played or count populated');
        sec.players.forEach(function(p){for(var c=pc-3;c<pc;c++)if(!empty(s,p.row,c))throw Error('Existing raw scoring data');});
      });
    });
    var summary=names.map(function(k){
      var matches=[];for(var r=2;r<=23;r++)[2,5,8,11].forEach(function(c){if(key(v(s,r,c))===k)matches.push([r,c]);});
      if(matches.length!==1||!f(s,matches[0][0],matches[0][1]+1))throw Error('Missing unique score summary formula');
      return matches[0];
    });
    if(!summary.every(function(rc,i){return rc[0]===summary[0][0]+i&&rc[1]===summary[0][1];})||!isLogo(s,summary[0][0]-1,summary[0][1],oldLogo))
      throw Error('Unrecognized scoring summary block');
    return {oldLogo:oldLogo,b:b,summary:summary};
  });
  var logoStart=newTeams?slot(z,45,60,1,4,newTeams):0;
  var avStart=fresh?slot(a,129,220,1,85,32):0;
  var liStart=fresh?slot(l,66,165,11,19,fresh):0, roleStart=fresh?slot(l,66,165,21,24,fresh):0;
  var mapStart=fresh?slot(m,66,199,10,11,fresh):0;
  if(fresh&&mapStart+fresh-1>m.rows)req.push({appendDimension:{sheetId:m.id,dimension:'ROWS',length:mapStart+fresh-1-m.rows}});
  if((fresh&&(a.rows<avStart+31||l.rows<Math.max(liStart,roleStart)+fresh-1))||(newTeams&&z.rows<logoStart+newTeams-1))throw Error('Grid too small');
  var templateAvg=123,templateLabel=121,templateList=62;
  function avgRefs(form,row,label){
    if(!form||!form.startsWith('='))throw Error('Missing average template formula');
    return form.replace(/(\$?[A-Z]{1,3}\$?)(123|121)(?!\d)/g,function(_,c,r){return c+(r==='123'?row:label);});
  }
  function listRefs(form,row,label){
    if(!form||!form.startsWith('='))throw Error('Missing List2.0 template formula');
    return form.replace(/(average2\.0!\$?[A-Z]{1,3}\$?)(123|121)(?!\d)/g,function(_,c,r){return c+(r==='123'?row:label);});
  }
  // Helper columns must still be covered by the existing sorted array.
  if(!/K2:S165/.test(String(f(l,2,2)))||! /M2:M165/.test(String(f(l,2,2))))throw Error('List2.0 ranking array range changed');
  var nextLogo=logoStart,nextPlayer=0;
  teams.forEach(function(t,i){
    var old=placeholders[i],lr=existingLogos[key(t.team)]||nextLogo++,label=avStart+8*i,header=label+1;
    if(!existingLogos[key(t.team)]){cell(z,lr,1,t.team,false);cell(z,lr,2,'=IMAGE("'+t.logoUrl+'")',true);}
    var hasNew=t.players.some(function(p){return !returning[key(p.player)];});
    var format={copyPaste:{source:{sheetId:a.id,startRowIndex:120,endRowIndex:128,startColumnIndex:0,endColumnIndex:85},destination:{sheetId:a.id,startRowIndex:label-1,endRowIndex:label+7,startColumnIndex:0,endColumnIndex:85},pasteType:'PASTE_FORMAT',pasteOrientation:'NORMAL'}};
    if(hasNew){req.push(format);
    cell(a,header,2,logoFormula(lr),true);
    ['Avg','S1','S2','S3','S4+','Win','Loss','Online','Lan','CR'].forEach(function(x,j){cell(a,header,j+3,x,false);});}
    ['HP','SnD','HJ'].forEach(function(mode){
      var sec=old.b.sections[mode],logos=0;
      for(var c=1;c<=s.cols;c++)if(isLogo(s,sec.header-1,c,old.oldLogo)){cell(s,sec.header-1,c,logoFormula(lr),true);logos++;}
      if(!logos)throw Error('No placeholder logo rows');
      sec.players.forEach(function(p,j){cell(s,p.row,2,t.players[j].player,false);});
    });
    cell(s,old.summary[0][0]-1,old.summary[0][1],logoFormula(lr),true);
    var nextRow=header+1;
    t.players.forEach(function(p,j){
      var summary=old.summary[j];
      cell(s,summary[0],summary[1],p.player,false);
      if(returning[key(p.player)])return;
      var ar=nextRow++,n=nextPlayer++,h=liStart+n,role=roleStart+n;
      cell(a,ar,2,p.player,false);
      for(var c=3;c<=11;c++){
        // H/I are initially empty series lists; AverageFill appends outcomes.
        var formula=(c===8||c===9)?'=""':avgRefs(f(a,templateAvg,c),ar,label);
        // Old per-stage summary formulas can be legacy fixed-period filters;
        // use the same Season Setup-aware stage formulas as the List helper.
        if(c>=4&&c<=7)formula=listRefs(f(l,templateList,c+10),ar,label);
        cell(a,ar,c,formula,true);
      }
      cell(l,h,11,t.team,false);cell(l,h,12,'=average2.0!B'+ar,true);
      for(c=13;c<=19;c++)cell(l,h,c,listRefs(f(l,templateList,c),ar,label),true);
      cell(l,role,21,p.player,false);cell(l,role,23,'Role unverified',false);cell(l,role,24,'AM',false);
      cell(m,mapStart+n,10,p.player,false);cell(m,mapStart+n,11,t.team,false);
    });
  });
  return {status:'STAGING_PLAN',requests:req,teams:teams.map(function(t){return t.team;}),averageStart:avStart,mappingStart:mapStart};
}
function newAmStagingStructure_(apply) {
  var ss=newAmStagingWorkbook_(),report=previewNewAmQualification();
  if(report.period!=='min1.2'||!report.roster||report.roster.length!==16)throw Error('Four complete verified Minor I rosters required');
  var period=seasonPeriods_().filter(function(p){return p.id==='min1.2';})[0];
  if(!period||Utilities.formatDate(new Date(),PERIOD_TZ,'yyyy-MM-dd')>=period.start)throw Error('Cannot replace played/current event placeholders');
  var manifest=JSON.parse(PropertiesService.getScriptProperties().getProperty('NEW_AM_REVIEWED_QUALIFICATION'));
  var teams=manifest.teams.map(function(t){return {team:t.team,logoUrl:t.logoUrl,players:report.roster.filter(function(p){return p.team===t.team;})};});
  var score=ss.getSheetByName('min1.2'),lay=statsLayout_(score);
  var points=Array.from({length:STATS_BLOCKS_MAX},function(_,i){return statsPts_(i,lay);}).concat(statsGfPts_(lay));
  var grids={score:newAmStructureGrid_(score,420,160),avg:newAmStructureGrid_(ss.getSheetByName('average2.0'),220,85),
    list:newAmStructureGrid_(ss.getSheetByName('List2.0'),165,24),mapping:newAmStructureGrid_(ss.getSheetByName('Matchup Center'),199,11),
    logos:newAmStructureGrid_(ss.getSheetByName('Season Setup'),60,4),blocks:lay.teams,points:points};
  var plan=newAmStructurePlan_(grids,teams);
  if(apply){
    if(PropertiesService.getScriptProperties().getProperty('NEW_AM_STAGING_STRUCTURE_ENABLED')!=='true')throw Error('Staging structure writes disabled');
    Sheets.Spreadsheets.batchUpdate({requests:plan.requests},ss.getId());
    SpreadsheetApp.flush();
    var failures=report.roster.map(function(e){return {player:e.player,error:newAmLayoutProof_({ss:ss},e)};}).filter(function(x){return x.error;});
    return {status:failures.length?'STAGING_READBACK_FAILED':'STAGING_LAYOUT_INSTALLED',failures:failures,players:report.roster.length};
  }
  return {status:plan.status,requests:plan.requests.length,teams:plan.teams};
}
function previewNewAmStructure(){return newAmStagingStructure_(false);}
function installNewAmStructureStaging(){
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{return newAmStagingStructure_(true);}finally{lock.releaseLock();}
}
// Explicit staging-only intake after the copied-layout readback. No Discord or
// push call; notification tests are separate from registering players.
function registerNewAmStaging() {
  var ss=newAmStagingWorkbook_(),props=PropertiesService.getScriptProperties();
  if(props.getProperty('NEW_AM_STAGING_STRUCTURE_ENABLED')!=='true')throw Error('Staging writes disabled');
  var report=previewNewAmQualification();
  if(!report.candidates||report.period!=='min1.2')throw Error('No reviewed Minor I intake');
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    var ctx=movesCtx_(new Date(),false),results=[];
    if(ctx.ss.getId()!==ss.getId())throw Error('Workbook changed');
    // Fail before writing if any structural proof is wrong.
    report.candidates.forEach(function(e){var err=newAmLayoutProof_(ctx,e);if(err)throw Error(e.player+': '+err);});
    report.candidates.forEach(function(e){
      if(newAmRecord_(ctx,e.player)){results.push({player:e.player,status:'already registered'});return;}
      var r=newAmRegisterPrepared_(ctx,e,false);results.push(r);
      if(!r.ok)throw Error(e.player+': '+r.error);
      ctx=movesCtx_(new Date(),false);
    });
    return {status:'STAGING_REGISTRATION_COMPLETE',results:results};
  }finally{lock.releaseLock();}
}
