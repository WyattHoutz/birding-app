'use strict';

module.exports = async function homeHereLayout(scan, mutation) {
  const A=window.__app, fetch=window.fetch, capacitor=window.Capacitor;
  const saved=new Map(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]));
  const report=A.activeScope().parentSlug,county=A.getCountyView();
  const $=id=>document.getElementById(id);
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const check=(ok,message)=>{if(!ok)throw new Error('F1595 '+message);};
  async function until(predicate,message) {
    const deadline=performance.now()+5000;
    while(!predicate()) {check(performance.now()<deadline,message);await frame();}
  }
  let releaseBoundary,releaseGPS,released=false,requests=0;
  window.fetch=function(url) {
    if(/geo\.statcan\.gc\.ca/.test(String(url))) {
      requests++;
      if(released)return Promise.resolve(new Response('{}',{status:503}));
      return new Promise(resolve=>{releaseBoundary=resolve;});
    }
    return fetch.apply(this,arguments);
  };
  window.Capacitor={...capacitor,Plugins:{...capacitor?.Plugins,Geolocation:{
    requestPermissions:async()=>({location:'granted'}),
    getCurrentPosition:()=>new Promise(resolve=>{releaseGPS=resolve;})
  }}};
  try {
    A.cancelStalledWork();A.setCountyView('');
    localStorage.setItem('ebird_custom_regions',JSON.stringify([
      ...JSON.parse(localStorage.getItem('ebird_custom_regions')||'[]'),
      {slug:'u-home-here-pending',label:'Saskatchewan',stateCode:'CA-SK',lat:52.12,lng:-106.67}
    ]));
    A.setActiveReport('u-home-here-pending');
    A.openSavedLocationEditor('home');
    const before=JSON.stringify([A.getHome(),A.tempHome(),A.activeScope().cacheIdentity]);
    $('homeCurrentLocation').click();
    await until(()=>releaseBoundary && releaseGPS,'independently held GPS and boundary');
    check($('homeCandidateReview').hidden && /Asking for your location/.test($('geocodeStatus').textContent),
      'pending GPS must not fabricate a candidate');
    const gpsAt=performance.now();
    releaseGPS({coords:{latitude:52.12,longitude:-106.67}});
    await until(()=>$('homeCandidateSummary').textContent.includes('52.12000'),'known GPS summary');
    const review=$('homeCandidateReview'),save=$('homeOutsideSave');
    if(mutation==='hidden-review')review.hidden=true;
    if(mutation==='missing-consent')$('homeCandidateConsent').textContent='';
    check(!review.hidden && !save.hidden && $('homeDeviceSave').hidden,
      'known GPS review and Save anyway must precede the boundary');
    check(/Boundary check pending.*could not be verified/.test($('homeCandidateConsent').textContent),
      'pending geography requires explicit unknown-distance consent');
    check(!review.closest('[hidden]') && $('homeCandidateMap').childElementCount>0
      && review.querySelector('a[href]'),'candidate map/fallback and Maps handoff must be visible');
    const box=review.getBoundingClientRect(),button=save.getBoundingClientRect();
    check(box.width>0 && box.left>=-.5 && box.right<=innerWidth+.5 && button.width>=44
      && button.height>=44 && button.left>=box.left && button.right<=box.right,
      'review and touch-sized explicit Save fit the phone without clipping');
    const measurements={gpsReleaseToObservedReviewMs:performance.now()-gpsAt,
      boundaryStillHeld:true,candidateWidth:box.width,saveWidth:button.width,requestsWhilePending:requests};
    check(JSON.stringify([A.getHome(),A.tempHome(),A.activeScope().cacheIdentity])===before,
      'a GPS result is never an implicit Save');
    check(requests===1,'existing boundary consumers share one pending request');
    save.click();
    check(A.getHome().lat===52.12 && A.getHome().lng===-106.67,
      'explicit save-anyway consent can save Home before geography settles');
    const status=$('geocodeStatus').textContent;
    released=true;releaseBoundary(new Response('{}',{status:503}));
    await frame();await frame();
    check($('homeCandidateReview').hidden && $('geocodeStatus').textContent===status,
      'late geography cannot revive a saved candidate or replace its status');
    return [Object.assign(scan('F1595 Home Here pending geography'),{homeHereGeometry:measurements})];
  } catch(error) {
    return [{label:'F1595 Home Here pending geography',fixtureError:error.message}];
  } finally {
    released=true;if(releaseBoundary)releaseBoundary(new Response('{}',{status:503}));
    window.fetch=fetch;window.Capacitor=capacitor;
    for(const key of Object.keys(localStorage))if(!saved.has(key))localStorage.removeItem(key);
    for(const [key,value] of saved)localStorage.setItem(key,value);
    A.setActiveReport(report);A.setCountyView(county);A.showMenu();
  }
};
