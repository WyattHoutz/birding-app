'use strict';

module.exports = async function currentReleaseLayout(scan, preparePersonalFixture, readCard) {
  const A=window.__app, out=[];
  function check(ok,message) { if(!ok) throw new Error('F1666 F1699 '+message); }
  A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
  A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
  await A.setPersonalPeriod('current');
  const taxa=[
    {code:'fragul',name:"Franklin's Gull",sci:'Leucophaeus pipixcan',familySci:'Laridae',scoreGroup:'Gulls, Terns, and Skimmers'},
    {code:'lewwoo',name:"Lewis's Woodpecker",sci:'Melanerpes lewis',familySci:'Picidae',scoreGroup:'Woodpeckers'},
    {code:'tersan',name:'Terek Sandpiper',sci:'Xenus cinereus',familySci:'Scolopacidae',scoreGroup:'Shorebirds'},
    {code:'gyrfal',name:'Gyrfalcon',sci:'Falco rusticolus',familySci:'Falconidae',scoreGroup:'Falcons and Caracaras'}
  ];
  const escapeeTaxa=[
    {code:'chukar',name:'Chukar',sci:'Alectoris chukar',familySci:'Phasianidae',scoreGroup:'Pheasants, Grouse, and Allies'},
    {code:'rinphe1',name:'Ring-necked Pheasant',sci:'Phasianus colchicus',familySci:'Phasianidae',scoreGroup:'Pheasants, Grouse, and Allies'}
  ];
  const largeFamily=Array.from({length:40},(_,i)=>({
    code:'geometrybird'+i,name:'Representative Long Named Woodpecker '+i,
    sci:'Representative species '+i,familySci:'Picidae',scoreGroup:'Woodpeckers'
  }));
  const expandedFamilies=[
    {code:'geometryfly',name:'Representative Flycatcher',sci:'Representative tyrant',
      familySci:'Tyrannidae',familyCom:'Tyrant Flycatchers',scoreGroup:'Tyrant Flycatchers: Pewees, Kingbirds, and Allies',displayGroup:'Flycatchers'},
    {code:'geometryowl',name:'Representative Owl',sci:'Representative owl',
      familySci:'Strigidae',familyCom:'Owls',scoreGroup:'Owls',displayGroup:'Owls'},
    {code:'geometrychat',name:'Representative Chat',sci:'Representative chat',
      familySci:'Muscicapidae',familyCom:'Old World Flycatchers and Chats',scoreGroup:'Old World Flycatchers',displayGroup:'Old World Flycatchers'}
  ];
  const historical={code:'geometryhistorical',name:'Representative Historical Cuckoo',sci:'Representative historical',scoreGroup:'Cuckoos'};
  await preparePersonalFixture(A,window,{yearList:taxa.slice(0,2)},taxa.concat(escapeeTaxa,largeFamily,expandedFamilies,historical));
  const groupedTaxa=taxa.concat(escapeeTaxa,largeFamily,expandedFamilies,historical),officialGroups=new Map();
  groupedTaxa.forEach((row,index)=>{
    const bounds=officialGroups.get(row.scoreGroup)||[];
    bounds.push([index+1,index+1]);officialGroups.set(row.scoreGroup,bounds);
  });
  const groupReference=window.BirdScorecard.createGroups(groupedTaxa.map((row,index)=>({
    speciesCode:row.code,sciName:row.sci,category:'species',taxonOrder:index+1
  })),[...officialGroups].map(([groupName,taxonOrderBounds])=>({groupName,taxonOrderBounds})),A.taxonomyEdition());
  groupReference.at=Date.now();
  groupReference.referenceDigest=JSON.parse(localStorage.getItem('bc_taxonomy_v1')).referenceDigest;
  A.setScorecardGroupReference(groupReference);
  A.setWatchlist([{code:'fragul',name:"Franklin's Gull"}]);
  A.showSection('sec-myYearBody',{load:false}); A.updateMyYear();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const cards=[...document.querySelectorAll('#myYearList > li')], reading=cards.map(readCard);
  check(cards.length===2 && reading.every(row=>!row.wordBroken && !row.titleClipped
    && row.actions.every(action=>!action.clipped)),'actual Franklin/Lewis titles and Watch actions stay readable: '+JSON.stringify(reading));
  for(const card of cards) {
    const title=card.querySelector('.ntext').getBoundingClientRect();
    const watch=card.querySelector('.myYearWatchlist').getBoundingClientRect();
    const meta=card.querySelector('.meta').getBoundingClientRect();
    check(watch.top>=title.bottom-.5 && Math.abs(watch.top-meta.top)<=1
      && meta.right<=watch.left+.5,'Watch remains beside metadata below the whole title');
  }
  out.push({...scan('F1666 actual Year List demanded long-name controls'),yearReadability:reading});
  const page={valid:true,declared:4,countingBasis:'native-naturalized-provisional',
    source:{kind:'annual-last',region:'US-WA',year:new Date().getFullYear()},
    readAt:new Date().toISOString(),taxonomyEdition:A.taxonomyEdition(),
    rows:taxa.map((row,index)=>({...row,date:index===3?'':A.todayStr(),
      observedAt:index===3?'':A.todayStr()+' 09:00',sensitive:index===3}))};
  const common={region:'US-WA',day:A.todayStr(),counts:{fragul:3,lewwoo:4,tersan:2}};
  A.showSection('sec-easyBtn',{load:false});
  const shortcut=document.getElementById('easyScorecard').getBoundingClientRect();
  check(shortcut.height>=44 && shortcut.width>0 && shortcut.right<=innerWidth+.5,
    'Target Birds scorecard shortcut remains visible outside the replaced load row');
  const historyKey='prevalence-v1|4fa7b334-ce0d-4e88-aaae-2e0c138d049e|US-WA|'+page.source.year;
  localStorage.setItem('ebird_gbif_v1',JSON.stringify({...A.gbifCache(),[historyKey]:{at:Date.now(),v:{
    region:'US-WA',year:page.source.year-1,count:12,months:Array.from({length:12},(_,i)=>({name:String(i+1),count:1})),
    names:[{name:taxa[0].sci,count:8},{name:largeFamily[0].sci,count:4}]
  }}}));
  A.showSection('sec-scorecardBtn',{load:false});A.renderScorecard(page,common);
  const checkbox=document.getElementById('scorecardUnseen');
  check(checkbox && checkbox.getAttribute('aria-pressed')==='true'
    && document.getElementById('scorecardGroup').getAttribute('aria-pressed')==='true'
    && document.querySelector('[data-scorecard-mode="year"]').getAttribute('aria-pressed')==='true',
    'F1718 current year, Group and Unseen are the initial accessible selections');
  checkbox.click();document.getElementById('scorecardGroup').click();
  check(/50.0%/.test(document.querySelector('.scorecard-summary').textContent),'score is an exact personal/regional intersection');
  check(document.querySelectorAll('[data-scorecard-code]').length===4,'annual checklist includes all memberships');
  checkbox.click();
  check(document.querySelectorAll('[data-scorecard-code]').length===2,'Unseen includes only proven unseen birds');
  checkbox.click();
  document.querySelector('[data-scorecard-sort="name"]').click();
  check(document.querySelector('[data-scorecard-code]').dataset.scorecardCode==='fragul','Name sort uses the complete annual pool');
  const search=document.getElementById('scorecardSearch');
  search.value="LEWIS woodpecker";search.dispatchEvent(new Event('input',{bubbles:true}));
  check(document.querySelectorAll('[data-scorecard-code]').length===1,'search matches every name token ignoring punctuation');
  search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
  for(const row of document.querySelectorAll('[data-scorecard-code]')) {
    const name=row.querySelector('.scorecard-bird'),date=row.querySelector('td:last-child');
    const style=getComputedStyle(name);
    check(row.children.length===3 && style.whiteSpace==='nowrap' && style.textOverflow==='ellipsis'
      && name.title===name.textContent && date.getBoundingClientRect().left>=name.getBoundingClientRect().right-.5,
      'single-line checkbox/name/date retains accessible identity without overlap');
  }
  const measured=scan('F1699 actual Region Scorecard all-bird table');
  check(measured.over<=.5 && measured.docScrollW<=innerWidth+.5
    && !['items','small','clipped','midword','crushed','sharedControls'].some(key=>(measured[key]||[]).length),
    'score, filters and table must fit: '+JSON.stringify(measured));
  for(const button of document.querySelectorAll('#scorecardResults button, #scorecardLeaderboard')) {
    const rect=button.getBoundingClientRect();
    const minimum=button.matches('.sortbtn,.pressbtn')
      ? document.documentElement.dataset.a11y==='on'?44:30 : 44;
    check(rect.height>=minimum && rect.left>=0 && rect.right<=innerWidth+.5,
      'every scorecard action stays reachable at readable text size: '+JSON.stringify({
        label:button.textContent,left:rect.left,right:rect.right,height:rect.height,width:innerWidth}));
  }
  const personalKey=A.bcReal(A.personalListKey(A.personalListOwner()));
  const originalPersonal=localStorage.getItem(personalKey),escapeePersonal=await A.unpackJson(originalPersonal);
  escapeePersonal.codes=['fragul','lewwoo','chukar','rinphe1'];
  escapeePersonal.countableCodes=['fragul','lewwoo'];escapeePersonal.escapeeCodes=['chukar','rinphe1'];
  escapeePersonal.declaredCount=2;
  escapeePersonal.rows=taxa.slice(0,2).concat(escapeeTaxa).map(row=>({code:row.code,name:row.name}));
  localStorage.setItem(personalKey,JSON.stringify(escapeePersonal));
  check(A.personalListEvidence(undefined,true).complete,'F1720 complete category geometry fixture');
  const observedPage={...page,rows:page.rows.slice(0,2).concat(escapeeTaxa.map(row=>({
    ...row,date:A.todayStr(),observedAt:A.todayStr()+' 09:00',sensitive:false
  })))};
  A.renderScorecard(observedPage,common);
  const countedHeight=document.querySelector('[data-scorecard-code="fragul"]').getBoundingClientRect().height;
  check(escapeeTaxa.every(taxon=>{
    const row=document.querySelector('[data-scorecard-code="'+taxon.code+'"]'),name=row?.querySelector('.scorecard-bird');
    return row?.querySelector('input').checked && !/Escapee|not counted/i.test(row.textContent)
      && Math.abs(row.getBoundingClientRect().height-countedHeight)<=1
      && getComputedStyle(name).whiteSpace==='nowrap' && name.title===taxon.name
      && name.getBoundingClientRect().right<=row.lastElementChild.getBoundingClientRect().left+.5;
  }) && /2\/4/.test(document.querySelector('[data-scorecard-metric="annual"]').textContent),
    'F1722 observed Chukar and Ring-necked Pheasant stay compact without category text or extra official coverage');
  const escapeeReading=scan('F1722 actual compact observed Gamebird rows');
  check(escapeeReading.over<=.5 && escapeeReading.docScrollW<=innerWidth+.5
    && !['items','small','clipped','midword','crushed','sharedControls'].some(key=>(escapeeReading[key]||[]).length),
    'F1722 checked observation rows fit: '+JSON.stringify(escapeeReading));
  localStorage.setItem(personalKey,originalPersonal);A.renderScorecard(page,common);
  out.push({...escapeeReading,regionScorecard:{allRows:4,intersectionPercent:50,checkbox:true,sort:true,
    escapeeObservation:true,compactObservedRows:true}});
  const largePage={...page,declared:page.rows.length+largeFamily.length+expandedFamilies.length,
    rows:page.rows.concat(largeFamily.concat(expandedFamilies).map(row=>({
    ...row,date:A.todayStr(),observedAt:A.todayStr()+' 09:00',sensitive:false
  })))};
  A.setScorecardAnnual('US-WA',largePage);A.renderScorecard(largePage);
  for(const family of expandedFamilies){
    check(document.querySelector('[data-scorecard-metric="'+family.displayGroup+'"] strong').textContent===family.displayGroup,
      'F1718 qualified official groups retain explicit matching display bars');
  }
  check(document.querySelector('[data-scorecard-metric="Woodpeckers / Kingfishers"]').textContent.includes('1/41'),
    'representative family bar uses the same exact identities as its checklist group');
  document.getElementById('scorecardGroup').click();
  check(document.querySelectorAll('[data-scorecard-code]').length===0,'closed families mount no bird wall');
  const group=[...document.querySelectorAll('#scorecardBirds details')]
    .find(details=>details.querySelector('summary').textContent.includes('Woodpeckers'));
  check(group,'the classified family is represented');
  group.open=true;
  for(let turn=0;turn<90 && group.querySelectorAll('[data-scorecard-code]').length<20;turn++){
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  check(group.querySelectorAll('[data-scorecard-code]').length===20,'open family mounts a bounded first page');
  group.querySelector('[data-scorecard-more]').click();
  check(group.querySelectorAll('[data-scorecard-code]').length===40,'family page grows by twenty, not all rows');
  const retained=group.querySelector('[data-scorecard-code]'),focused=retained.querySelector('button');
  focused.focus({preventScroll:true});
  group.querySelector('[data-scorecard-more]').scrollIntoView({block:'end'});
  for(let turn=0;turn<90 && group.querySelectorAll('[data-scorecard-code]').length<41;turn++){
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  check(group.querySelectorAll('[data-scorecard-code]').length===41
    && group.querySelector('[data-scorecard-code]')===retained && document.activeElement===focused,
    'F1716 real viewport intersection appends the remaining known row without replacing focused content: '+JSON.stringify({
      count:group.querySelectorAll('[data-scorecard-code]').length,
      retained:group.querySelector('[data-scorecard-code]')===retained,
      focused:document.activeElement===focused,scrollY,
      scrollHeight:document.scrollingElement.scrollHeight,clientHeight:document.scrollingElement.clientHeight,
      overflow:getComputedStyle(document.documentElement).overflowY,bodyOverflow:getComputedStyle(document.body).overflowY,
      sentinel:group.querySelector('[data-scorecard-more]')?.getBoundingClientRect().toJSON()
    }));
  for(const name of group.querySelectorAll('.scorecard-bird')){
    const box=name.getBoundingClientRect(),date=name.closest('tr').lastElementChild.getBoundingClientRect();
    check(name.title===name.textContent && box.bottom<=date.top+.5 && name.scrollWidth<=name.clientWidth+1
      && name.querySelector('img').getBoundingClientRect().width>=36,'expanded names and icons fit above dates');
  }
  const top=document.querySelector('#prevalence [data-top="100"]');
  check(top && /1\/2/.test(top.textContent),'F1888 ranked historical group uses verified observed membership');
  top.open=true;
  await new Promise(resolve=>setTimeout(resolve,50));
  const ranked=top.querySelector('button');
  check(ranked && ranked.getBoundingClientRect().height>=44 && ranked.scrollWidth<=ranked.clientWidth+1
    && ranked.querySelector('img').getBoundingClientRect().width>=36,'F1888 icon and whole long name fit the action');
  document.getElementById('scorecardInfo').click();
  const sheet=document.getElementById('appSheet'),close=sheet.querySelector('.sheetclose');
  const closeBox=close.getBoundingClientRect();
  check(!sheet.hidden && /How scoring works/.test(sheet.textContent)
    && closeBox.width>=44 && closeBox.height>=44 && closeBox.right<=innerWidth+.5,
    'actual Info sheet heading and Close remain visible and reachable');
  close.click();
  const grouped=scan('F1711 expanded 41-bird family and actual Info close');
  check(grouped.over<=.5 && grouped.docScrollW<=innerWidth+.5
    && !['items','small','clipped','midword','crushed','sharedControls'].some(key=>(grouped[key]||[]).length),
    'expanded family pages fit narrow/enlarged layouts: '+JSON.stringify(grouped));
  out.push({...grouped,scorecardFamilyGeometry:{boundedRows:41,matchingFamily:true,infiniteScroll:true,info:true}});
  const lifeOwner=A.personalListOwner({...A.activeScope(),targetPeriod:'all'});
  const lifeCodes=['gyrfal',historical.code];
  localStorage.setItem(A.bcReal(A.personalListKey(lifeOwner)),JSON.stringify({
    owner:lifeOwner,source:A.personalListUrl(lifeOwner),readAt:new Date().toISOString(),readDate:A.todayStr(),
    codes:lifeCodes,countableCodes:lifeCodes,escapeeCodes:[],
    rows:lifeCodes.map(code=>({code,name:groupedTaxa.find(row=>row.code===code).name})),
    declaredCount:2,coverage:'complete',unresolved:0,paginated:false
  }));
  check(A.personalListEvidence({...A.activeScope(),targetPeriod:'all'},true).complete,'F1717 independent complete Life fixture');
  const oldDate=new Date(A.todayStr()+'T12:00:00Z');oldDate.setUTCDate(oldDate.getUTCDate()-400);
  const allYears={valid:true,evidenceComplete:true,countingBasis:'native-naturalized-provisional',
    declared:largePage.rows.length+1,source:{kind:'all-years-last',region:'US-WA',
      url:'https://ebird.org/region/US-WA/bird-list',updatedAt:new Date().toISOString()},
    taxonomyEdition:A.taxonomyEdition(),readAt:new Date().toISOString(),
    rows:largePage.rows.concat([{...historical,date:oldDate.toISOString().slice(0,10),sensitive:false}])};
  A.setScorecardAllYears('US-WA',allYears);
  for(const period of ['alltime','rolling','recent','year']){
    document.querySelector('[data-scorecard-mode="'+period+'"]').click();
    await A.loadRegionScorecard(false);
    check(document.querySelector('[data-scorecard-mode="'+period+'"]').getAttribute('aria-pressed')==='true',
      'F1718 selected period is named and pressed');
    const reading=scan('F1717 F1718 linked production period '+period);
    check(reading.over<=.5 && reading.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed','sharedControls'].some(key=>(reading[key]||[]).length),
      'F1718 selected period fits: '+JSON.stringify(reading));
    const columns=new Set([...document.querySelectorAll('.scorecard-families .scorecard-metric')]
      .map(node=>Math.round(node.getBoundingClientRect().left)));
    check(columns.size<=1,'F1718 progress bars stay in one column');
    const marks=[...document.querySelectorAll('.scorecard-complete-mark')];
    check(marks.length===({alltime:2,rolling:0,recent:1,year:1})[period],
      'F1718 completion geometry requires the exact populated groups in '+period
      +': '+document.querySelector('.scorecard-summary').textContent);
    for(const mark of marks){
      const box=mark.getBoundingClientRect(),font=parseFloat(getComputedStyle(mark.parentElement).fontSize);
      const style=getComputedStyle(mark);
      check(box.width>=font*1.5 && box.height>=font*1.5 && parseFloat(style.fontSize)>font
        && style.backgroundColor!=='rgba(0, 0, 0, 0)' && style.color!==style.backgroundColor && mark.textContent.includes('✓'),
        'F1718 completed groups have a prominent redundant tick');
    }
    out.push({...reading,scorecardPeriodGeometry:{period,oneColumn:true}});
  }
  document.querySelector('[data-scorecard-mode="alltime"]').click();await A.loadRegionScorecard(false);
  A.setScorecardAllYears('US-WA',{valid:false});A.renderScorecard(largePage);
  const unavailable=scan('F1717 unavailable All time without annual fallback');
  check(/Score unavailable/.test(document.querySelector('.scorecard-summary').textContent)
    && !document.querySelector('[data-scorecard-code]')
    && !document.querySelector('.scorecard-families .scorecard-metric')
    && document.getElementById('scorecardSearch').disabled
    && unavailable.over<=.5 && !(unavailable.midword||[]).length,
    'F1717 unavailable all-years data stays readable and cannot show annual birds');
  out.push({...unavailable,scorecardPeriodGeometry:{period:'alltime-unavailable',noFallback:true}});
  A.setScorecardAllYears('US-WA',allYears);
  document.querySelector('[data-scorecard-mode="year"]').click();await A.loadRegionScorecard(false);
  const owner=A.personalListOwner(),year=String(new Date().getFullYear());
  const totalReadings=[],previousMockupMode=window.__BC_MOCKUP_MODE__;
  window.__BC_MOCKUP_MODE__=true;
  try {
  for(const [period,total,compact] of [[year,250400,'250.4K'],['AAAA',63896,'63.9K']]){
    await A.setPersonalPeriod(period==='AAAA'?'all':'current');
    await A.rankCachePut('vnext-header-geometry-'+period,{
      region:'US-WA',period,metric:'spp',profile:owner.profile,
      ownerRevision:owner.identityRevision,me:{name:'Sample Birder',rank:197,species:222,checklists:1004}
    });
    localStorage.setItem('ebird_ebirders_count_v1',JSON.stringify({
      'US-WA':{date:A.todayStr(),n:250400},'US-WA:AAAA':{date:A.todayStr(),n:63896}
    }));
    A.headerIdentityRefresh();
    const jump=document.getElementById('hdrRankJump');
    check(jump && jump.textContent==='#197/'+compact
      && jump.getAttribute('aria-label').includes(total.toLocaleString('en')),
      'compact rank retains its exact accessible denominator for '+period);
    const rankBox=jump.getBoundingClientRect(),header=document.querySelector('header').getBoundingClientRect();
    check(rankBox.left>=header.left && rankBox.right<=header.right+.5
      && rankBox.top>=header.top && rankBox.bottom<=header.bottom+.5,
      'compact rank stays inside the actual header without reducing type size');
    A.showSection('sec-rankBtn',{load:false});
    A.renderRankings({region:'US-WA',period,metric:'spp',rows:[
      {rank:1,name:'Representative public leader',species:300,checklists:400}
    ]},'US-WA','','');
    const participant=document.querySelector('.rankparticipants');
    const value=participant.querySelector('.participant-value'),scope=participant.querySelector('.participant-scope');
    check(participant.tagName==='H2' && value.textContent.includes(total.toLocaleString('en'))
      && scope.textContent.includes('Washington') && scope.textContent.includes(period==='AAAA'?'All time':year)
      && getComputedStyle(value).fontSize===getComputedStyle(scope).fontSize
      && participant.textContent===scope.textContent+' · '+total.toLocaleString('en')+' birders',
      'the participant heading combines region, period and the exact count at one type size');
    const totals=scan('F1707 F1710 compact header and prominent scoped leaderboard total · '+period);
    check(totals.over<=.5 && totals.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(totals[key]||[]).length),
      'scoped totals fit actual narrow/enlarged header and leaderboard: '+JSON.stringify(totals));
    totalReadings.push(totals);
  }
  const sourceStateReadings=[];
  A.showSection('menuPanel',{load:false});
  await A.setPersonalPeriod('current');
  {
    const savedFetch=window.fetch,held={};
    window.fetch=function(url,options){
      const target=String(url);
      if(/product\/region\/US-WA\/ebirders\/count/.test(target))return held.countReleased
        ?Promise.resolve(new Response('{}',{status:403})):new Promise(resolve=>{held.count=resolve;});
      if(/ebird\.org\/region\/US-WA\/bird-list\?/.test(target))return new Promise(resolve=>{held.annual=resolve;});
      if(target==='https://ebird.org/region/US-WA')return Promise.resolve(new Response('<html>anubis_challenge</html>'));
      return savedFetch.call(this,url,options);
    };
    try {
      localStorage.removeItem('ebird_ebirders_count_v1');
      A.setScorecardAnnual('US-WA',null);
      A.showSection('sec-rankBtn',{load:false});
      A.renderRankings({region:'US-WA',period:year,metric:'spp',rows:[
        {rank:1,name:'Representative public leader',species:3,checklists:400}
      ]},'US-WA','','');
      for(let attempt=0;attempt<80 && (!held.count||!held.annual);attempt++)await new Promise(resolve=>setTimeout(resolve,25));
      check(held.count&&held.annual,'F1733 F1712 actual scoped requests are held: '+Object.keys(held).join(','));
      function sourceReading(state){
        const participant=document.querySelector('.rankparticipants'),share=document.querySelector('.rankcoverage-share');
        check(participant.getAttribute('aria-busy')===String(state==='pending')
          && share.getAttribute('aria-busy')===String(state==='pending'),'F1733 F1712 accessible '+state+' source states');
        const result=scan('F1733 F1712 actual scoped sources '+state);
        check(result.over<=.5 && result.docScrollW<=innerWidth+.5
          && !['items','small','clipped','midword','crushed'].some(key=>(result[key]||[]).length),
          'F1733 F1712 '+state+' source messages fit: '+JSON.stringify(result));
        if(state!=='known')check(parseFloat(getComputedStyle(participant.querySelector('.participant-value')).fontSize)
          <=parseFloat(getComputedStyle(participant.querySelector('.participant-scope')).fontSize),
        'F1733 unknown counts remain subordinate, not an oversized replacement statistic');
        sourceStateReadings.push({...result,state});
      }
      sourceReading('pending');
      held.countReleased=true;
      held.count(new Response('{}',{status:403}));held.annual(new Response('<html>anubis_challenge</html>'));
      function sourcesPending(){
        const nodes=['.rankparticipants','.rankcoverage-share'].map(selector=>document.querySelector(selector));
        check(nodes.every(Boolean),'F1733 F1712 pending consumers were replaced: '+JSON.stringify({
          summary:document.getElementById('rankSummary').textContent.slice(0,300),
          results:document.getElementById('rankResults').textContent.slice(0,500),
          status:document.getElementById('rankStatus').textContent.slice(0,300)
        }));
        return nodes.some(node=>node.getAttribute('aria-busy')==='true');
      }
      for(let attempt=0;attempt<80 && sourcesPending();attempt++)
        await new Promise(resolve=>setTimeout(resolve,25));
      check(/eBird access\/read failed/.test(document.querySelector('.rankparticipants').textContent)
        && /website access is required/.test(document.querySelector('.rankcoverage-share').textContent),
      'F1733 F1712 failures explain their independent sources without replacing useful rows');
      sourceReading('unavailable');
      localStorage.setItem('ebird_ebirders_count_v1',JSON.stringify({'US-WA':{date:A.todayStr(),n:250400}}));
      A.setScorecardAnnual('US-WA',page);
      A.renderRankings({region:'US-WA',period:year,metric:'spp',rows:[
        {rank:1,name:'Representative public leader',species:3,checklists:400}
      ]},'US-WA','','');
      const share=document.querySelector('.rank-checklists .rankcoverage-share');
      check(share?.textContent==='75.0%' && /75.0% of 4 regional species/.test(share.getAttribute('aria-label'))
        && share.getBoundingClientRect().top>=share.previousElementSibling.getBoundingClientRect().bottom-1
        && getComputedStyle(share).fontSize===getComputedStyle(share.parentNode).fontSize,
        'F1712 known species percentage is independent of participant total '+JSON.stringify(share && [
          share.outerHTML,share.getBoundingClientRect(),share.previousElementSibling.getBoundingClientRect(),
          getComputedStyle(share).fontSize,getComputedStyle(share.parentNode).fontSize]));
      sourceReading('known');
      const identity=localStorage.getItem(A.IDENTITY_META_KEY);
      try {
        localStorage.setItem(A.IDENTITY_META_KEY,JSON.stringify({profileId:'reader'}));
        localStorage.setItem('ebird_ebirders_count_v1',JSON.stringify({'US-WA':{date:A.todayStr(),n:18016}}));
        const rows=Array.from({length:23},(_,i)=>({rank:130+i,name:'Sample Birder '+i,
          profileId:i===11?'reader':'neighbor'+i,species:255-i,checklists:700-i}));
        A.renderRankPair({boards:{spp:{region:'US-WA',period:year,metric:'spp',rows,me:rows[11]}},
          failures:{},stale:{}},'US-WA',year,'Sample Birder 11');
        document.querySelector('[data-rank-metric="spp"]').click();
        const rank=document.querySelector('.rankhistorycard .rankbig'),total=rank.querySelector('.ranktotal');
        const numberBox=rank.firstElementChild.getBoundingClientRect(),totalBox=total.getBoundingClientRect();
        const heading=document.querySelector('.rankparticipants');
        check(rank.firstChild.textContent==='#141' && total.textContent==='of 18,016'
          && totalBox.height>0 && totalBox.top>=rank.getBoundingClientRect().top+parseFloat(getComputedStyle(rank).lineHeight)-1
          && Math.abs(totalBox.left-numberBox.left)<1
          && heading.textContent==='Washington · '+year+' · 18,016 birders'
          && (innerWidth<393 || parseFloat(getComputedStyle(heading).fontSize)>18
            || heading.getBoundingClientRect().height<=parseFloat(getComputedStyle(heading).lineHeight)+1),
          'F1886 stacked rank and combined scope: '+JSON.stringify([numberBox,totalBox,heading.textContent,heading.getBoundingClientRect()]));
        const input=document.getElementById('rankNameSearch');
        input.value='Birder 22';input.dispatchEvent(new Event('input'));
        document.querySelector('[data-more="above"]').click();
        document.querySelector('[data-more="below"]').click();
        const standing=scan('F1882–F1885 expanded neighbors and personal standing');
        check(document.querySelectorAll('#rankNeighbors tbody tr').length===21
          && document.querySelector('#rankMatches li').textContent.includes('#152')
          && document.querySelector('.rankscore').textContent==='244 species'
          && document.querySelector('.ranktopshare').getBoundingClientRect().height>0
          && document.querySelector('.ranktable .rankme .hsnum').textContent==='141'
          && standing.over<=.5 && standing.docScrollW<=innerWidth+.5
          && !['items','clipped','crushed'].some(key=>(standing[key]||[]).length),
          'expanded standings fit with live results: '+JSON.stringify(standing));
        const native=window.Capacitor,handlers={};
        try {
          localStorage.removeItem('ebird_ebirders_count_v1');
          window.Capacitor={...native,Plugins:{...native?.Plugins,CapgoInAppBrowser:{
            addListener(k,fn){handlers[k]=fn;return {remove(){}};},
            openWebView(){
              setTimeout(()=>handlers.browserPageLoaded({id:'rounded'}),0);
              return Promise.resolve({id:'rounded'});
            },
            hide(){},close(){return Promise.resolve();},
            executeScript(){
              handlers.messageFromWebview({id:'rounded',detail:{__ebird:true,kind:'regionCount',ok:true,
                parseStatus:'rounded-count',data:{region:'US-WA',period:String(year),rounded:'284.8K',
                  source:'https://ebird.org/region/US-WA?yr=cur'}}});
              return Promise.resolve();
            }
          }}};
          const me={...rows[11],rank:2059};
          const board={region:'US-WA',period:year,metric:'spp',profile:owner.profile,
            ownerRevision:owner.identityRevision,me,rows:[me]};
          await A.rankCachePut('vnext-header-geometry-'+year,board);
          await A.ebirderCount('US-WA',year,'manual');
          A.renderRankPair({boards:{spp:board},failures:{},stale:{}},'US-WA',year,me.name);
          const rounded=scan('F1887 rounded participants');
          check(document.querySelector('.ranktotal')?.textContent==='of ≈284.8K'
            && document.querySelector('.rankparticipants').textContent.includes('about 284.8K birders')
            && !document.querySelector('.ranktopshare,.rankpercentile')
            && rounded.over<=.5 && rounded.docScrollW<=innerWidth+.5
            && !['items','clipped','crushed'].some(key=>(rounded[key]||[]).length),
            'F1887 rounded participant label fits without false precision: '+JSON.stringify(rounded));
        }finally{window.Capacitor=native;}
      }finally{
        if(identity===null)localStorage.removeItem(A.IDENTITY_META_KEY);
        else localStorage.setItem(A.IDENTITY_META_KEY,identity);
      }
    }finally{window.fetch=savedFetch;}
  }
  out.push({...totalReadings[1],scopedParticipantTotals:{
    compact:true,exactAccessible:true,prominent:true,periods:[year,'AAAA'],readings:totalReadings
  },regionalSourceStates:sourceStateReadings});
  }finally{window.__BC_MOCKUP_MODE__=previousMockupMode;}
  await A.setPersonalPeriod('current');
  check(A.personalListOwner().period==='year:'+year,
    'the scoped-total fixture returns the annual context required by dependent consumers');
  {
  A.showSection('sec-destBtn',{load:false});
  const section=document.getElementById('sec-destBtn'),info=section.querySelector('.docbtn');
  const results=document.getElementById('destResults'),map=document.getElementById('destMap');
  A.renderDestinations([{locId:'L1724',locName:'Representative Today patch',lat:47.75,lng:-122.16,
    dist:1,score:1,rare:0,species:[{code:'fragul',name:"Franklin's Gull",dateStr:A.todayStr()}]}],
    map,results,true);
  info.focus();
  window.scrollTo(0,0);
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const anchor=section.querySelector('[data-anchor="home"]');
  const position=element=>{
    const box=element.getBoundingClientRect();
    return {top:box.top+scrollY,left:box.left,width:box.width,height:box.height};
  };
  const before={map:position(map),anchor:position(anchor),results:results.innerHTML,
    scope:A.activeScope().cacheIdentity,home:JSON.stringify(A.getHome())};
  check(before.map.width>0&&before.map.height>0&&results.querySelector('[data-loc="L1724"]'),
    'F1724 geometry requires an actual populated Today map and card');
  info.click();
  for(let i=0;i<200;i++) {
    if(document.getElementById('appSheet')&&!document.getElementById('appSheet').hidden
        ||!section.querySelector('.sectiondoc').hidden) break;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  const sheet=document.getElementById('appSheet');
  check(sheet&&!sheet.hidden&&sheet.dataset.infoId==='event-feed'
    &&sheet.dataset.eventFeedSection==='destBtn'
    &&section.querySelector('.sectiondoc').hidden,'F1724 Today opens canonical modal help, not inline content');
  check(/qualifying places/i.test(sheet.textContent),'F1724 canonical calculation notes remain bundled');
  const close=sheet.querySelector('.sheetclose'),closeBox=close.getBoundingClientRect();
  check(document.activeElement===close&&closeBox.width>=44&&closeBox.height>=44
    &&closeBox.left>=0&&closeBox.right<=innerWidth+.5,'F1724 modal close stays reachable at actual text scale');
  for(const [key,element] of [['map',map],['anchor',anchor]]) {
    const after=position(element);
    check(Object.keys(after).every(property=>Math.abs(after[property]-before[key][property])<=.5),
      'F1724 opening Info cannot move or resize '+key+': '+JSON.stringify({before:before[key],after,scrollY}));
  }
  close.click();
  check(sheet.hidden&&document.activeElement===info,'F1724 close restores the initiating header action');
  check(results.innerHTML===before.results&&A.activeScope().cacheIdentity===before.scope
    &&JSON.stringify(A.getHome())===before.home,'F1724 help preserves results, scope and Home');
  out.push({...scan('F1724 Today canonical Info keeps page geometry and focus'),
    todayInfoGeometry:{canonical:true,unchangedMap:true,unchangedAnchor:true,focusRestored:true}});
  }
  {
    const fetch=window.fetch;
    let release;
    try {
      A.cancelStalledWork();A.showMenu();A.resetTransientAnchor();A.setActiveReport('wa');A.setCountyView('');
      const point=A.getHome(),home=JSON.stringify(point);
      const birds=[{code:'countygeometry0',name:'Representative local county bird'},
        {code:'countygeometry1',name:'Representative neighboring county bird'}];
      await preparePersonalFixture(A,window,{yearList:[]},birds);
      const membership=await A.unpackJson(localStorage.getItem(A.bcReal(A.personalListKey(A.personalListOwner()))));
      A.setActiveReport('aba');
      const owner=A.personalListOwner();
      localStorage.setItem(A.bcReal(A.personalListKey(owner)),JSON.stringify({
        ...membership,owner,source:A.personalListUrl(owner)
      }));
      check(A.personalListEvidence(undefined,true).complete,'F1728 aggregate geometry requires exact complete personal membership');
      const scope=A.activeScope().cacheIdentity;
      const rows=birds.map((bird,i)=>({
        speciesCode:bird.code,comName:bird.name,locId:'L1728geometry'+i,
        locName:'Representative public wetland and wildlife observation boardwalk '+i,
        lat:point.lat+.02*(i+1),lng:point.lng,countryCode:'US',subnational1Code:'US-WA',
        subnational2Code:i?'US-WA-061':'US-WA-033',obsDt:A.todayStr()+' 07:00',howMany:1
      }));
      const delayed=new Promise(resolve=>{release=resolve;});
      window.fetch=function(request,options) {
        const url=String(request);
        let body;
        if(/tigerweb.+\/4\/query/.test(url)) body=url.includes('esriGeometryEnvelope')
          ?{features:[{attributes:{GEOID:'53'}}]}:{type:'FeatureCollection',features:[{
            type:'Feature',properties:{GEOID:'53',STUSAB:'WA'},geometry:{type:'Polygon',coordinates:[[
              [point.lng-1,point.lat-1],[point.lng+1,point.lat-1],[point.lng+1,point.lat+1],
              [point.lng-1,point.lat+1],[point.lng-1,point.lat-1]]]}}]};
        else if(/statcan.+\/0\/query/.test(url)) body={features:[]};
        else if(/ref\/hotspot\/US-WA/.test(url)) body=rows;
        else if(/data\/obs\/US-WA\/recent\/notable/.test(url)) body=rows.map((row,i)=>({
          ...row,locationPrivate:false,subId:'S1762'+i,obsDt:A.todayStr()+' 00:00'}));
        else if(/tigerweb.+\/5\/query/.test(url)) body={type:'FeatureCollection',features:[{
          type:'Feature',properties:{GEOID:'53033',BASENAME:'King',STATE:'53',COUNTY:'033'},
          geometry:{type:'Polygon',coordinates:[[
            [point.lng-.1,point.lat-.1],[point.lng+.1,point.lat-.1],
            [point.lng+.1,point.lat+.1],[point.lng-.1,point.lat+.1],[point.lng-.1,point.lat-.1]
          ]]}
        }]};
        else if(/statcan.+\/4\/query/.test(url)) body={type:'FeatureCollection',features:[]};
        else if(/ref\/hotspot\/geo/.test(url)) body=rows;
        else if(url.startsWith('https://dashboard.birdcast.org/region/US-WA-033?night=')) {
          const label=new Date(url.split('night=')[1]+'T00:00:00Z').toLocaleDateString('en-US',
            {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
          return Promise.resolve(new Response(`<title>King County, Washington - Night of ${label} - Migration Dashboard - BirdCast</title>
            <meta property="og:url" content="${url}"><span id="total-passed">0</span><span class="is-visuallyHidden">2907500</span><span>Birds crossed King County this night (est.)</span>`));
        }
        else if(/data\/obs\/US-WA-033\/recent/.test(url)) body=[rows[0]];
        else if(/data\/obs\/US-WA-061\/recent/.test(url)) return delayed.then(value=>
          new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}}));
        else if(/data\/obs\/L1728geometry[01]\/recent/.test(url)) body=rows.filter(row=>url.includes(row.locId));
        else if(/api\.ebird\.org/.test(url)) body=[];
        else return fetch.call(this,new URL(request,location.href).href,options);
        return Promise.resolve(new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}}));
      };
      await new Promise(resolve=>setTimeout(resolve,0));
      A.showSection('sec-destBtn',{load:false});A.fgSchedReset(Date.now());
      const pending=A.loadDestinations();
      const status=()=>document.querySelector('.scoutinstatus')?.textContent||'';
      for(let i=0;i<800&&!/county feeds 1\/2 loading/.test(status());i++) {
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      check(/county feeds 1\/2 loading/.test(status())
        &&document.querySelector('#destResults [data-hsloc="L1728geometry0"]'),
        'F1728 actual first county must paint while the second is pending: '+status());
      const fits=label=>{
        const reading=scan(label);
        check(reading.over<=.5&&reading.docScrollW<=innerWidth+.5
          &&!['items','small','clipped','midword','crushed'].some(key=>(reading[key]||[]).length),
          'F1728 actual county presentation must fit: '+JSON.stringify(reading));
        return reading;
      };
      out.push({...fits('F1728 actual Today incremental county source coverage'),localCountyGeometry:{state:'loading',cards:1}});
      const info=document.querySelector('#sec-destBtn .docbtn');
      info.focus();info.click();
      for(let i=0;i<200&&(document.getElementById('appSheet')?.hidden!==false);i++) {
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      const sheet=document.getElementById('appSheet'),link=sheet?.querySelector('a[href*="statcan"]');
      check(link&&!sheet.hidden,'F1728 actual source attribution uses canonical Info');
      link.focus();
      const body=sheet.innerHTML;
      release([rows[1]]);await pending;
      for(let i=0;i<800&&!/county feeds 2\/2$/.test(status());i++) {
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      check(/county feeds 2\/2$/.test(status())&&document.querySelectorAll('#destResults .hscard').length===2,
        'F1728 both county results complete without widening source scope: '+status());
      check(sheet.innerHTML===body&&document.activeElement===link,
        'F1728 incremental completion cannot replace open Info or lose its focused source link');
      const close=sheet.querySelector('.sheetclose'),box=close.getBoundingClientRect();
      check(box.width>=44&&box.height>=44&&box.left>=0&&box.right<=innerWidth+.5,
        'F1728 source Info close remains reachable at narrow/enlarged text');
      close.click();
      check(document.activeElement===info&&A.activeScope().cacheIdentity===scope
        &&JSON.stringify(A.getHome())===home,'F1728 source work preserves focus and selected listing/Home');
      out.push({...fits('F1728 actual Today complete county coverage'),localCountyGeometry:{state:'complete',cards:2,info:true}});
      A.showSection('sec-refreshBtn',{load:false});A.fgSchedReset(Date.now());
      await A.refresh({fetchLatest:true});
      check(document.querySelector('#status .twitchhead b')?.textContent==='2'
        && document.getElementById('status').textContent.includes('1/1 checked: US-WA'),
        'F1762 scoped primary results and jurisdiction coverage: '+document.getElementById('status').textContent);
      fits('F1762 local Twitches');
      A.showSection('sec-bcBody',{load:false});
      await A.loadUnifiedMigration();
      check(document.querySelectorAll('#bcBody .birdcast-destination').length===2,'F1617 county comparison');
      fits('F1617 saved county BirdCast history');
      A.showSection('sec-surgeBtn',{load:false});
      A.renderSurge([],[],[],[],[],{observations:'ok',mega:'unavailable',birdcast:'unavailable',
        leaderboard:'unavailable',hotspots:'unavailable',foy:'unavailable',favorites:'notApplicable',
        mass:'partial',massSource:{coverage:'8/35 county-days',loadingErrors:[]},
        ppte:'partial',ppteSource:{coverage:'3 checklists excluded: multiple observers without a shared party identity.',loadingErrors:[]}});
      fits('F1755 limited ABA Bird Gen');
      check(/Checked: Recent.*Limited: Mass.*Patagonia/.test(
        document.querySelector('#surgeResults [data-checked-reports]')?.textContent),
        'F1757 name checked and limited reports above empty results');
      A.showInfoSheet('bird-gen-feed',{});
      const sources=document.querySelector('#birdGenSourceStatus details');
      sources.open=true;
      check(sources.textContent.includes('3 checklists excluded') && sources.scrollWidth<=sources.clientWidth+1,
        'F1755 limited coverage fits expanded Info');
      document.querySelector('#appSheet .sheetclose').click();
    } finally {
      if(release) release([]);
      A.cancelStalledWork();window.fetch=fetch;A.setActiveReport('wa');A.setCountyView('');
    }
  }
  {
    const fetch=window.fetch;
    try {
      A.cancelStalledWork();A.showMenu();A.resetTransientAnchor();A.setActiveReport('wa');A.setCountyView('');
      await preparePersonalFixture(A,window,{yearList:[]},taxa);
      const membership=await A.unpackJson(localStorage.getItem(A.bcReal(A.personalListKey(A.personalListOwner()))));
      A.setActiveReport('aba');
      const owner=A.personalListOwner(),point=A.activeSavedBase();
      localStorage.setItem(A.bcReal(A.personalListKey(owner)),JSON.stringify({
        ...membership,owner,source:A.personalListUrl(owner)
      }));
      const date=new Date();date.setDate(date.getDate()-1);
      const day=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
      const rows=Array.from({length:4},(_,i)=>{
        const stop=Math.floor(i/2),id='L172900'+stop;
        return {subId:'S172900'+i,subID:'S172900'+i,locId:id,
          isoObsDate:day+' '+(stop?'09':'08')+':00',numSpecies:10+i,
          userDisplayName:'Representative public observer '+i%2,
          loc:{locId:id,locID:id,isHotspot:true,
            name:'Representative long named wetland and wildlife observation boardwalk '+stop,
            latitude:point.lat+.02*stop,longitude:point.lng,countryCode:'US',subnational1Code:'US-WA',
            subnational2Code:stop?'US-WA-061':'US-WA-033'}};
      });
      window.fetch=function(request,options) {
        const url=String(request);let body;
        if(/tigerweb.+\/5\/query/.test(url)) body={type:'FeatureCollection',features:[{
          type:'Feature',properties:{GEOID:'53033',BASENAME:'King',STATE:'53',COUNTY:'033'},
          geometry:{type:'Polygon',coordinates:[[
            [point.lng-.1,point.lat-.1],[point.lng+.1,point.lat-.1],
            [point.lng+.1,point.lat+.1],[point.lng-.1,point.lat+.1],[point.lng-.1,point.lat-.1]
          ]]}
        }]};
        else if(/statcan.+\/4\/query/.test(url)) body={type:'FeatureCollection',features:[]};
        else if(/ref\/hotspot\/geo/.test(url)) body=[rows[0],rows[2]].map(row=>({
          ...row.loc,lat:row.loc.latitude,lng:row.loc.longitude,locName:row.loc.name,numSpeciesAllTime:210
        }));
        else if(/product\/lists\//.test(url)) body=rows.filter(row=>url.includes(row.loc.subnational2Code));
        else if(/product\/checklist\/view\/S172900/.test(url)) {
          const row=rows.find(row=>url.includes(row.subId));
          body={subId:row.subId,locId:row.locId,obsDt:row.isoObsDate,userDisplayName:row.userDisplayName,
            allObsReported:true,numSpecies:40+Number(row.subId.slice(-1)),
            groupId:'G1729'+Math.floor(Number(row.subId.slice(-1))/2),numObservers:2,obs:[]};
        }else if(url.includes('top100?') && url.includes('US-WA-033')) {
          return Promise.resolve(new Response('<link rel="canonical" href="https://ebird.org/top100?locInfo.regionCode=US-WA-033">'
            +'<select name="year"><option value="'+year+'" selected="selected">'+year+'</option></select>'
            +rows.slice(0,2).map((row,i)=>'<div id="rank-'+(i+1)+'" class="ResultsStats-index">'+(i+1)+'.</div>'
              +'<h5 id="'+row.userDisplayName+'" class="u-margin-none">'+row.userDisplayName+'</h5>'
              +'<div class="StatsIcon StatsIcon--highlight StatsIcon--muted"><svg class="Icon Icon--checklist"></svg>'
              +'<div class="StatsIcon-stat-count">50</div></div>'
              +'<div class="StatsIcon StatsIcon--highlight"><svg class="Icon Icon--species"></svg>'
              +'<div class="StatsIcon-stat-count">'+(200-i)+'</div></div>'
              +'<span class="ResultsStats-details-detail"></span>').join('')));
        }else if(url.includes('product/spplist/US-WA-033')) body=['fragul'];
        else if(url.includes('ref/taxonomy/')) body=[{speciesCode:'fragul',comName:"Franklin's Gull",sciName:'Leucophaeus pipixcan'}];
        else if(url.includes('geocode/reverse')) body=[{type:'GADM1',title:'Washington',id:'USA.48_1'},
          {type:'GADM2',title:'King',id:'USA.48.17_1'}];
        else if(url.includes('occurrence/search')) body={count:url.includes('geometry=')?500:10000,
          facets:[{field:'SPECIES_KEY',counts:[{name:'42',count:100}]}]};
        else if(url.includes('/species/42')) body={canonicalName:'Leucophaeus pipixcan'};
        else if(/api\.ebird\.org/.test(url)) body=[];
        else return fetch.call(this,new URL(request,location.href).href,options);
        return Promise.resolve(new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}}));
      };
      A.clearChaseCache();A.fgSchedReset(Date.now());
      for(const button of ['recentBtn','cklBtn','convoyBtn']) {
        A.showSection('sec-'+button,{load:false});await A.LOADERS[button].fn();
        const result=document.getElementById({recentBtn:'recentResults',cklBtn:'cklResults',convoyBtn:'convoyResults'}[button]);
        check(button==='convoyBtn'?/Convoy of 2/.test(result.textContent)
          :result.querySelectorAll(button==='cklBtn'?'.bigdaycard':'[data-recent-sub]').length===(button==='cklBtn'?2:4),
          'F1621/F1616/F1620 geometry requires populated actual '+button+': '+result.textContent);
        const reading=scan('F1621 F1616 F1620 actual major-region '+button);
        check(reading.over<=.5&&reading.docScrollW<=innerWidth+.5
          &&!['items','small','clipped','midword','crushed'].some(key=>(reading[key]||[]).length),
          'actual bounded checklist consumer fits: '+JSON.stringify(reading));
        out.push({...reading,localChecklistGeometry:{consumer:button,qualified:true}});
      }
      for(const [button,panel,selector] of [['patchBtn','sec-patchBtn','#patchResults [data-pro-shared]'],
        ['iconicBtn','iconicPanel','#iconicResults .hslink']]) {
        A.showSection(panel,{load:false});
        await A.LOADERS[button].fn();
        const status=document.getElementById(button.replace('Btn','Status'));
        check(document.querySelector(selector),'F1615 F1619 actual '+button+' must populate: '+status.textContent);
        if(button==='iconicBtn'){
          const sort=document.querySelector('#iconicBirdSortRow .sortpick');
          const score=document.getElementById('iconicBirdByScore');
          const savedWidth=sort.style.maxWidth, label=score.textContent;
          try {
            // Linux needed 8px more than available with the long label.
            score.textContent='Iconic score';
            const limit=sort.scrollWidth-8;
            score.textContent=label;
            sort.style.maxWidth=limit+'px';
            check(sort.clientWidth>0 && sort.scrollWidth<=sort.clientWidth+1
              && score.getBoundingClientRect().top===document.getElementById('iconicBirdByDistance').getBoundingClientRect().top
              && sort.scrollHeight<=sort.offsetHeight,'F1619 both sort choices must fit: '
                +[limit,sort.clientWidth,sort.scrollWidth,sort.clientHeight,sort.scrollHeight]);
          } finally { score.textContent=label; sort.style.maxWidth=savedWidth; }
        }
        const reading=scan('F1615 F1619 local '+button);
        check(reading.over<=.5&&reading.docScrollW<=innerWidth+.5
          &&!['items','small','clipped','midword','crushed'].some(key=>(reading[key]||[]).length),
          'local patch consumer fits: '+JSON.stringify(reading));
        out.push({...reading,localPatchGeometry:{consumer:button}});
      }
      const checklistFetch=window.fetch,now=window.Date.now,base=new Date().setHours(12,0,0,0);
      const stamp=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')
        +'-'+String(date.getDate()).padStart(2,'0')+' '+String(date.getHours()).padStart(2,'0')
        +':'+String(date.getMinutes()).padStart(2,'0');
      const sites=[rows[0],rows[2]].map(row=>({...row.loc,locName:row.loc.name,
        lat:row.loc.latitude,lng:row.loc.longitude,numSpeciesAllTime:200,latestObsDt:day+' 08:00'}));
      sites[1].latestObsDt=stamp(new Date(base-15*86400000));
      const history=[0,7,14,21,28,35].flatMap((days,j)=>Array.from({length:days?1:6},(_,i)=>{
        const date=new Date(base);date.setDate(date.getDate()-days);date.setMinutes(date.getMinutes()-i-5);
        return {...rows[0],subId:'S173020'+j+i,subID:'S173020'+j+i,isoObsDate:stamp(date),
          userDisplayName:'Representative independent observer '+j+' '+i,groupId:'G173020'+j+i,numObservers:1};
      })).sort((a,b)=>b.isoObsDate.localeCompare(a.isoObsDate));
      let clock=base,heldHistory=null,releaseHistory=null,historyStarted=0;
      window.Date.now=()=>clock+=1000;
      try{
        window.fetch=function(request,options){
          const url=String(request);let body;
          const registry=url.match(/ref\/hotspot\/(US-WA-\d+)/);
          const historic=url.match(/data\/obs\/(US-WA-\d+)\/historic\/(\d+)\/(\d+)\/(\d+)/);
          const list=url.match(/product\/lists\/([^?]+)/);
          if(registry) body=sites.filter(site=>site.subnational2Code===registry[1]);
          else if(historic){
            historyStarted++;
            const site=sites.find(value=>value.subnational2Code===historic[1]);
            body=site===sites[1]?[]:[{...site,speciesCode:'fragul',comName:"Franklin's Gull",locationPrivate:false,
              obsDt:stamp(new Date(+historic[2],+historic[3]-1,+historic[4],12)),subId:'S17302999'}];
          }else if(list) body=[sites[0].subnational2Code,sites[0].locId].includes(list[1])?history:[];
          else return checklistFetch.call(this,request,options);
          const response=()=>new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
          return historic&&heldHistory?heldHistory.then(response):Promise.resolve(response());
        };
        A.clearChaseCache();A.fgWindowReset();A.fgSchedReset(clock);
        for(const button of ['coldBtn','hotBtn']){
          A.showSection(button==='coldBtn'?'coldPanel':'hotPanel',{load:false});
          const before=historyStarted;
          heldHistory=new Promise(resolve=>{releaseHistory=resolve;});
          const pending=button==='coldBtn'?A.runColdPatchScan({force:true}):A.runHotspotScan({force:true});
          for(let attempt=0;attempt<400&&historyStarted===before;attempt++){
            await new Promise(resolve=>setTimeout(resolve,10));
          }
          const bar=document.getElementById('loadBar'),track=document.getElementById('loadBarTrack');
          check(historyStarted>before&&!bar.hidden
            &&/Step 3 of 7.*County registries and dated history/.test(track.getAttribute('aria-valuetext')),
            'F1729 held actual '+button+' publishes accessible owned progress');
          const loading=scan('F1729 held major-region '+button);
          check(loading.over<=.5&&loading.docScrollW<=innerWidth+.5
            &&!['items','small','clipped','midword','crushed'].some(key=>(loading[key]||[]).length),
            'held history progress fits: '+JSON.stringify(loading));
          releaseHistory();heldHistory=null;
          const result=await pending;
          check(result&&(button==='coldBtn'?result.cold.length>0:result.busy.length===1),
            'F1611/F1610 populated actual '+button+': '+document.getElementById(button==='coldBtn'?'coldStatus':'hotStatus').textContent);
          if(button==='coldBtn'){
            const row=document.querySelector('#coldResults [data-hsloc]');
            row.scrollIntoView({block:'center',behavior:'instant'});
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            const timing=window.__dbg.buf.filter(entry=>entry.msg.startsWith('Cold visible ms ')).at(-1);
            const sample=timing&&JSON.parse(timing.msg.slice('Cold visible ms '.length));
            check(row.getBoundingClientRect().bottom>0 && row.getBoundingClientRect().top<innerHeight
              && Number.isFinite(sample?.fresh) && Number.isFinite(sample.settled),
              'F1812 visible Cold row and settlement: '+JSON.stringify([sample,row.getBoundingClientRect(),
                row.checkVisibility(),document.hidden,innerHeight,getComputedStyle(row).visibility]));
            window.scrollTo(0,0);
          }
          const reading=scan('F1611 F1610 actual major-region '+button);
          check(reading.over<=.5&&reading.docScrollW<=innerWidth+.5
            &&!['items','small','clipped','midword','crushed'].some(key=>(reading[key]||[]).length),
            'actual history consumer fits: '+JSON.stringify(reading));
          const panel=document.getElementById(button==='coldBtn'?'coldPanel':'hotPanel');
          const heading=panel.querySelector('h2').textContent;
          check(heading.includes(button==='coldBtn'?'Cold patches':'Busy Patches')
            &&!/bounded history|historical references|public-hotspot baselines/.test(heading),
            'F1732 concise authored history heading');
          out.push({...reading,localHistoryGeometry:{consumer:button,qualified:true,loading}});
        }
        const native=window.Capacitor;
        try {
          window.Capacitor={...native,Plugins:{...native?.Plugins,FullReport:{
            baseTimeZone:async()=>({...point,country:'US',zone:'America/Los_Angeles'})
          }}};
          A.showSection('sec-todBtn',{load:false});
          await A.LOADERS.todBtn.fn();
          const sample=document.getElementById('todLocal');
          check(sample.getBoundingClientRect().width>0,'F1618 explicit sampling action is visible');
          sample.click();
          for(let i=0;i<800&&sample.disabled;i++) await new Promise(resolve=>setTimeout(resolve,10));
          const status=document.getElementById('todStatus').textContent;
          check(!sample.disabled&&/21\/21 county-days/.test(status),'F1618 paired sample: '+status);
          const reading=scan('F1618 local solar report');
          check(reading.over<=.5&&reading.docScrollW<=innerWidth+.5
            &&!['items','small','clipped','midword','crushed'].some(key=>(reading[key]||[]).length),
            'local solar report fits: '+JSON.stringify(reading));
          out[out.length-1].localSolar=reading;
        } finally {window.Capacitor=native;}
        const tripSite={locId:'L1609101',locName:'Representative long named public wetland and wildlife area',
          lat:point.lat+1,lng:point.lng,countryCode:'US',subnational1Code:'US-WA',
          subnational2Code:'US-WA-073',locationPrivate:false};
        const solarFetch=window.fetch;
        window.fetch=function(request,options){
          const url=String(request);let body;
          if(url.includes('esriGeometryEnvelope')) body={features:url.includes('tigerweb')?[{attributes:{GEOID:'53'}}]:[]};
          else if(url.includes('ref/hotspot/US-WA?')) body=[tripSite];
          else if(url.includes('data/obs/US-WA-073/recent')) body=[{...tripSite,obsDt:day+' 12:00',
            speciesCode:'fragul',comName:"Franklin's Gull",subId:'S1609001',obsValid:true,howMany:1}];
          else return solarFetch.call(this,request,options);
          return Promise.resolve(new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}}));
        };
        A.showSection('sec-excBtn',{load:false});
        await A.setDayTripRange('from3to5');
        check(document.querySelector('#excResults .hscard'),'F1609 populated trip: '+document.getElementById('excStatus').textContent);
        const trip=scan('F1609 public travel sample');
        check(trip.over<=.5&&trip.docScrollW<=innerWidth+.5
          &&!['items','small','clipped','midword','crushed'].some(key=>(trip[key]||[]).length),
          'local travel report fits: '+JSON.stringify(trip));
        out[out.length-1].localTrip=trip;
      }finally{if(releaseHistory)releaseHistory();window.Date.now=now;}
    }finally{A.cancelStalledWork();window.fetch=fetch;A.setActiveReport('wa');A.setCountyView('');}
  }
  {
    const native=window.Capacitor,fetch=window.fetch,now=Date.now;
    const point={lat:49.28,lng:-123.12,label:'Canadian travel base'};
    try {
      A.setActiveReport('aba');
      await A.saveTempHome(point);
      A.showSection('sec-wxBtn',{load:false});
      window.Date.now=()=>Date.parse('2026-12-18T05:00:00Z');
      window.Capacitor={...native,Plugins:{...native?.Plugins,FullReport:{
        baseTimeZone:async()=>({...point,country:'CA',zone:'America/Vancouver'})
      }}};
      window.fetch=async function(request,options){
        const url=String(request);
        if(url.includes('api.open-meteo.com'))return Response.json({timezone:'America/Vancouver',
          daily_units:{time:'iso8601',temperature_2m_min:'°C',temperature_2m_max:'°C',precipitation_probability_max:'%'},
          daily:{time:['2026-12-17','2026-12-18'],temperature_2m_min:[0,-12],temperature_2m_max:[10,12],
            precipitation_probability_max:[100,0]}});
        if(/tigerweb.+\/5\/query/.test(url))return Response.json({features:[]});
        if(/statcan.+\/4\/query/.test(url))return Response.json({type:'FeatureCollection',features:[{
          type:'Feature',properties:{CDUID:'5915',CDNAME:'Greater Vancouver',PRUID:'59'},
          geometry:{type:'Polygon',coordinates:[[[-123.3,49.1],[-123,49.1],[-123,49.4],[-123.3,49.4],[-123.3,49.1]]]}
        }]});
        return fetch.call(this,request,options);
      };
      await A.LOADERS.wxBtn.fn();
      check(document.querySelector('#wxForecast a[href="https://open-meteo.com/"]'),
        'F1624 Canadian source: '+document.getElementById('wxStatus').textContent);
      const weather=scan('F1624 Canadian forecast');
      check(weather.over<=.5&&weather.docScrollW<=innerWidth+.5
        &&!['items','small','clipped','midword','crushed'].some(key=>(weather[key]||[]).length),
        'F1624 forecast must fit: '+JSON.stringify(weather));
      out[out.length-1].canadianForecast=weather;
    }finally{
      window.Date.now=now;window.Capacitor=native;window.fetch=fetch;
      await A.clearTempHome('layout');A.setActiveReport('wa');
    }
  }
  return out;
};
