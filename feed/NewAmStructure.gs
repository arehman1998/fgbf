/**
 * Verified Pro-Am structural installer. Fills an approved workbook, prior to
 * the event, with four verified teams; reuses the unplayed AM placeholders.
 * Historical scores/average rows are never repurposed. AverageFill will create
 * per-series columns/formulas once play starts. Unknown or unsafe historical templates
 * fail closed. No owner messages or waiver ledger writes during installation.
 */
function newAmTrustedLogo_(url) {
  return typeof url==='string' && url.length<=1000 &&
    /^https:\/\/(?:dfpiiufxcciujugzjvgx\.supabase\.co\/storage\/v1\/object\/public\/teams\/|images\.blz-contentstack\.com\/v3\/assets\/)[A-Za-z0-9_./%()@?&=+~-]+$/i.test(url);
}
// A qualified range such as average2.0!$M123:$CG123 carries
// the sheet qualifier only on its first endpoint. Translate both endpoints.
function newAmAvgSheetRefs_(form,oldRow,oldLabel,row,label) {
  function ref(c,n){return c+(Number(n)===oldRow?row:Number(n)===oldLabel?label:n);}
  return form.replace(/(average2\.0!)(\$?[A-Z]{1,3}\$?)(\d+)(?::(\$?[A-Z]{1,3}\$?)(\d+))?(?!\d)/g,
    function(_,sheet,c,n,c2,n2){return sheet+ref(c,n)+(c2?':'+ref(c2,n2):'');});
}
function newAmStructureGrid_(sh,rows,cols) {
  var nr=Math.min(rows,sh.getMaxRows()),nc=Math.min(cols,sh.getMaxColumns()),r=sh.getRange(1,1,nr,nc);
  return {id:sh.getSheetId(),rows:sh.getMaxRows(),cols:sh.getMaxColumns(),v:r.getValues(),f:r.getFormulas()};
}
function newAmStructurePlan_(g,teams) {
  var req=[],a=g.avg,l=g.list,m=g.mapping,s=g.score,z=g.logos;
  var period=g.period||'min1.2', priorPeriods=g.priorPeriods||['min1.1'];
  var placeholdersForEvent=g.placeholders||['Huntsmen','OMiT Brooklyn','Gentle Pink','Gentle Green'];
  if(placeholdersForEvent.length!==4||new Set(placeholdersForEvent.map(newAmKey_)).size!==4)throw Error('Invalid event placeholders');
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
  if(!Array.isArray(teams)||teams.length<1||teams.length>4)throw Error('One to four verified complete teams required');
  // Incremental intake. A route placeholder is free while exactly one block
  // still carries its own logo and no already-installed qualified team owns
  // that name. Assign: same-name placeholder, else the one holding the
  // team's returning players, else the next free one in route order. A team
  // whose player is still listed in a free placeholder that this batch does
  // not overwrite is deferred (no write) until that placeholder is used.
  // A reserved placeholder belongs to a qualified team that isn't ready yet, so only that team may take it.
  var installedNames=(g.installedTeams||[]).map(key),reservedNames=(g.reserved||[]).map(key),findLogo=function(team){
    var row=0;for(var r=29;r<=60;r++)if(key(v(z,r,1))===key(team)){if(row)throw Error('Duplicate logo');row=r;}
    if(!row)throw Error('Missing placeholder logo '+team);return row;
  };
  var free=placeholdersForEvent.filter(function(name){return installedNames.indexOf(key(name))<0;}).map(function(name){
    var row=findLogo(name),blocks=g.blocks.filter(function(b){return b.sections.HP&&isLogo(s,b.sections.HP.header-1,13,row);});
    if(blocks.length>1)throw Error('Unrecognized event placeholder '+name);
    return blocks.length?{name:name,reserved:reservedNames.indexOf(key(name))>=0,names:blocks[0].sections.HP.players.map(function(p){return p.key;})}:null;
  }).filter(Boolean);
  function assign(list){
    var out=new Array(list.length),used={};
    function take(i,p){out[i]=p;used[p.name]=true;}
    list.forEach(function(t,i){var hit=free.filter(function(p){return !used[p.name]&&key(p.name)===key(t.team);})[0];if(hit)take(i,hit);});
    list.forEach(function(t,i){
      if(out[i])return;
      var pk=t.players.map(function(p){return key(p.player);}),hits=free.filter(function(p){return !used[p.name]&&!p.reserved&&p.names.some(function(n){return pk.indexOf(n)>=0;});});
      if(hits.length===1)take(i,hits[0]);
    });
    list.forEach(function(t,i){if(!out[i]){var hit=free.filter(function(p){return !used[p.name]&&!p.reserved;})[0];if(hit)take(i,hit);}});
    return out;
  }
  // A team that already owns a block in this event (its own logo, not a free
  // placeholder) but no longer passes the layout proof changed its roster
  // after installation. Never move or duplicate it: commissioner review.
  teams.forEach(function(t){
    var row=0;for(var r=29;r<=60;r++)if(key(v(z,r,1))===key(t.team))row=r;
    if(row&&!free.some(function(p){return key(p.name)===key(t.team);})&&g.blocks.some(function(b){return b.sections.HP&&isLogo(s,b.sections.HP.header-1,13,row);}))
      throw Error('Installed team roster changed; commissioner review required: '+t.team);
  });
  var deferred=[],assigned;
  for(;;){
    assigned=assign(teams);
    var keep=teams.filter(function(t,i){
      if(!assigned[i])return false;
      var pk=t.players.map(function(p){return key(p.player);});
      return !free.some(function(p){return assigned.indexOf(p)<0&&p.names.some(function(n){return pk.indexOf(n)>=0;});});
    });
    if(keep.length===teams.length)break;
    teams.forEach(function(t){if(keep.indexOf(t)<0)deferred.push(t.team);});
    teams=keep;
  }
  if(!teams.length)return {status:'STAGING_LAYOUT_DEFERRED',requests:[],teams:[],deferred:deferred,historyChecks:[]};
  var keys={},ids={},teamKeys={},prior={},existingLogos={};
  function add(k,kind,row){if(k){var p=prior[k]||(prior[k]={avg:[],helper:[],role:[],map:[]});p[kind].push(row);}}
  for(var n=2;n<=500;n++)add(key(v(a,n,2)),'avg',n);
  for(n=2;n<=165;n++){add(key(v(l,n,12)),'helper',n);add(key(v(l,n,21)),'role',n);}
  for(n=2;n<=199;n++)add(key(v(m,n,10)),'map',n);
  for(n=29;n<=60;n++){var lk=key(v(z,n,1));if(lk){if(existingLogos[lk])throw Error('Duplicate team logo');existingLogos[lk]=n;}}
  var fresh=0,newTeams=0,returning={},transfers={};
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
      if(v(a,head,3)!=='Avg'||!f(a,head,2)||key(v(l,h,11))!==key(v(m,mr,11)))
        throw Error('Returning player historical team mapping is inconsistent: '+p.player);
      if(!logo||!isLogo(a,head,2,logo)||key(v(l,h,11))!==tk) {
        // Only relocate rows from the single completed Kickoff period. A later
        // multi-period migration requires an explicitly verified cutoff.
        var oldLogo=existingLogos[key(v(l,h,11))];
        if(!oldLogo||!isLogo(a,head,2,oldLogo))throw Error('Returning player historical logo mismatch: '+p.player);
        for(var c=13;c<=a.cols;c++){
          var tag=v(a,head-1,c);
          if((tag&&priorPeriods.indexOf(tag)<0)||(!tag&&(!['',null,undefined].includes(v(a,ar,c))||(f(a,ar,c)&&!priorPeriods.some(function(pid){return f(a,ar,c).indexOf(pid+'!')>=0||f(a,ar,c).indexOf("'"+pid+"'!")>=0;})))))
            throw Error('Transferred returning player requires verified historical formula migration: '+p.player);
          if(!empty(a,ar,c)&&!f(a,ar,c))throw Error('Historical score is not formula-backed: '+p.player);
        }
        transfers[k]={ar:ar,header:head,helper:h,map:mr};
      }
      if(String(v(l,rr,24)).toUpperCase()!=='AM'||!f(a,ar,3)||!f(l,h,12)||!f(l,h,13)||String(v(a,ar,2))!==p.player)
        throw Error('Returning player classification, spelling or formulas not verified: '+p.player);
      returning[k]=true;
    });
  });
  var placeholders=assigned.map(function(slotInfo){
    var team=slotInfo.name,oldLogo=findLogo(team);
    var blocks=g.blocks.filter(function(b){return b.sections.HP&&isLogo(s,b.sections.HP.header-1,13,oldLogo);});
    if(blocks.length!==1)throw Error('Unrecognized event placeholder '+team);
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
  var transferCount=Object.keys(transfers).length, freshBlocks=teams.filter(function(t){return t.players.some(function(p){return !returning[key(p.player)];});}).length;
  var needRows=freshBlocks*8+transferCount*4;
  var avStart=needRows?slot(a,129,500,1,a.cols,needRows):0;
  var liStart=fresh?slot(l,66,165,11,19,fresh):0, roleStart=fresh?slot(l,66,165,21,24,fresh):0;
  var mapStart=fresh?slot(m,66,199,10,11,fresh):0;
  if(fresh&&mapStart+fresh-1>m.rows)req.push({appendDimension:{sheetId:m.id,dimension:'ROWS',length:mapStart+fresh-1-m.rows}});
  if((needRows&&a.rows<avStart+needRows-1)||(fresh&&l.rows<Math.max(liStart,roleStart)+fresh-1)||(newTeams&&z.rows<logoStart+newTeams-1))throw Error('Grid too small');
  // Template: a live, formula-backed player row and its own List2.0 helper.
  // Row 123 (a Kickoff AM row) is preferred, but an earlier incremental batch
  // can archive it by transferring that player (found natively Dec 18), so
  // fall back to the nearest verified row. Never use a row moved in this batch.
  var tpl=(function(){
    var skip={};Object.keys(transfers).forEach(function(k){skip[transfers[k].ar]=true;});
    function ok(r){
      var name=v(a,r,2),head=r-1;
      // Kickoff rows name the player by formula (=min1.1!B359); that's fine.
      if(skip[r]||!name||/^AM transfer archive/i.test(String(name)))return null;
      while(head>1&&v(a,head,2)&&v(a,head,3)!=='Avg')head--;
      if(v(a,head,3)!=='Avg')return null;
      for(var c=3;c<=11;c++)if(c!==8&&c!==9&&!String(f(a,r,c)||'').startsWith('='))return null;
      if(String(f(a,r,3)).indexOf('M'+r)<0)return null;
      var rows=[];for(var n=2;n<=165;n++)if(String(f(l,n,12)||'')==='=average2.0!B'+r)rows.push(n);
      if(rows.length!==1)return null;
      for(c=13;c<=19;c++)if(String(f(l,rows[0],c)||'').indexOf('average2.0!$M'+r)<0)return null;
      return {row:r,label:head-1,list:rows[0]};
    }
    var t=ok(123);if(t)return t;
    for(var r=128;r>=2;r--){t=ok(r);if(t)return t;}
    throw Error('No verified average2.0/List2.0 template row');
  })();
  var templateAvg=tpl.row,templateList=tpl.list;
  function avgRefs(form,row,label){
    if(!form||!form.startsWith('='))throw Error('Missing average template formula');
    var re=new RegExp('(\\$?[A-Z]{1,3}\\$?)('+tpl.row+'|'+tpl.label+')(?!\\d)','g');
    return form.replace(re,function(_,c,r){return c+(Number(r)===tpl.row?row:label);});
  }
  function listRefs(form,row,label){
    if(!form||!form.startsWith('='))throw Error('Missing List2.0 template formula');
    return newAmAvgSheetRefs_(form,tpl.row,tpl.label,row,label);
  }
  // Helper columns must still be covered by the existing sorted array.
  if(!/K2:S165/.test(String(f(l,2,2)))||! /M2:M165/.test(String(f(l,2,2))))throw Error('List2.0 ranking array range changed');
  var nextLogo=logoStart,nextPlayer=0,nextAvg=avStart,historyChecks=[];
  teams.forEach(function(t,i){
    var old=placeholders[i],lr=existingLogos[key(t.team)]||nextLogo++,label=nextAvg,header=label+1;
    if(!existingLogos[key(t.team)]){cell(z,lr,1,t.team,false);cell(z,lr,2,'=IMAGE("'+t.logoUrl+'")',true);}
    var hasNew=t.players.some(function(p){return !returning[key(p.player)];});
    var format={copyPaste:{source:{sheetId:a.id,startRowIndex:120,endRowIndex:128,startColumnIndex:0,endColumnIndex:a.cols},destination:{sheetId:a.id,startRowIndex:label-1,endRowIndex:label+7,startColumnIndex:0,endColumnIndex:a.cols},pasteType:'PASTE_FORMAT',pasteOrientation:'NORMAL'}};
    if(hasNew){nextAvg+=8;req.push(format);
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
      var tr=transfers[key(p.player)];
      if(tr){
        var tl=nextAvg,th=tl+1,ta=tl+2;nextAvg+=4;
        historyChecks.push({player:p.player,row:ta,helper:tr.helper,helperValues:Array.from({length:7},function(_,i){return v(l,tr.helper,i+13);}),values:Array.from({length:9},function(_,i){return v(a,tr.ar,i+3);}),series:Array.from({length:a.cols-12},function(_,i){return priorPeriods.indexOf(v(a,tr.header-1,i+13))>=0?{col:i+13,formula:f(a,tr.ar,i+13)||'',value:v(a,tr.ar,i+13)}:null;}).filter(Boolean)});
        function rng(row,end){return {sheetId:a.id,startRowIndex:row-1,endRowIndex:end,startColumnIndex:0,endColumnIndex:a.cols};}
        req.push({copyPaste:{source:rng(tr.header-1,tr.header),destination:rng(tl,th),pasteType:'PASTE_FORMAT',pasteOrientation:'NORMAL'}});
        // Relocate the row via native cutPaste (rather than duplicate the
        // player, retaining Sheets' reference tracking). The old slot is a
        // non-player marker so the other historical roster rows stay contiguous.
        req.push({cutPaste:{source:rng(tr.ar,tr.ar),destination:{sheetId:a.id,rowIndex:ta-1,columnIndex:0},pasteType:'PASTE_NORMAL'}});
        cell(a,tr.ar,2,'AM transfer archive: '+p.player,false);
        cell(a,tl,1,'AM_TRANSFER:'+period,false);
        cell(a,th,2,logoFormula(lr),true);
        cell(a,ta,1,logoFormula(lr),true);
        ['Avg','S1','S2','S3','S4+','Win','Loss','Online','Lan','CR'].forEach(function(x,j){cell(a,th,j+3,x,false);});
        for(var c=13;c<=a.cols;c++){
          if(priorPeriods.indexOf(v(a,tr.header-1,c))>=0){
            cell(a,tl,c,v(a,tr.header-1,c),false);
            if(f(a,tr.header,c))cell(a,th,c,f(a,tr.header,c),true);
          }
          // Preserve the actual historical scoring coordinates, never translate
          // their cross-sheet row references to the new average position.
          if(f(a,tr.ar,c)){
            if(priorPeriods.indexOf(v(a,tr.header-1,c))>=0)cell(a,ta,c,f(a,tr.ar,c),true);
            else {
              // Unplayed Kickoff template formulas would block future fills.
              // Keep them in their old archival row; blank the relocated slot.
              cell(a,tr.ar,c,f(a,tr.ar,c),true);
              req.push({updateCells:{start:{sheetId:a.id,rowIndex:ta-1,columnIndex:c-1},rows:[{values:[{}]}],fields:'userEnteredValue'}});
            }
          }
        }
        function relocate(form,qualified){
          if(!form)throw Error('Missing transfer formula '+p.player);
          if(qualified)return newAmAvgSheetRefs_(form,tr.ar,tr.header-1,ta,tl);
          var re=/(^|[^!A-Z0-9_])([\$]?[A-Z]{1,3}\$?)(\d+)(?!\d)/g;
          return form.replace(re,function(match,x,y,z){
            var n=Number(z);
            if(n!==tr.ar&&n!==tr.header-1)return match;
            return x+y+(n===tr.ar?ta:tl);
          });
        }
        for(c=3;c<=11;c++)cell(a,ta,c,relocate(f(a,tr.ar,c),false),true);
        cell(l,tr.helper,11,t.team,false);cell(l,tr.helper,12,'=average2.0!B'+ta,true);
        for(c=13;c<=19;c++)cell(l,tr.helper,c,relocate(f(l,tr.helper,c),true),true);
        cell(m,tr.map,11,t.team,false);
        return;
      }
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
  return {status:'STAGING_PLAN',requests:req,teams:teams.map(function(t){return t.team;}),placeholders:assigned.map(function(p){return p.name;}),deferred:deferred,averageStart:avStart,mappingStart:mapStart,historyChecks:historyChecks};
}
function newAmInstallStructure_(ss,apply,report,route,guard) {
  if(!report.period||!report.roster||!report.teams||!report.teams.length||report.teams.length>4||report.roster.length!==report.teams.length*4)
    throw Error('One to four complete verified Pro-Am rosters required');
  var periods=seasonPeriods_(),period=periods.filter(function(p){return p.id===report.period;})[0];
  if(!period||Utilities.formatDate(new Date(),PERIOD_TZ,'yyyy-MM-dd')>=period.start)throw Error('Cannot replace played/current event placeholders');
  if(String(route.eventId)!==String(period.ev))throw Error('Event route mismatch');
  // Teams whose four players already pass the layout proof are installed
  // (earlier poll, or an unchanged returning team in its own placeholder).
  var pre={ss:ss},installed=[],teams=report.teams.map(function(t){return {team:t.team,logoUrl:t.logoUrl,players:report.roster.filter(function(p){return p.team===t.team;})};})
    .filter(function(t){if(t.players.every(function(e){return !newAmLayoutProof_(pre,e);})){installed.push(t.team);return false;}return true;});
  if(!teams.length)return {status:'STAGING_LAYOUT_INSTALLED',failures:[],players:0,teams:[],installedTeams:installed,requests:0};
  var score=ss.getSheetByName(period.id);
  if(!score)throw Error('Missing target scoring tab');
  var lay=statsLayout_(score);
  var points=Array.from({length:STATS_BLOCKS_MAX},function(_,i){return statsPts_(i,lay);}).concat(statsGfPts_(lay));
  var grids={score:newAmStructureGrid_(score,420,160),avg:newAmStructureGrid_(ss.getSheetByName('average2.0'),500,200),
    list:newAmStructureGrid_(ss.getSheetByName('List2.0'),165,24),mapping:newAmStructureGrid_(ss.getSheetByName('Matchup Center'),199,11),
    logos:newAmStructureGrid_(ss.getSheetByName('Season Setup'),60,4),blocks:lay.teams,points:points,
    period:period.id,placeholders:route.placeholders,installedTeams:installed,reserved:report.reserved||[],priorPeriods:periods.filter(function(p){return p.start<period.start&&newAmPeriodDone_(p);}).map(function(p){return p.id;})};
  var plan=newAmStructurePlan_(grids,teams);
  if(plan.status==='STAGING_LAYOUT_DEFERRED')return {status:plan.status,failures:[],players:0,teams:[],deferred:plan.deferred,installedTeams:installed};
  if(apply){
    var props=PropertiesService.getScriptProperties();
    if(props.getProperty(guard))throw Error('Previous layout write needs reconciliation');
    props.setProperty(guard,'true');
    Sheets.Spreadsheets.batchUpdate({requests:plan.requests},ss.getId());
    SpreadsheetApp.flush();
    var proofCtx={ss:ss};
    var failures=report.roster.filter(function(e){return plan.teams.indexOf(e.team)>=0;}).map(function(e){return {player:e.player,error:newAmLayoutProof_(proofCtx,e)};}).filter(function(x){return x.error;});
    var av=ss.getSheetByName('average2.0'),list=ss.getSheetByName('List2.0');
    function same(x,y){return typeof x==='number'&&typeof y==='number'?Math.abs(x-y)<1e-8:String(x==null?'':x)===String(y==null?'':y);}
    plan.historyChecks.forEach(function(h){
      var range=av.getRange(h.row,3,1,av.getMaxColumns()-2),values=range.getValues()[0],forms=range.getFormulas()[0];
      var helper=list.getRange(h.helper,13,1,7).getValues()[0];
      if(h.helperValues.some(function(x,i){return !same(x,helper[i]);})||h.values.some(function(x,i){return !same(x,values[i]);})||h.series.some(function(x){return !same(x.value,values[x.col-3])||x.formula!==forms[x.col-3];}))
        failures.push({player:h.player,error:'Historical average/series formula or score parity mismatch'});
    });
    if(!failures.length)props.deleteProperty(guard);
    return {status:failures.length?'STAGING_READBACK_FAILED':'STAGING_LAYOUT_INSTALLED',failures:failures,players:plan.teams.length*4,teams:plan.teams,placeholders:plan.placeholders,deferred:plan.deferred,installedTeams:installed};
  }
  return {status:plan.status,requests:plan.requests.length,teams:plan.teams,placeholders:plan.placeholders,deferred:plan.deferred};
}
function newAmStagingStructure_(apply,report) {
  var ss=newAmStagingWorkbook_(),props=PropertiesService.getScriptProperties();
  report=report||previewNewAmQualification();
  if(apply&&props.getProperty('NEW_AM_STAGING_STRUCTURE_ENABLED')!=='true')throw Error('Staging structure writes disabled');
  var target=seasonPeriods_().filter(function(p){return p.id===report.period;})[0];
  if(!target)throw Error('Unknown target period');
  return newAmInstallStructure_(ss,apply,report,newAmRoute_(target,newAmRoutes_(props)),'NEW_AM_STAGING_LAYOUT_UNCONFIRMED');
}
function previewNewAmStructure(){return newAmStagingStructure_(false);}
function installNewAmStructureStaging(){
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{return newAmStagingStructure_(true);}finally{lock.releaseLock();}
}
// Explicit staging-only intake after the copied-layout readback. No Discord or
// push call; notification tests are separate from registering players.
function newAmRegisterStagingReport_(ss,report) {
  var props=PropertiesService.getScriptProperties();
  if(props.getProperty('NEW_AM_STAGING_STRUCTURE_ENABLED')!=='true'||props.getProperty('NEW_AM_STAGING_LAYOUT_UNCONFIRMED'))throw Error('Staging writes disabled or prior layout needs reconciliation');
  if(!report.candidates||!report.period)throw Error('No verified event intake');
  var ctx=movesCtx_(new Date(),false),results=[];
  if(ctx.ss.getId()!==ss.getId())throw Error('Workbook changed');
  report.roster.forEach(function(e){var err=newAmLayoutProof_(ctx,e);if(err)throw Error(e.player+': '+err);});
  results=newAmRegisterBatch_(ctx,report.candidates,false);
  if(results.requests)ctx=movesCtx_(new Date(),false);
  newAmPublish_(ctx);
  return {status:'STAGING_REGISTRATION_COMPLETE',results:results.results};
}
function registerNewAmStaging() {
  var ss=newAmStagingWorkbook_(),report=previewNewAmQualification(),lock=LockService.getScriptLock();
  lock.waitLock(10000);
  try{return newAmRegisterStagingReport_(ss,report);}finally{lock.releaseLock();}
}
// Single orchestration entry point for the copied project only. No live
// scheduler/trigger installation. Source checked once; safe retries only
// after verified layout, never after an ambiguous structural write.
function runNewAmStagingIntake() {
  var ss=newAmStagingWorkbook_(),props=PropertiesService.getScriptProperties();
  if(props.getProperty('NEW_AM_STAGING_STRUCTURE_ENABLED')!=='true'||props.getProperty('NEW_AM_STAGING_LAYOUT_UNCONFIRMED'))throw Error('Staging intake disabled or prior layout needs reconciliation');
  var report=previewNewAmQualification();
  if(!report.roster||!report.teams||!report.teams.length||report.roster.length!==report.teams.length*4)return report;
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    var proofCtx={ss:ss};
    if(report.roster.some(function(e){return !!newAmLayoutProof_(proofCtx,e);})){
      var layout=newAmStagingStructure_(true,report);
      if(layout.status!=='STAGING_LAYOUT_INSTALLED')return layout;
    }
    return newAmRegisterStagingReport_(ss,report);
  }finally{lock.releaseLock();}
}
