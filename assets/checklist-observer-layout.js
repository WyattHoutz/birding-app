'use strict';

module.exports = async function checklistObserverLayout(scan) {
  const A=window.__app, originalFetch=window.fetch, results=[];
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function settleSupportingEvidence() {
    const evidence=A.speciesLookupSupportingEvidence();
    check(evidence&&evidence.rarityPromise&&evidence.wikiPromise&&evidence.taxonomyPromise,
      'lookup must start owned supporting evidence before retaining checklist nodes');
    await Promise.all([evidence.taxonomyPromise,
      evidence.historyPromise,evidence.wikiPromise,evidence.rarityPromise]);
  }
  const stage=label=>originalFetch('/__audit-stage',{method:'POST',body:'F1591 '+label});
  function check(ok,message) {if(!ok)throw new Error('F1591 '+message);}
  async function until(predicate,message,diagnostics) {
    const deadline=performance.now()+15000;
    while(!predicate()) {
      if(performance.now()>=deadline)check(false,message+(diagnostics?' '+JSON.stringify(diagnostics()):''));
      await frame();
    }
  }
  window.fetch=function(request,options) {
    if(/api\.ebird\.org/.test(String(request)))return Promise.resolve({
      ok:true,status:200,json:async()=>[],text:async()=>'[]'});
    return originalFetch.call(this,new URL(request,location.href).href,options);
  };
  try {
    for(const grouped of [true,false]) {
      await stage((grouped?'grouped':'flat')+' setup');
      A.cancelStalledWork();A.clearSpeciesLookup();A.setActiveReport('wa');A.setCountyView('');
      A.showSection('sec-spLookupBtn',{load:false});
      const stamp=new Date(Date.now()-86400000).toISOString().slice(0,19);
      const rows=Array.from({length:12},(_,i)=>({
        speciesCode:'verfly',comName:'Vermilion Flycatcher',
        subId:'S1591-LAYOUT-'+grouped+'-'+i,obsDt:stamp,howMany:1,
        locId:'L1591-LAYOUT',locName:'Synthetic private checklist locality',
        locationPrivate:true,lat:47.8,lng:-122.16,
        subnational1Code:'US-WA',subnational2Code:'US-WA-033',
        userDisplayName:i===0?'Synthetic known observer':'',obsValid:true,obsReviewed:true
      }));
      const held=new Map();
      rows.forEach(row=>A.seedEbirdCache('product/checklist/view/'+row.subId,
        new Promise(resolve=>held.set(row.subId,resolve))));
      const profile=A.chaseProfile();
      A.seedChase(profile.slug,{t:Date.now(),rarity:false,
        fetchBaseKey:A.chaseFetchBaseKey(profile),
        geoNotableKm:window.BirdLogic.geoNotableDistKm(profile),speciesCodes:['verfly'],rows:{},
        cv:{merged:window.BirdLogic.mergeSnapshot([{kind:'notable',src:'synthetic',rows}])}});
      A.seedEbirdCache(A.speciesLookupPath('US-WA','verfly',A.SP_LOOKUP_BACK),rows);
      await A.lookupSpecies('verfly','Vermilion Flycatcher');
      await settleSupportingEvidence();
      A.setSpeciesLookupWithinChase(false);A.setSpeciesLookupGrouped(grouped);
      const host=document.getElementById('spLookupRecent');
      for(let i=0;i<12;i++) {
        const more=host.querySelector('.spLookupMore,.stakeoutChecklistMore');
        if(!more)break;
        more.click();
      }
      const nodes=rows.map(row=>host.querySelector('.cklcard-sm[data-ev-sub="'+row.subId+'"]'));
      check(nodes.every(row=>row&&!row.hidden),'complete grouped/flat fixture must be visible');
      const labels=nodes.map(row=>row.querySelector('.ckwho'));
      check(labels.every((label,i)=>label&&label.textContent===(i===0
        ?'Synthetic known observer':'Observer not loaded')),'first paint must label unresolved observers');
      await frame();
      const pending=scan('F1591 '+(grouped?'grouped':'flat')+' unresolved observers');
      pending.checklistObservers={grouped,state:'unresolved',cards:nodes.length};
      results.push(pending);
      document.documentElement.style.overflowAnchor='none';
      document.body.style.overflowAnchor='none';
      const anchor=nodes[5];
      anchor.scrollIntoView({block:'center'});
      window.scrollBy(0,anchor.getBoundingClientRect().top
        -document.getElementById('navbar').getBoundingClientRect().bottom+.25);
      await frame();
      const top=anchor.getBoundingClientRect().top, started=performance.now();
      const beforeReading={scrollY:window.scrollY,anchorTop:top,
        navbarBottom:document.getElementById('navbar').getBoundingClientRect().bottom};
      function readingDiagnostics() {
        const batch=host._checklistReading;
        return {scrollY:window.scrollY,anchorTop:anchor.getBoundingClientRect().top,
          navbarBottom:document.getElementById('navbar').getBoundingClientRect().bottom,
          sectionHidden:host.closest('section')?.hidden,
          activeSections:[...document.querySelectorAll('section:not([hidden])')].map(section=>section.id),
          batch:batch&&{scrollY:batch.scrollY,viewport:batch.viewport,
            anchor:batch.reading.anchor,top:batch.reading.top},
          rows:nodes.map(row=>({id:row.dataset.evSub,
            top:row.getBoundingClientRect().top,bottom:row.getBoundingClientRect().bottom,
            connected:row.isConnected,hidden:row.hidden,
            owner:row.dataset.evOwner,settled:row.dataset.evSettled,
            pending:row.dataset.evPending,observer:row.querySelector('.ckwho')?.textContent,
            species:row.querySelector('.cksp')?.textContent}))};
      }
      const beforeDiagnostics=readingDiagnostics();
      const details=rows.map((row,i)=>({
        subId:row.subId,locId:row.locId,obsDt:row.obsDt,numSpecies:11,durationHrs:0.5,
        userDisplayName:i===0?row.userDisplayName:i===2?'Anonymous eBirder'
          :i===3?'':'Synthetic observer with a long wrapping display name '+i,
        comments:'Synthetic checklist note',
        obs:[{speciesCode:'verfly',mediaCounts:{P:1}}]
      }));
      details.forEach((detail,i)=>{if(i!==5)held.get(detail.subId)(detail);});
      await frame();await frame();
      for(let n=1;n<=12;n++)A.progressStage('Synthetic independent source '.repeat(n),n);
      A.progressEnd();
      held.get(details[5].subId)(details[5]);
      await A.hydrateChecklistEvidence(host,true);
      await A.hydrateChecklistEvidence(host,true);
      await until(()=>nodes.every(row=>row.querySelector('.cksp')),
        'owned held details must settle all visible checklist rows',readingDiagnostics);
      await frame();
      check(nodes.every((row,i)=>host.querySelector('.cklcard-sm[data-ev-sub="'+rows[i].subId+'"]')===row),
        'metadata settlement replaced an existing checklist');
      check(nodes.every((row,i)=>row.querySelector('.ckwho')===labels[i]),
        'metadata settlement replaced an observer slot');
      check(labels[0].textContent===rows[0].userDisplayName
        && labels[2].textContent==='Anonymous eBirder'
        && labels[3].textContent==='Observer unavailable',
      'known anonymous and unavailable identities must remain distinct');
      check(nodes.every(row=>row.querySelectorAll('.ckwho').length===1
        && row.querySelector('.ckduration').textContent==='30m'
        && row.querySelector('.ckdate a')&&row.querySelector('.ckcount')),
      'settlement lost or duplicated checklist facts/actions');
      const delta=anchor.getBoundingClientRect().top-top;
      check(Math.abs(delta)<=1,'observer settlement moved the reading anchor: '+delta+' '+JSON.stringify({
        grouped,before:beforeReading,beforeDiagnostics,after:readingDiagnostics()}));
      const settled=scan('F1591 '+(grouped?'grouped':'flat')+' settled observers');
      settled.checklistObservers={grouped,state:'settled',cards:nodes.length,anchorDelta:delta,beforeReading,
        elapsedMs:performance.now()-started};
      results.push(settled);
      window.scrollBy(0,40);
      const scrolledTop=anchor.getBoundingClientRect().top;
      A.progressStage('Synthetic independent source after reader scroll',1);
      A.progressEnd();
      check(Math.abs(anchor.getBoundingClientRect().top-scrolledTop)<=1,
        'independent progress must respect a reader scroll instead of restoring the old batch');
      const warmStarted=performance.now();
      await stage((grouped?'grouped':'flat')+' warm entry');
      const warmPaint=new Map(), observer=new MutationObserver(()=>{
        for(const row of host.querySelectorAll('.cklcard-sm[data-ev-sub]')) {
          if(!warmPaint.has(row.dataset.evSub))warmPaint.set(row.dataset.evSub,
            row.querySelector('.ckwho')?.textContent);
        }
      });
      observer.observe(host,{childList:true,subtree:true});
      await A.lookupSpecies('verfly','Vermilion Flycatcher');
      await settleSupportingEvidence();
      await stage((grouped?'grouped':'flat')+' warm expansion');
      A.setSpeciesLookupWithinChase(false);A.setSpeciesLookupGrouped(grouped);
      for(let i=0;i<12;i++) {
        const more=host.querySelector('.spLookupMore,.stakeoutChecklistMore');
        if(!more)break;
        more.click();
      }
      await Promise.resolve();
      observer.disconnect();
      await stage((grouped?'grouped':'flat')+' warm assertion');
      check(rows.every((row,i)=>i===3 || warmPaint.get(row.subId)===details[i].userDisplayName),
        'warm first insertion must reuse every exact cached observer '+JSON.stringify(
          rows.map((row,i)=>({i,actual:warmPaint.get(row.subId),expected:details[i].userDisplayName}))));
      const warm=scan('F1591 '+(grouped?'grouped':'flat')+' warm observers');
      warm.checklistObservers={grouped,state:'warm',elapsedMs:performance.now()-warmStarted};
      results.push(warm);
      await stage((grouped?'grouped':'flat')+' warm scanned');
    }
    await stage('complete');
    return results;
  } finally {
    window.fetch=originalFetch;
    document.documentElement.style.overflowAnchor='';
    document.body.style.overflowAnchor='';
    A.cancelStalledWork();
  }
};
