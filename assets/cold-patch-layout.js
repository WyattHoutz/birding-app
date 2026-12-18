'use strict';

module.exports = async function coldPatchLayout(scan, preparePersonalFixture, progress) {
  const A = window.__app, originalFetch = window.fetch;
  const saved = new Map(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]));
  const results = [];
  let release, requestStarted = false;
  const responseGate = new Promise(resolve => { release = resolve; });
  const mark = progress || function () {};
  function check(ok, message) { if (!ok) throw new Error('F1532 '+message); }
  try {
    A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
    A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
    mark('F1532 preparing exact personal fixture');
    await preparePersonalFixture(A,window,{yearList:[]},[
      {code:'amerob',name:'American Robin'},{code:'mallar3',name:'Mallard'},
    ]);
    localStorage.setItem('ebird_custom_regions',JSON.stringify([{
      slug:'u-cold-patch-review',label:'British Columbia',lat:48.45,lng:-123.4,
      stateCode:'CA-BC',tzStdOffset:-8,tzObservesDst:true,
    }]));
    A.setActiveReport('u-cold-patch-review');
    mark('F1532 preparing provincial card');
    const owner = A.personalListOwner();
    localStorage.setItem(A.bcReal(A.personalListKey(owner)),JSON.stringify({
      owner,source:A.personalListUrl(owner),readAt:new Date().toISOString(),readDate:A.todayStr(),
      codes:[],rows:[],declaredCount:0,coverage:'empty',unresolved:0,paginated:false,
    }));
    A.getReportSeen();
    check(A.personalListEvidence().complete,'exact provincial empty membership must qualify');
    const site = {locId:'L1532PHONE',locName:'Representative provincial marsh and wildlife area',
      lat:48.45,lng:-123.4,co:'CA-BC-CP',state:'CA-BC',country:'CA',n:200};
    localStorage.setItem('ebird_hotspots_v2:CA-BC',JSON.stringify({at:Date.now(),rows:[site]}));
    window.fetch = function(request,options) {
      if (/data\/obs\/L1532PHONE\/recent/.test(String(request))) {
        requestStarted = true;
        const rows = [{speciesCode:'mallar3',comName:'Mallard',locId:site.locId,
          obsDt:A.todayStr()+' 08:00',subId:'S1532PHONE',howMany:2}];
        return responseGate.then(()=>({ok:true,status:200,json:async()=>rows,text:async()=>JSON.stringify(rows)}));
      }
      return originalFetch.call(window,request,options);
    };
    const root = document.getElementById('destResults'), scope = A.activeScope();
    A.showSection('sec-destBtn',{load:false});
    A.renderDestinations([{...site,dist:1,score:1,rare:0,species:[{
      code:'amerob',comName:'American Robin',subId:'S1532SCORED',dateStr:A.todayStr()+' 07:00',
    }]}],document.getElementById('destMap'),root,true,false,scope);
    mark('F1532 hydrating provincial card');
    const pending = A.hydrateLocSpecies(root,null,scope);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    check(root.querySelector('.patch-loading')
      && /Checking recent sightings/.test(root.querySelector('.patch-loading').textContent)
      && /American Robin/.test(root.querySelector('.hslists').textContent),
    'held card hydration must visibly stay pending without replacing useful birds: '+JSON.stringify({
      requestStarted,caption:root.querySelector('.patch-loading')?.textContent || '',
      retained:root.querySelector('.hslists')?.textContent || ''
    }));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const pendingLayout = scan('F1541 pending provincial card hydration');
    check(pendingLayout.over<=.5 && pendingLayout.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(pendingLayout[key]||[]).length),
    'actual pending card feedback must fit the phone: '+JSON.stringify(pendingLayout));
    release(); release=null;
    await pending;
    check(requestStarted,'completed hydration must use the controlled observation provider');
    check(!root.querySelector('.patch-loading'),'finished card must retire its loading caption');
    root.insertAdjacentHTML('afterbegin','<p class="hint">REPRESENTATIVE STUB DATA</p>');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    check(/American Robin/.test(root.querySelector('.hslists').textContent)
      && /Mallard/.test(root.querySelector('.hslists').textContent),
    'scored and directory-verified inline birds must both remain visible');
    check(root.querySelector('[data-unseen-n="2"]'),'visible birds and target total must agree');
    const measured = scan('F1532 provincial hotspot inline birds');
    mark('F1532 provincial geometry complete');
    check(measured.over<=.5 && measured.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(measured[key]||[]).length),
    'actual provincial card must fit the phone: '+JSON.stringify(measured));
    results.push({...measured,coldPatchGeometry:{region:scope.effectiveRegion,targets:2,pendingFeedback:true}});
    A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
    A.resetTransientAnchor();
    A.showSection('coldPanel',{load:false});
    A.renderCold({_coldOnly:true,hot:[],cold:[{locId:'L1629GEOMETRY',coldLevel:3,silent:45,score:200*200*Math.sqrt(31),
      name:'Representative wetland and wildlife observation boardwalk',
      lat:47.75,lng:-122.16,dist:12.3,allTime:200,birds:[]}],total:1});
    const coldSection=document.getElementById('coldPanel');
    const selectors=[...coldSection.querySelectorAll('[data-anchor]')];
    check(selectors.map(button=>button.dataset.anchor).join(',')==='here,home,find',
      'F1629 Cold must render its actual shared selector');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const controls=selectors.map(button=>({mode:button.dataset.anchor,rect:button.getBoundingClientRect()}));
    check(controls.every(({rect})=>rect.width>0 && rect.left>=0 && rect.right<=innerWidth+.5),
      'F1629 all origin buttons must fit the viewport');
    const coldMeasured=scan('F1629 Cold origin controls and long patch name');
    const pill=document.getElementById('coldSort'),map=document.getElementById('coldMap');
    const rating=coldSection.querySelector('.cold-rating'),miles=coldSection.querySelector('.cold-miles');
    const percent=rating.querySelector('.cold-percent');
    check(percent && percent.textContent==='100%'
      && percent.getBoundingClientRect().top>=rating.firstElementChild.getBoundingClientRect().bottom-1
      && percent.scrollWidth<=percent.clientWidth+1,'F1746 whole Cold percent below flakes');
    check(pill.getBoundingClientRect().bottom<=map.getBoundingClientRect().top+1
      && Math.abs(pill.getBoundingClientRect().left-coldSection.querySelector('.modeswitch').getBoundingClientRect().left)<2
      && rating.getBoundingClientRect().right<=miles.getBoundingClientRect().left
      && Math.abs(rating.getBoundingClientRect().top-miles.getBoundingClientRect().top)<2
      && (innerWidth<375 || getComputedStyle(miles).fontSize!=='22px'
        || (Math.abs(miles.getBoundingClientRect().top-coldSection.querySelector('.cold-place').getBoundingClientRect().top)<2
          && coldSection.querySelector('.hsnum').offsetWidth<=24)),
    'F1745 compact marker and top-aligned rating and miles beside the hotspot at phone width');
    check(coldMeasured.over<=.5 && coldMeasured.docScrollW<=innerWidth+.5
      && !['items','small','clipped','midword','crushed'].some(key=>(coldMeasured[key]||[]).length),
      'F1629 Cold controls/card must fit: '+JSON.stringify(coldMeasured));
    results.push({...coldMeasured,coldOriginGeometry:{modes:controls.map(row=>row.mode)}});
    const origin={lat:47.75,lng:-122.16};
    const rows=Array.from({length:26},(_,i)=>({locId:'L1751'+i,name:'Marsh '+i,
      coldLevel:2,score:100-i,silent:20,allTime:150,dist:i+1,
      lat:47.8+i*.01,lng:-122.4+i*.018}));
    function paint(cold,home=origin) {
      A.renderCold({_coldOnly:true,_coldOrigin:home,hot:[],cold,total:cold.length});
    }
    function fitted(n) {
      const box=map.querySelector('.mapcanvas').getBoundingClientRect();
      const zoom=map.querySelector('.leaflet-control-zoom').getBoundingClientRect();
      const pins=[...map.querySelectorAll('.pinbubble')].map(p=>p.getBoundingClientRect());
      const credits=map.querySelector('.mapcredits').getBoundingClientRect();
      const inside=pins.filter(p=>p.width>0 && p.left>=Math.max(box.left,zoom.right) && p.right<=box.right
        && p.top>=box.top && p.bottom<=Math.min(box.bottom,credits.top));
      check(pins.length===n+1 && !map.querySelector('[data-fit-cold]'),'F1807 exact pins without manual fit');
      check(inside.length===n+1,`F1751 ${inside.length}/${n+1} complete pins including origin`);
    }
    paint(rows.slice(0,10)); fitted(10);
    window.scrollBy(0,40);
    paint(rows.slice(0,25)); fitted(25);
    paint(rows.slice(1)); fitted(25);
    A.showMenu(); A.showSection('coldPanel',{load:false});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    fitted(25);
    // A west-edge pin just inside the unpadded zoom step competes with the controls.
    const span=(map.querySelector('.mapcanvas').clientWidth-56)*360/(256*2**9);
    paint([{...rows[0],lat:origin.lat,lng:origin.lng-span}]); fitted(1);
    paint(rows.slice(0,5)); fitted(5);
    const canvas=map.querySelector('.mapcanvas');
    canvas.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,clientX:110,clientY:120,button:0,buttons:1,view:window}));
    canvas.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:110,clientY:420,buttons:1,view:window}));
    canvas.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,clientX:110,clientY:420,view:window}));
    map.querySelector('.leaflet-control-zoom-in').click();
    await new Promise(resolve=>setTimeout(resolve,350));
    const far={...rows[25],lat:48.3,lng:-123.2,score:101};
    paint([far,...rows.slice(0,5)]); fitted(6);
    const updated=[{...far,lng:-121.5},...rows.slice(0,25)];
    paint(updated); fitted(25);
    for(const order of ['distance','rank']) {
      map.querySelector('.leaflet-control-zoom-in').click();
      pill.querySelector(`[data-cold-sort="${order}"]`).click(); fitted(25);
    }
    const oldMore=document.getElementById('coldMore');
    oldMore.click(); fitted(26);
    paint([]); check(!map.querySelector('.pinbubble'),'F1807 empty clears pins');
    paint(updated); fitted(25);
    oldMore.click(); fitted(25);
    map.querySelector('.leaflet-control-zoom-in').click();
    paint(rows.slice(1),{lat:47.56,lng:-122.3}); fitted(25);
    const key=[...coldSection.querySelectorAll('.cold-scale span')];
    check(key.length===3 && key.every(k=>k.offsetWidth && k.scrollWidth<=k.clientWidth+1)
      && (innerWidth!==402 || parseFloat(getComputedStyle(key[0]).fontSize)>13
        || key.every(k=>k.offsetTop===key[0].offsetTop)),'F1753 compact readable key');
  } finally {
    if (release) release();
    A.cancelStalledWork(); window.fetch=originalFetch;
    for (const key of Object.keys(localStorage)) if (!saved.has(key)) localStorage.removeItem(key);
    for (const [key,value] of saved) localStorage.setItem(key,value);
    A.setActiveReport('wa'); A.setCountyView('');
  }
  return results;
};
