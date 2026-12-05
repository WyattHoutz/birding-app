'use strict';

module.exports = async function todayLoadingLayout(scan, preparePersonalFixture, progress) {
  const A=window.__app, originalFetch=window.fetch, medium=window.HotspotCards.medium;
  const saved=new Map(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]));
  const mark=progress || function () {};
  function check(ok,message) { if(!ok) throw new Error('F1562 '+message); }
  function mismatch(a,b,path='cv') {
    if(a===b) return '';
    if(a===null || b===null || typeof a!=='object' || typeof b!=='object'
        || Array.isArray(a)!==Array.isArray(b)) return path+': '+JSON.stringify([a,b]);
    const keys=Object.keys(a).sort();
    const other=Object.keys(b).sort();
    if(JSON.stringify(keys)!==JSON.stringify(other)) return path+': different keys '+JSON.stringify({
      actual:keys.length,expected:other.length,
      extra:keys.filter(key=>!other.includes(key)).slice(0,3),
      missing:other.filter(key=>!keys.includes(key)).slice(0,3)
    });
    for(const key of keys) {
      const difference=mismatch(a[key],b[key],path+'.'+key);
      if(difference) return difference;
    }
    return '';
  }
  async function ready(pending,label) {
    let timer;
    try {
      return await Promise.race([pending,new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(new Error('F1562 controlled '+label+' did not settle: '
          +document.getElementById('destStatus').textContent)),15000);
      })]);
    } finally {clearTimeout(timer);}
  }
  const frame=()=>ready(new Promise(resolve=>requestAnimationFrame(resolve)),'frame callback');
  let cards=0,profile;
  try {
    A.cancelStalledWork();A.setActiveReport('wa');A.setCountyView('');
    A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
    const taxa=Array.from({length:40},(_,i)=>({code:'todayreview'+i,name:'Synthetic Today bird '+i}));
    await preparePersonalFixture(A,window,{yearList:[]},taxa);
    profile=A.chaseAcquisitionProfile();
    const feeds=window.BirdLogic.planFeeds(profile),recent=feeds.find(feed=>feed.kind==='recent');
    const rows=Array.from({length:1892},(_,i)=>({
      speciesCode:taxa[i%40].code,comName:taxa[i%40].name,
      locId:'LTODAY'+i%40,locName:'Representative Today patch '+i%40,
      lat:47.75+Math.floor((i%40)/8)*.005,lng:-122.16+(i%8)*.008,
      subnational1Code:'US-WA',subnational2Code:'US-WA-033',locationPrivate:false,
      obsDt:A.todayStr()+' 07:00',subId:'STODAY'+i,howMany:1
    }));
    const raw=Object.fromEntries(feeds.map(feed=>[feed.file,feed===recent ? rows : []]));
    const codes=taxa.map(row=>row.code),cv=A.computeChaseRows(profile,profile.slug,raw,codes);
    check(cv.destinations.length===10,'the large actual fixture must have ten selected qualified destinations');
    const now=Date.now();
    A.seedChase(profile.slug,{profile,cv,t:now,rows:raw,speciesCodes:codes,rarity:false,
      feedStates:Object.fromEntries(feeds.map(feed=>[feed.file,'ok'])),
      feedTimes:Object.fromEntries(feeds.map(feed=>[feed.file,now])),
      fetchBaseKey:A.chaseFetchBaseKey(profile),geoNotableKm:window.BirdLogic.geoNotableDistKm(profile)});
    for(let i=0;i<40;i++) {
      A.seedEbirdCache('data/obs/LTODAY'+i+'/recent?back=3',[]);
      A.seedEbirdCache('data/obs/LTODAY'+i+'/recent?back=7',[]);
    }
    window.fetch=function(request,options) {
      if(/api\.ebird\.org/.test(String(request))) {
        return Promise.resolve({ok:true,status:200,json:async()=>[],text:async()=>'[]'});
      }
      return originalFetch.call(this,new URL(request,location.href).href,options);
    };
    A.showSection('sec-destBtn',{load:false});
    mark('F1562 warming actual bundled and directory prerequisites');
    A.fgSchedReset(Date.now());
    const warmed=await ready(A.loadDestinations(),'warm control');
    const warmStarted=performance.now();
    while(document.getElementById('destStatus').getAttribute('aria-busy')==='true') {
      check(performance.now()-warmStarted<15000,'warm direct control exceeded its deadline: '
        +JSON.stringify({status:document.getElementById('destStatus').textContent,
          starts:A.fgWindowState().length,hold:A.holdWhy()}));
      await frame();
    }
    check(document.querySelectorAll('#destResults .hscard').length===10,
      'the warm control must retain ten successful cards: '+JSON.stringify({
        warmed,cards:document.querySelectorAll('#destResults .hscard').length,
        status:document.getElementById('destStatus').textContent,
        sameAcquisition:A.chaseFetchBaseKey(A.chaseAcquisitionProfile())===A.chaseFetchBaseKey(profile)
      }));
    window.HotspotCards.medium=function(...args){cards++;return medium.apply(this,args);};
    mark('F1562 real Chrome shell and Back');
    const retired=A.loadDestinations();
    await frame();
    mark('F1562 first actual frame before cards');
    check(cards===0,'the first frame must precede warm card preparation');
    const back=document.getElementById('navBack');
    check(!back.disabled,'Back must be enabled while the shell is pending');
    back.click();
    check(document.getElementById('sec-destBtn').hidden,'Back must not wait for readiness');
    check(await ready(retired,'retired shell')===false && cards===0,'late shell completion must retire without cards');
    mark('F1562 retired shell verified');
    A.showSection('sec-destBtn',{load:false});
    const pending=A.loadDestinations();
    await frame();
    mark('F1562 re-entry shell pending');
    check(cards===0,'re-entry must also allow the first shell frame');
    check(document.querySelectorAll('#destResults .hscard').length===10,
      'same-context successful cards must stay visible during the shell handoff');
    const shell=scan('F1562 Today pending shell');
    check(shell.over<=.5 && shell.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(shell[key]||[]).length),
    'pending shell controls must fit: '+JSON.stringify(shell));
    await ready(pending,'qualified preparation');
    mark('F1562 qualified preparation complete');
    const started=performance.now();
    while(document.getElementById('destStatus').getAttribute('aria-busy')==='true') {
      check(performance.now()-started<15000,'owned direct completion exceeded the controlled deadline');
      await frame();
    }
    const actual=[...document.querySelectorAll('#destResults [data-hsloc]')]
      .map(card=>card.getAttribute('data-hsloc')).sort();
    check(JSON.stringify(actual)===JSON.stringify(cv.destinations.map(row=>row.locId).sort()),
      'complete actual destination locations must be unchanged: '+JSON.stringify({
        actual,expected:cv.destinations.map(row=>row.locId).sort(),
        status:document.getElementById('destStatus').textContent
      }));
    const complete=await A.getChase(false);
    const difference=mismatch(complete.cv,cv);
    check(!difference,'all qualified birds, scores and geography must be unchanged: '+difference);
    const measured=scan('F1562 Today complete owned results');
    check(measured.over<=.5 && measured.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(measured[key]||[]).length),
    'complete Today controls/cards must fit: '+JSON.stringify(measured));
    mark('F1562 real Chrome shell and complete output verified');
    return [{...measured,todayLoadingGeometry:{observations:rows.length,targets:actual.length,
      firstFrameBeforeCards:true,backBeforeReady:true,completeOutput:true}}];
  } finally {
    window.fetch=originalFetch;window.HotspotCards.medium=medium;
    A.cancelStalledWork();
    if(profile) A.seedChase(profile.slug,null);
    for(const key of Object.keys(localStorage)) if(!saved.has(key)) localStorage.removeItem(key);
    for(const [key,value] of saved) localStorage.setItem(key,value);
    A.setActiveReport('wa');A.setCountyView('');
  }
};
