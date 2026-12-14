'use strict';

module.exports = async function currentReleaseLayout(scan, preparePersonalFixture, readCard) {
  const A=window.__app, out=[];
  function check(ok,message) { if(!ok) throw new Error('F1666 F1699 '+message); }
  A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
  A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
  await A.setPersonalPeriod('current');
  const taxa=[
    {code:'fragul',name:"Franklin's Gull",sci:'Leucophaeus pipixcan',familySci:'Laridae'},
    {code:'lewwoo',name:"Lewis's Woodpecker",sci:'Melanerpes lewis',familySci:'Picidae'},
    {code:'tersan',name:'Terek Sandpiper',sci:'Xenus cinereus',familySci:'Scolopacidae'},
    {code:'gyrfal',name:'Gyrfalcon',sci:'Falco rusticolus',familySci:'Falconidae'}
  ];
  const largeFamily=Array.from({length:40},(_,i)=>({
    code:'geometrybird'+i,name:'Representative Long Named Woodpecker '+i,
    sci:'Representative species '+i,familySci:'Picidae'
  }));
  const expandedFamilies=[
    {code:'geometryfly',name:'Representative Flycatcher',sci:'Representative tyrant',
      familySci:'Tyrannidae',familyCom:'Tyrant Flycatchers'},
    {code:'geometryowl',name:'Representative Owl',sci:'Representative owl',
      familySci:'Strigidae',familyCom:'Owls'},
    {code:'geometrychat',name:'Representative Chat',sci:'Representative chat',
      familySci:'Muscicapidae',familyCom:'Old World Flycatchers and Chats'}
  ];
  await preparePersonalFixture(A,window,{yearList:taxa.slice(0,2)},taxa.concat(largeFamily,expandedFamilies));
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
  A.showSection('sec-scorecardBtn',{load:false});A.renderScorecard(page,common);
  const checkbox=document.getElementById('scorecardUnseen');
  check(checkbox && checkbox.getAttribute('aria-pressed')==='false','All annual birds is the initial accessible filter');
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
  out.push({...measured,regionScorecard:{allRows:4,intersectionPercent:50,checkbox:true,sort:true}});
  const largePage={...page,declared:page.rows.length+largeFamily.length+expandedFamilies.length,
    rows:page.rows.concat(largeFamily.concat(expandedFamilies).map(row=>({
    ...row,date:A.todayStr(),observedAt:A.todayStr()+' 09:00',sensitive:false
  })))};
  A.setScorecardAnnual('US-WA',largePage);A.renderScorecard(largePage);
  for(const family of expandedFamilies){
    check(document.querySelector('[data-scorecard-metric="'+family.familySci+'"] strong').textContent===family.familyCom,
      'F1716 previously aggregated families have explicit matching coverage bars');
  }
  check(document.querySelector('[data-scorecard-metric="Picidae"]').textContent.includes('1/41'),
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
    'F1716 real viewport intersection appends the remaining known row without replacing focused content');
  for(const name of group.querySelectorAll('.scorecard-bird')){
    const box=name.getBoundingClientRect(),date=name.closest('tr').lastElementChild.getBoundingClientRect();
    check(name.title===name.textContent && box.right<=date.left+.5
      && getComputedStyle(name).whiteSpace==='nowrap','expanded long-name family retains accessible single-line rows');
  }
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
  const owner=A.personalListOwner(),year=String(new Date().getFullYear());
  const totalReadings=[];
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
      && parseFloat(getComputedStyle(value).fontSize)>parseFloat(getComputedStyle(scope).fontSize),
      'the large participant heading retains exact count and readable adjacent region/period');
    const totals=scan('F1707 F1710 compact header and prominent scoped leaderboard total · '+period);
    check(totals.over<=.5 && totals.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(totals[key]||[]).length),
      'scoped totals fit actual narrow/enlarged header and leaderboard: '+JSON.stringify(totals));
    totalReadings.push(totals);
  }
  out.push({...totalReadings[1],scopedParticipantTotals:{
    compact:true,exactAccessible:true,prominent:true,periods:[year,'AAAA'],readings:totalReadings
  }});
  await A.setPersonalPeriod('current');
  check(A.personalListOwner().period==='year:'+year,
    'the scoped-total fixture returns the annual context required by dependent consumers');
  return out;
};
