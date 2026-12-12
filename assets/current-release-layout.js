'use strict';

module.exports = async function currentReleaseLayout(scan, preparePersonalFixture, readCard) {
  const A=window.__app, out=[];
  function check(ok,message) { if(!ok) throw new Error('F1666 F1699 '+message); }
  A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
  A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
  A.setPersonalPeriod('current');
  const taxa=[
    {code:'fragul',name:"Franklin's Gull",sci:'Leucophaeus pipixcan'},
    {code:'lewwoo',name:"Lewis's Woodpecker",sci:'Melanerpes lewis'},
    {code:'tersan',name:'Terek Sandpiper',sci:'Xenus cinereus'},
    {code:'gyrfal',name:'Gyrfalcon',sci:'Falco rusticolus'}
  ];
  await preparePersonalFixture(A,window,{yearList:taxa.slice(0,2)},taxa);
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
  check(checkbox && checkbox.checked,'Unseen only is the initial accessible filter');
  check(/50.0%/.test(document.querySelector('.scorecard-summary').textContent),'score is an exact personal/regional intersection');
  check(document.querySelectorAll('[data-scorecard-code]').length===2,'unseen mode retains the two genuinely unseen birds');
  checkbox.click();
  check(document.querySelectorAll('[data-scorecard-code]').length===4,'All includes every annual bird with explicit membership');
  document.querySelector('[data-scorecard-sort="common"]').click();
  check(document.querySelector('[data-scorecard-code]').dataset.scorecardCode==='lewwoo','Commonness sort uses measured sample values');
  const measured=scan('F1699 actual Region Scorecard all-bird table');
  check(measured.over<=.5 && measured.docScrollW<=innerWidth+.5
    && !['items','small','clipped','midword','crushed','sharedControls'].some(key=>(measured[key]||[]).length),
    'score, filters and table must fit: '+JSON.stringify(measured));
  for(const button of document.querySelectorAll('#scorecardResults button, #scorecardLeaderboard')) {
    const rect=button.getBoundingClientRect();
    check(rect.height>=44 && rect.left>=0 && rect.right<=innerWidth+.5,
      'every scorecard action stays reachable at readable text size: '+JSON.stringify({
        label:button.textContent,left:rect.left,right:rect.right,height:rect.height,width:innerWidth}));
  }
  out.push({...measured,regionScorecard:{allRows:4,intersectionPercent:50,checkbox:true,sort:true}});
  return out;
};
