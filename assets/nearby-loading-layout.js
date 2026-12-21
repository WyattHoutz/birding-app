'use strict';

module.exports = async function nearbyLoadingLayout(scan, preparePersonalFixture, auditStage) {
  const A=window.__app, fetch=window.fetch, medium=window.HotspotCards.medium;
  const radius=document.getElementById('quickRadius'), originalRadius=radius.value;
  const saved=new Map(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]));
  const results=[],frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const stage=label=>auditStage('F1566 Nearby '+label);
  let directory=[],hold=false,release,profile;
  function check(ok,message) {if(!ok)throw new Error('F1566 '+message);}
  async function until(predicate,message) {
    const deadline=performance.now()+15000;
    while(!predicate()) {check(performance.now()<deadline,message);await frame();}
  }
  window.fetch=function(request,options) {
    const url=String(request);
    if(/api\.ebird\.org/.test(url)) {
      if(/ref\/hotspot\/geo/.test(url) && hold) return new Promise(resolve=>{
        release=rows=>resolve({ok:true,status:200,json:async()=>rows,text:async()=>JSON.stringify(rows)});
      });
      const body=/ref\/hotspot\/geo/.test(url)?directory:[];
      return Promise.resolve({ok:true,status:200,json:async()=>body,text:async()=>JSON.stringify(body)});
    }
    return fetch.call(this,new URL(request,location.href).href,options);
  };
  try {
    A.cancelStalledWork();A.setActiveReport('wa');A.setCountyView('');
    localStorage.setItem(A.homeKey('lng'),'-122.16');
    A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
    const taxa=Array.from({length:40},(_,i)=>({code:'nearbyreview'+i,name:'Synthetic Nearby bird '+i}));
    await preparePersonalFixture(A,window,{yearList:[]},taxa);
    // Measure one load of the entire local fixture, not a Closest load plus a repaint.
    radius.value='5';
    let control=0;
    for(const count of [24,1892]) for(const mode of ['cold','warm']) {
      stage(count+' '+mode);
      A.showSection('sec-quickBtn',{load:false});
      if(mode==='cold')localStorage.setItem(A.homeKey('lat'),String(47.75+(++control)*.001));
      const places=count<100?4:40,now=Date.now();
      directory=Array.from({length:places},(_,i)=>({
        locId:'LNEARBY'+i,locName:'Synthetic Nearby patch '+i,
        lat:47.75+Math.floor(i/8)*.005,lng:-122.16+(i%8)*.008,
        subnational1Code:'US-WA',subnational2Code:'US-WA-033',
        numSpeciesAllTime:200+i,latestObsDt:A.todayStr()+' 07:00'
      }));
      profile=A.chaseAcquisitionProfile();
      const feeds=window.BirdLogic.planFeeds(profile),recent=feeds.find(feed=>feed.kind==='recent');
      const rows=Array.from({length:count},(_,i)=>({
        ...directory[i%places],speciesCode:taxa[i%places].code,comName:taxa[i%places].name,
        locationPrivate:false,obsDt:A.todayStr()+' 07:00',subId:'SNEARBY'+i,howMany:1
      }));
      const raw=Object.fromEntries(feeds.map(feed=>[feed.file,feed===recent?rows:[]]));
      const codes=taxa.slice(0,places).map(row=>row.code);
      A.seedChase(profile.slug,{profile,cv:A.computeChaseRows(profile,profile.slug,raw,codes),
        t:now,rows:raw,speciesCodes:codes,rarity:false,
        feedStates:Object.fromEntries(feeds.map(feed=>[feed.file,'ok'])),
        feedTimes:Object.fromEntries(feeds.map(feed=>[feed.file,now])),
        fetchBaseKey:A.chaseFetchBaseKey(profile),geoNotableKm:window.BirdLogic.geoNotableDistKm(profile)});
      for(const row of directory) for(const days of [3,30])
        A.seedEbirdCache('data/obs/'+row.locId+'/recent?back='+days,[]);
      await A.ensurePatchScope(A.activeScope());
      const key=A.quickCacheKey(A.quickAnchor('home'));
      if(mode==='warm') check(await A.zcPut(key,{t:now,rows:directory}),'warm directory must be durable');
      let cards=0,firstCardMs=null;
      const start=performance.now();
      window.HotspotCards.medium=function(...args) {
        cards++;if(firstCardMs===null)firstCardMs=performance.now()-start;
        return medium.apply(this,args);
      };
      A.fgSchedReset(Date.now());
      const loading=A.loadQuickOuting('home');
      await frame();
      check(cards===0,'the first shell frame must precede card preparation');
      check(!document.getElementById('navBack').disabled,'Back must be usable during the shell');
      await loading;
      const host=document.getElementById('quickResults');
      while(host.querySelector('.progressive-more'))host.querySelector('.progressive-more').click();
      const actual=[...host.querySelectorAll('[data-hsloc]')].map(card=>card.dataset.hsloc).sort();
      check(JSON.stringify(actual)===JSON.stringify(directory.map(row=>row.locId).sort()),
        'complete qualified output must survive progressive batches '+JSON.stringify({
          anchor:A.quickAnchor('home'),radius:document.getElementById('quickRadius').value,
          actual:actual.length,expected:directory.length,status:document.getElementById('quickStatus').textContent}));
      const measured=scan('F1566 Nearby '+count+' '+mode);
      measured.nearbyLoading={count,mode,places:actual.length,firstCardMs,
        elapsedMs:performance.now()-start,firstFrameBeforeCards:true};
      results.push(measured);
      window.HotspotCards.medium=medium;
    }
    localStorage.setItem(A.homeKey('lat'),'47.759');
    stage('held provider');
    A.showSection('sec-quickBtn',{load:false});
    hold=true;release=null;A.fgSchedReset(Date.now());
    const loading=A.loadQuickOuting('home');
    await until(()=>!!release,'actual held directory provider must start');
    const held=scan('F1566 Nearby held provider');
    held.nearbyLoading={heldProvider:true,backEnabled:!document.getElementById('navBack').disabled};
    check(held.nearbyLoading.backEnabled,'Back must not wait for the provider');
    results.push(held);
    document.getElementById('navBack').click();
    const status=document.getElementById('quickStatus').textContent;
    release(directory);await loading;hold=false;
    check(document.getElementById('sec-quickBtn').hidden,'late provider must not navigate back');
    check(!document.querySelector('#quickResults .hscard'),'late provider must not publish cards');
    check(document.getElementById('quickStatus').textContent===status,'late provider must not update status');
    const retired=scan('F1566 Nearby retired provider');
    retired.nearbyLoading={retiredProvider:true};
    results.push(retired);
    for(const slug of ['aba','lower48']) {
      A.cancelStalledWork();A.setActiveReport(slug);
      localStorage.setItem(A.homeKey('lat'),'49.25');
      localStorage.setItem(A.homeKey('lng'),'-123.1');
      directory=[{locId:'LF1597layout',locName:'Representative Canadian Public Wildlife Observation Area',
        lat:49.25,lng:-123.1,subnational1Code:'CA-BC',countryCode:'CA',
        numSpeciesAllTime:200,latestObsDt:A.todayStr()+' 07:00'}];
      A.showSection('sec-quickBtn',{load:false});A.fgSchedReset(Date.now());
      await A.loadQuickOuting('home');
      const expected=slug==='aba'?1:0;
      check(document.querySelectorAll('#quickResults [data-hsloc]').length===expected,
        'F1597 Canadian anchor must retain ABA membership and withhold Lower 48 outsiders');
      const local=scan('F1597 '+slug+' bounded local Nearby');
      local.nearbyLoading={majorRegion:slug,cards:expected};
      results.push(local);
    }
    stage('complete');
    return results;
  } finally {
    if(release)release([]);
    window.fetch=fetch;window.HotspotCards.medium=medium;A.cancelStalledWork();
    radius.value=originalRadius;
    if(profile)A.seedChase(profile.slug,null);
    for(const key of Object.keys(localStorage))if(!saved.has(key))localStorage.removeItem(key);
    for(const [key,value] of saved)localStorage.setItem(key,value);
    A.setActiveReport('wa');A.setCountyView('');
  }
};
