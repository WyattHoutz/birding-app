'use strict';

module.exports = async function retainedWriterLayout(scan, preparePersonalFixture, progress) {
  const A=window.__app,mark=progress || function () {};
  const saved=new Map(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]));
  const stringify=JSON.stringify,pack=window.BirdPersistence.packJson,fetch=window.fetch;
  const marker='synthetic F1567 browser writer';
  let release,measuring=false,serializations=0,profile;
  function check(ok,message) {if(!ok)throw new Error('F1567 '+message);}
  async function ready(promise,label) {
    let timer;
    try {return await Promise.race([promise,new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(new Error('F1567 '+label+' exceeded its controlled deadline')),15000);
    })]);} finally {clearTimeout(timer);}
  }
  const frame=()=>ready(new Promise(resolve=>requestAnimationFrame(resolve)),'frame');
  try {
    A.cancelStalledWork();A.setActiveReport('wa');A.setCountyView('');
    A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
    const taxa=Array.from({length:40},(_,i)=>({code:'writerbird'+i,name:'Synthetic writer bird '+i}));
    await preparePersonalFixture(A,window,{yearList:[]},taxa);
    localStorage.setItem('ebird_api_key','AUDITKEY');
    profile=A.chaseAcquisitionProfile();
    const feeds=window.BirdLogic.planFeeds(profile),notable=feeds.find(feed=>feed.kind==='notable');
    check(notable,'the real Bird Gen fixture needs a notable feed');
    const rows=Array.from({length:1892},(_,i)=>({
      speciesCode:taxa[i%40].code,comName:taxa[i%40].name,
      locId:'LWRITER'+i%40,locName:'Public synthetic writer patch '+i%40,
      lat:47.75,lng:-122.16,subnational1Code:'US-WA',subnational2Code:'US-WA-033',
      locationPrivate:false,obsDt:A.todayStr()+' 07:00',subId:'SWRITER'+i,howMany:1
    }));
    const raw=Object.fromEntries(feeds.map(feed=>[feed.file,feed===notable ? rows : []]));
    const cv=A.computeChaseRows(profile,profile.slug,raw),now=Date.now();
    check(cv.merged.length>0,'complete observed evidence must exist before measurement');
    const snapshot={profile,cv,t:now,rows:raw,rarity:false,
      feedStates:Object.fromEntries(feeds.map(feed=>[feed.file,'ok'])),
      feedTimes:Object.fromEntries(feeds.map(feed=>[feed.file,now])),
      fetchBaseKey:A.chaseFetchBaseKey(profile),geoNotableKm:window.BirdLogic.geoNotableDistKm(profile)};
    A.seedChase(profile.slug,snapshot);
    const unrelatedKey=A.bcReal('ebird_surge_retained_v1:unrelated-audit-scope');
    const unrelated='j:{"sentinel":"unrelated-scope"}';
    localStorage.setItem(unrelatedKey,unrelated);
    const merged=cv.merged.map((row,i)=>({...row,padding:marker+i+' '+('synthetic payload '.repeat(64))}));
    await A.saveSurgeRetainedPart('observed',{state:'ok',merged,events:[],needs:[],patches:[]});
    A.showSection('sec-surgeBtn',{load:false});
    JSON.stringify=function(...args) {
      const result=stringify.apply(this,args);
      if(measuring && typeof result==='string' && result.includes(marker))serializations++;
      return result;
    };
    mark('F1567 four real gzip progressive updates');
    measuring=true;
    const writes=Promise.all([1,2,3,4].map(revision=>A.saveSurgeRetainedPart('mass',{
      state:'ok',rows:[],revision
    })));
    check((await ready(writes,'four durable updates')).every(Boolean),'every progressive write must be durable');
    measuring=false;JSON.stringify=stringify;
    check(serializations===8,'writer must not repeat full-model serialization: '+serializations);
    window.BirdPersistence.packJson=function(value,...args) {
      return pack.call(this,value,...args).then(payload=>{
        if(!release && value?.parts?.observed) return new Promise(resolve=>{release=()=>resolve(payload);});
        return payload;
      });
    };
    mark('F1567 separate real codec acknowledgment and actual Back');
    const held=A.saveSurgeRetainedPart('mass',{state:'ok',rows:[],revision:5});
    const waiting=performance.now();
    while(!release) {
      check(performance.now()-waiting<15000,'the real codec must reach the held acknowledgment');
      await frame();
    }
    const started=performance.now();
    document.getElementById('navBack').click();
    const backMs=performance.now()-started;
    check(document.getElementById('sec-surgeBtn').hidden,'Back must work before the codec acknowledgment');
    release();
    check(await ready(held,'held codec acknowledgment'),'Back cannot drop an admitted durable update');
    window.BirdPersistence.packJson=pack;
    const key=A.bcReal('ebird_surge_retained_v1:'+A.activeScope().cacheIdentity);
    check(localStorage.getItem(key).startsWith('z:'),'durable storage must remain real gzip');
    const retained=await A.loadSurgeRetainedAsync();
    check(stringify(retained.observed.merged)===stringify(merged),'all retained observations and nested fields must survive');
    check(retained.mass.revision===5,'the last progressive revision must remain durable');
    retained.observed.merged[0].padding='caller mutation';
    check((await A.loadSurgeRetainedAsync()).observed.merged[0].padding.startsWith(marker),
      'returned projections must remain isolated');
    window.fetch=function(request,options) {
      const url=new URL(request,location.href);
      if(url.origin===location.origin)return fetch.call(this,url.href,options);
      return Promise.resolve({ok:true,status:200,headers:{get:()=>null},json:async()=>[],text:async()=>'[]'});
    };
    A.cancelStalledWork();A.showSection('sec-surgeBtn',{load:false});A.fgSchedReset(Date.now());
    A.seedChase(profile.slug,{...snapshot,stale:false,partial:false,feedFailed:false,feedComplete:true});
    const expected=A.surgeObservedResult(snapshot,Date.now()).merged;
    const loadStarted=performance.now();
    let firstSourceMs=null;
    const observer=new MutationObserver(()=>{
      if(firstSourceMs===null && document.getElementById('surgeResults').dataset.sourceObservations==='ok')
        firstSourceMs=performance.now()-loadStarted;
    });
    observer.observe(document.getElementById('surgeResults'),{attributes:true,childList:true,subtree:true});
    let result;
    try {result=await ready(A.loadSurge(undefined,false,{fullRefresh:true,reuseFresh:true}),
      'actual complete Bird Gen');}
    finally {observer.disconnect();}
    check(['ok','partial'].includes(result.state),'actual source outcomes must reach a non-cancelled terminal');
    const complete=await A.loadSurgeRetainedAsync();
    const envelope=await A.unpackJson(localStorage.getItem(key));
    check(envelope.parts.observed.value.state==='ok','complete durable observed source must remain successful: '+stringify({
      terminal:result.state,observed:envelope.parts.observed.value.state,
      warnings:window.__dbg.buf.filter(row=>/Bird gen recent|netErr:|Chase.*fail/.test(row.msg)).map(row=>row.msg)
    }));
    check(stringify(envelope.parts.observed.value.merged)===stringify(expected)
      && stringify(complete.observed.merged)===stringify(expected),
      'complete actual Bird Gen must preserve every observed bird and all downstream fields');
    check(localStorage.getItem(unrelatedKey)===unrelated,'unrelated scope bytes must remain unchanged');
    const measured=scan('F1567 complete Bird Gen after retained writer');
    check(measured.over<=.5 && measured.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(measured[key]||[]).length),
    'actual completed controls must fit: '+stringify(measured));
    mark('F1567 complete compressed writer and downstream Bird Gen verified');
    return [{...measured,retainedWriter:{serializations,measuredWrites:4,writes:5,observations:merged.length,
      backBeforeAcknowledgment:true,backMs,firstSourceMs,completeMs:performance.now()-loadStarted,
      terminal:result.state}}];
  } finally {
    measuring=false;if(release)release();
    JSON.stringify=stringify;window.BirdPersistence.packJson=pack;window.fetch=fetch;
    A.cancelStalledWork();if(profile)A.seedChase(profile.slug,null);
    for(const key of Object.keys(localStorage))if(!saved.has(key))localStorage.removeItem(key);
    for(const [key,value] of saved)localStorage.setItem(key,value);
    A.setActiveReport('wa');A.setCountyView('');
  }
};
