'use strict';

module.exports = async function candidateAlertsLayout(scan,preparePersonalFixture) {
  const A=window.__app,out=[],now=Date.now();
  const $=id=>document.getElementById(id);
  const check=(ok,message)=>{if(!ok)throw new Error('Candidate alerts: '+message);};
  const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const recent=new Date(now-60000),pad=value=>String(value).padStart(2,'0');
  const stamp=recent.getFullYear()+'-'+pad(recent.getMonth()+1)+'-'+pad(recent.getDate())
    +' '+pad(recent.getHours())+':'+pad(recent.getMinutes());
  const taxa=[
    {code:'whoswa',name:'Whooper Swan'},{code:'amekes',name:'American Kestrel'},
    {code:'blaphoe',name:'Black Phoebe'},{code:'attwoo',name:'American Three-toed Woodpecker'},
    {code:'bawwar',name:'Black-and-white Warbler'},{code:'swaspa',name:'Swamp Sparrow'},
    {code:'verfly',name:'Vermilion Flycatcher'}
  ];
  function record(label,detail) {
    const result=scan(label);
    result.candidateAlerts=detail;out.push(result);
  }
  A.cancelStalledWork();A.setActiveReport('wa');A.setCountyView('');
  A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
  await preparePersonalFixture(A,window,{yearList:[]},taxa);
  await A.selectNamingLocale('en');
  A.cancelStalledWork();A.showMenu();A.cancelStalledWork();await frames();
  const header=document.querySelector('header'),title=$('brandRefreshTitle');
  const saved=title.style.minHeight;
  title.style.minHeight='0';
  const control=header.getBoundingClientRect().height;
  title.style.minHeight=saved;await frames();
  function verifyHeader() {
    check(Math.abs(header.getBoundingClientRect().height-control)<=.5,
      'title action increased the main header height');
  }
  verifyHeader();
  title.style.minHeight=(control+24)+'px';
  let rejected=false;
  try {verifyHeader();}catch(error){rejected=/increased the main header height/.test(error.message);}
  title.style.minHeight=saved;check(rejected,'oversized title mutation survived');
  verifyHeader();
  for(const button of [$('brandSettings'),title]) {
    const box=button.getBoundingClientRect();
    check(box.width>=44 && box.height>=44 && button.getAttribute('aria-label')==='Refresh Bird Chaser',
      'main brand action needs an explicit refresh label and full touch target');
  }
  record('F1573 native main brand refresh actions',
    {headerHeight:header.getBoundingClientRect().height,mutationsKilled:1});
  const locations=[
    {locName:'Representative Public Wildlife Observation Area',locId:'L1570',locationPrivate:false,lat:47.76,lng:-122.16},
    {locName:'Distant Public Wildlife Observation Area',locId:'L1571',locationPrivate:false,lat:48.31,lng:-122.84},
    {locName:'Private site',locId:'',locationPrivate:true,lat:47.76,lng:-122.16}
  ];
  for(const location of locations) {
    check(await A.saveMegaSnapshot([Object.assign({speciesCode:'whoswa',comName:'Whooper Swan',
      obsDt:stamp,subId:'S157000'},location)],true),'actual Mega snapshot did not persist');
    A.showSection('sec-surgeBtn',{load:false});
    A.renderSurge([],[],[],[],[],{mega:'ok',deferPhotos:true,suppressNotifications:true});
    await frames();
    const card=$('surgeFeed').querySelector('[data-alert-kind="mega"][data-species-code="whoswa"]');
    check(card,'actual qualified Mega did not render');
    const headline=card.querySelector('.surgealerttitle');
    const text=headline.cloneNode(true);
    text.querySelectorAll('.maplink').forEach(link=>link.remove());
    check(text.textContent.trim()==='Mega rarity Whooper Swan recently seen at '+location.locName,
      'Mega headline must retain the exact requested connector: '+headline.textContent);
    check(headline.querySelector('.splink').tabIndex===0,'Mega bird action is not keyboard reachable');
    check(!!headline.querySelector('.hslink')===!!location.locId,'Mega invented or lost a hotspot identity');
    check(!!headline.querySelector('.surge-private-place')===!!location.locationPrivate,
      'Mega must emphasize only explicit private identity');
    check(!!headline.querySelector('.maplink')===!!location.locationPrivate,
      'this private source has usable coordinates and needs its separate Maps action');
    record('F1570 actual Mega '+(location.locationPrivate?'private':location.locId),
      {headline:headline.textContent,hotspot:!!location.locId});
  }
  await A.saveMegaSnapshot([],true);
  const day=new Date(now-2*86400000).toISOString().slice(0,10);
  const prior=new Date(now-3*86400000).toISOString().slice(0,10);
  const reports=[];
  function report(code,name,date,index) {
    return {kind:'Rarity',code,name,dateStr:date,subId:'S157200'+index,
      obsId:'OBS1572'+index,observer:'Synthetic observer '+index,
      loc:'Personal reported location',lat:47.75,lon:-122.16,location_private:true,
      __stateRba:true,ppteSourceRegion:'US-WA',subnational1Code:'US-WA',
      ppteRarity:{code,region:'US-WA',at:now,observedAt:date.slice(0,10)}};
  }
  for(let i=0;i<3;i++)reports.push(report('verfly','Vermilion Flycatcher',day+' '+(10+i)+':00',i));
  for(let i=0;i<2;i++)reports.push(report('swaspa','Swamp Sparrow',day+' '+(10+i)+':00',i+3));
  reports.push(report('verfly','Vermilion Flycatcher',prior+' 08:00',5));
  reports.push(report('verfly','Vermilion Flycatcher',stamp,6));
  const event=A.ppteEvents(reports)[0];
  check(event,'actual PPTE evidence did not qualify');
  for(const publicSite of [null,{locId:'L1572',locName:'Representative Public Wildlife Observation Area',
    lat:47.75,lng:-122.16}]) {
    const value=Object.assign({},event,{publicHotspot:publicSite});
    A.renderSurge([],[],[],[],[],{ppte:'ok',ppteRows:[value],deferPhotos:true,suppressNotifications:true});
    await frames();
    const headline=$('surgeFeed').querySelector('[data-alert-kind="ppte"] .surgealerttitle');
    check(headline,'actual PPTE card disappeared before geometry inspection');
    check(!!headline.querySelector('.hslink')===!!publicSite,'PPTE public/private destinations were confused');
    if(!publicSite)check(headline.querySelector('[data-ppte-open]').textContent==='View in Twitches',
      'personal location must remain plain beside its explicitly named destination');
    record('F1572 actual '+(publicSite?'public':'personal')+' PPTE',{publicHotspot:!!publicSite});
  }
  A.renderSurge([],[],[],[],[],{ppte:'ok',ppteRows:[event],deferPhotos:true,suppressNotifications:true},[{
    locId:'L1573',locName:'Representative Public Wildlife Observation Area',species:[
      {code:'attwoo',comName:'American Three-toed Woodpecker',rare:true,dateStr:stamp},
      {code:'bawwar',comName:'Black-and-white Warbler',rare:true,dateStr:stamp}
    ]
  }]);
  await frames();
  const patch=$('surgeFeed').querySelector('[data-alert-kind="patch"]');
  check(patch.querySelector('.surge-essential').textContent.includes(
    'Target birds: American Three-toed Woodpecker, Black-and-white Warbler'),'Top Patch targets are not visible');
  record('F1571 full Top Patch qualified names',{targets:2});
  A.showMenu();A.cancelStalledWork();A.updateRecentBirdGen();await frames();
  const recentPatch=$('recentBirdGenRows').querySelector('.recent-patch-yield');
  check(recentPatch && recentPatch.textContent.includes('Woodpecker'),
    'Recent lost its qualified patch names');
  const recentPrivate=$('recentBirdGenRows').querySelector('[data-ppte-open]');
  check(recentPrivate && recentPrivate.textContent==='View in Twitches',
    'Recent disguised personal-place navigation');
  record('F1571 F1572 Recent target names and explicit actions',{targets:2});
  A.showSection('sec-stakeHsBtn',{load:false});
  A.renderStakeHs('L1575','Public sorting fixture',[],[
    {speciesCode:'blaphoe',comName:'Black Phoebe',locId:'L1575',obsDt:stamp},
    {speciesCode:'amekes',comName:'American Kestrel',locId:'L1575',obsDt:stamp}
  ],{},false,'loaded',null,{rarityReady:true,
    rarityContext:JSON.stringify(['US-WA',A.chaseFetchBaseKey(A.chaseProfile())]),
    twitches:[{code:'blaphoe',kind:'Rarity',name:'Black Phoebe',dateStr:stamp}]});
  await frames();
  check(Array.from($('stakeHsResults').querySelectorAll('.hsunseen .splink[data-code]'))
    .map(link=>link.dataset.code).join(',')==='amekes,blaphoe','Stakeout still prioritizes its rarity batch');
  record('F1575 full merged unseen name order',{species:2});
  await A.setWatchlist([{code:'attwoo',name:'American Three-toed Woodpecker'},
    {code:'bawwar',name:'Black-and-white Warbler'}]);
  A.cancelStalledWork();A.showSection('sec-nvResults',{load:false});A.renderWatch();
  await frames();
  const copy=$('nvCopyBtn'),copyBox=copy.getBoundingClientRect();
  check(!copy.closest('[hidden]') && copyBox.width>0 && copyBox.height>=44,
    'F1184 Watch Markdown copy must be visible with a 44px touch target');
  check($('nvBtn').closest('.row').hidden,'F1184 obsolete Watch loader must stay hidden');
  copy.focus();
  check(document.activeElement===copy,'F1184 Watch Markdown copy must be keyboard reachable');
  record('sec-nvResults',{feature:'F1184',copyHeight:copyBox.height});
  const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
  try {
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:()=>Promise.reject(new Error('Synthetic clipboard denial'))
    }});
    copy.click();await frames();
    check(!$('nvCopyFallback').hidden && $('nvCopyText').value===A.watchlistMarkdown(),
      'F1184 manual recovery must expose the current exact Markdown');
    record('F1184 manual Watch Markdown recovery',{manualCopy:true});
  } finally {
    if(clipboard)Object.defineProperty(navigator,'clipboard',clipboard);
    else delete navigator.clipboard;
    A.renderWatch();
  }
  const highlights=taxa.slice(0,6).flatMap((bird,i)=>Array.from({length:i?1:3},(_,site)=>({
    code:bird.code,name:bird.name,reports:4,distMi:5,locId:'LF1641'+i+site,
    locName:'Representative Public Wildlife Observation Area '+i+site,
    whenStr:new Date(now-(i*30+site*5+10)*60000).toLocaleString('sv-SE').slice(0,16),
    subId:'SF1641'+i+site,count:1
  })));
  A.renderSurge([],[],[],highlights,[],{observations:'retained',foyRows:[],
    deferPhotos:true,suppressNotifications:true});
  const fullCount=$('surgeFeed').children.length;
  A.showMenu();A.cancelStalledWork();A.updateRecentBirdGen();await frames();
  const cards=[...$('recentBirdGenRows').children];
  check(fullCount===8 && cards.length===5,'F1641 five representatives must preserve all eight Full site events: '
    +JSON.stringify({fullCount,recentCount:cards.length,
      full:[...$('surgeFeed').children].map(row=>({kind:row.dataset.alertKind,code:row.dataset.speciesCode,
        latest:row.dataset.surgeLatest})),recent:cards.map(row=>row.textContent)}));
  check(cards.filter(row=>row.textContent.includes(taxa[0].name)).length===1,
    'F1641 same bird/type must occupy only one highlight');
  check(cards.some(row=>row.textContent.includes(taxa[4].name)),
    'F1641 representative selection must precede the cap');
  check(cards.every(row=>!row.textContent.includes('Representative Public')),
    'F1641 Recent must retain compact bird-only presentation');
  record('F1641 Recent species-type highlights',{fullCount,recentCount:cards.length});
  return out;
};
