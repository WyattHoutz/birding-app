'use strict';

module.exports = async function patchesForwardLayout(scan) {
  const A=window.__app, out=[];
  function check(ok,message) {if(!ok) throw new Error('F1630/F1631 '+message);}
  A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
  A.showSection('hotPanel',{load:false});
  const rows=[6.5,12,133.3].map((ratio,i)=>({
    locId:'LF1631GEOMETRY'+i,name:'Representative wetland and wildlife observation boardwalk '+i,
    lat:47.75,lng:-122.16,dist:4.2+i,observers:12,baseline:12/ratio,ratio,
    referenceCounts:[1,1,1,1]
  }));
  A.renderHot({hot:[],cold:[],busy:rows,busyState:{pending:true,phase:'references',
    checked:2,candidates:10,at:Date.now(),current:rows.map(row=>({name:row.name,observers:12}))}});
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const cards=[...document.querySelectorAll('#hotResults .busypatch')];
  check(cards.length===3,'all representative activity rows must render');
  for(const card of cards) {
    const icon=card.querySelector('.busypatchscore > .thumb').getBoundingClientRect();
    const distance=card.querySelector('.busypatchscore > .hsdist').getBoundingClientRect();
    const details=card.querySelector('.ntext').getBoundingClientRect();
    check(distance.top>=icon.bottom-.5,'distance must be below its activity icon');
    check(Math.abs((distance.left+distance.right)-(icon.left+icon.right))<=2,
      'icon and distance must share the left column');
    check(details.left>=Math.max(icon.right,distance.right),'details must stay in the right column');
  }
  check(!/Representative wetland/.test(document.getElementById('hotStatus').textContent),
    'diagnostic enumeration must not appear above the map');
  const measured=scan('F1630 F1631 compact Busy two-column rows');
  check(measured.busyScores.every(score=>score.fits && score.font>=score.referenceFont),
    'full activity multipliers must fit without becoming smaller than their evidence: '
      +JSON.stringify(measured.busyScores));
  check(measured.hotspotReadability.every(row=>!row.titleClipped && !row.wordBroken),
    'patch names must remain readable without midword breaks: '+JSON.stringify(measured.hotspotReadability));
  const metricMargins=measured.hotspotReadability.map(row=>row.width-row.required);
  check(metricMargins.every(margin=>margin>=5),
    'patch names must tolerate wider platform font metrics: '+JSON.stringify(metricMargins));
  check(measured.over<=.5 && measured.docScrollW<=innerWidth+.5
    && !['items','small','clipped','midword','crushed'].some(key=>(measured[key]||[]).length),
    'Busy rows must fit: '+JSON.stringify(measured));
  out.push({...measured,forwardPatchGeometry:{busyRows:cards.length,fontMetricMargins:metricMargins}});
  A.showSection('sec-patchBtn',{load:false});
  const data={v:4,populationKind:'region-top100',region:'US-WA',scope:'Washington',
    generated:new Date().toISOString(),counties:['US-WA-033'],dateStart:'',dateEnd:'',
    grand:20,board:4,matched:4,unmatched:[],places:{
      LFAR:['Representative distant wetland and wildlife observation boardwalk',10,48.8,-122.16],
      LNEAR:['Representative nearby public marsh and observation trail',10,47.76,-122.16]
    },birders:[
      {id:'geometry-one',n:'Representative Observer One',r:1,t:2,p:[['LFAR',2,2,2]]},
      {id:'geometry-two',n:'Li',r:1,t:2,p:[['LFAR',2,2,2]]},
      {id:'geometry-three',n:'RepresentativeUnbrokenObserverName Three',r:3,t:2,p:[['LNEAR',2,2,2]]},
      {id:'geometry-four',n:'Representative Observer Four',r:4,t:2,p:[['LNEAR',2,2,2]]}
    ]};
  data.destinations={places:data.places,birders:Array.from({length:33},(_,i)=>({
    id:'shared-geometry-'+i,n:'Representative Shared Observer '+i,r:i+1,t:2,
    p:i<18 ? [['LFAR',1,2,1],['LNEAR',1,2,1]] : [['LFAR',1,2,1]]
  }))};
  data.birders=data.birders.concat(data.destinations.birders.map(b=>({...b,p:[]})));
  localStorage.removeItem('ebird_pro_patch_range_v1');
  localStorage.removeItem('ebird_patch_sort_v2');
  const originalMap=window.L.map;
  let liveMap;
  window.L.map=function(...args){liveMap=originalMap.apply(this,args);return liveMap;};
  A.renderRegionChoicePatches(data);
  window.L.map=originalMap;
  const mapHost=document.getElementById('proSharedMap'), mapCanvas=mapHost.querySelector('.mapcanvas');
  function markersFit() {
    const size=liveMap.getSize();
    return Math.abs(size.x-mapCanvas.clientWidth)<=1 && Math.abs(size.y-mapCanvas.clientHeight)<=1
      && ['LFAR','LNEAR'].every(id=>{
      const place=data.places[id],point=liveMap.latLngToContainerPoint([place[2],place[3]]);
      return point.x>=20 && point.x<=size.x-20 && point.y>=20 && point.y<=size.y-20;
    });
  }
  await new Promise(resolve=>setTimeout(resolve,120));
  mapHost.style.width='65%';
  await new Promise(resolve=>setTimeout(resolve,150));
  check(markersFit(),'F1688 resize observer must fit current destinations to changed map geometry');
  mapCanvas.dispatchEvent(new Event('pointerdown'));
  mapCanvas.dispatchEvent(new Event('pointerup'));
  mapCanvas.click();
  liveMap.setView([20,10],2);
  mapHost.style.width='100%';
  await new Promise(resolve=>setTimeout(resolve,150));
  check(markersFit(),'F1688 completed tap cannot make a later programmatic resize retain an unrelated view');
  mapHost.style.display='none';
  await new Promise(resolve=>setTimeout(resolve,50));
  mapHost.style.display='';
  await new Promise(resolve=>setTimeout(resolve,150));
  check(markersFit(),'F1688 hidden-to-visible map refits after real Chrome sizing');
  const rowsNow=()=>[...document.querySelectorAll('[data-pro-shared]')];
  check(rowsNow().map(row=>row.dataset.proShared).join(',')==='LFAR,LNEAR',
    'shared initial rank must use the destination blend, not distance');
  check([...document.querySelectorAll('.proshared:not(.propersonal) th')].map(cell=>cell.textContent).join(',')
    ==='Patch,Birders,Distance','approved shared columns must render');
  check(!document.querySelector('[data-pro-shared] .pro-member'),
    '33-member destination must stay compact instead of eagerly enumerating birders');
  const patchLink=document.querySelector('[data-pro-shared] .hslink'), style=getComputedStyle(patchLink);
  const accent=document.createElement('span');accent.style.color='var(--accent)';document.body.appendChild(accent);
  check(style.color===getComputedStyle(accent).color && +style.fontWeight>=700
    && style.textDecorationLine==='none','owned patch uses theme accent, bold, no underline');
  accent.remove();
  document.querySelector('[data-pro-sort="distance"]').click();
  check(rowsNow().map(row=>row.dataset.proShared).join(',')==='LNEAR,LFAR',
    'Distance must reorder both shared rows');
  check(rowsNow().map(row=>row.dataset.proRank).join(',')==='2,1',
    'Distance must preserve shared rank identities');
  document.querySelector('[data-pro-range="near"]').click();
  check(rowsNow().length===1 && document.querySelectorAll('[data-pro-birder]').length===2,
    'configured radius must filter both sections');
  check(rowsNow()[0].dataset.proRank==='2','radius must preserve the destination score rank');
  document.querySelector('[data-pro-range="all"]').click();
  const tableViewport=document.querySelector('.prosharedwrap');
  check(tableViewport.tabIndex===0 && tableViewport.getAttribute('aria-label'),
    'wide shared table must be a named keyboard-focusable scrolling region');
  tableViewport.scrollLeft=tableViewport.scrollWidth;
  const lastCell=rowsNow()[0].cells[2].getBoundingClientRect();
  const visibleTable=tableViewport.getBoundingClientRect();
  check(lastCell.left>=visibleTable.left-.5 && lastCell.right<=visibleTable.right+.5,
    'the complete Distance column must be reachable, not clipped');
  tableViewport.scrollLeft=0;
  const firstCell=rowsNow()[0].cells[0].getBoundingClientRect();
  check(firstCell.left>=visibleTable.left-.5 && firstCell.right<=visibleTable.right+.5,
    'the complete Patch column must remain reachable after returning to the start');
  const countButton=rowsNow()[0].querySelector('.pro-birders'), countStyle=getComputedStyle(countButton);
  check(countStyle.borderTopStyle==='solid' && parseFloat(countStyle.borderTopWidth)>=1
    && countStyle.textDecorationLine==='none' && countButton.getBoundingClientRect().height>=44,
    'exact birder count keeps its outlined non-underlined touch target');
  check(document.querySelectorAll('#proSharedMap [data-pin-place]').length===rowsNow().length,
    'the map has the same number of numbered public destinations as the visible table');
  window.scrollTo(0,0);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  for (const button of document.querySelectorAll('.propersonal-list .pro-notes')) {
    const box=button.getBoundingClientRect();
    check(box.width>=44 && box.height>=44,
      'F1696 exact-birder Notes keep real 44px touch targets');
  }
  const pro=scan('F1633 F1634 F1635 shared and individual Pro Patches');
  check(pro.over<=.5 && pro.docScrollW<=innerWidth+.5
    && !['items','small','clipped','midword','crushed'].some(key=>(pro[key]||[]).length),
    'Pro controls and tables must fit: '+JSON.stringify(pro));
  const controls=[...document.querySelectorAll('#patchControls button')];
  check(controls.length===4 && controls.every(button=>{
    const box=button.getBoundingClientRect();
    return box.width>0 && box.left>=0 && box.right<=innerWidth+.5;
  }),'all shared controls must remain visible within the viewport');
  const personal=()=>[...document.querySelectorAll('.propersonal-list > li')];
  check(personal().length===4 && !document.querySelector('.propersonal'),
    'F1681 Birder Patches uses an accessible compact list instead of the wrapping table');
  for (const row of personal()) {
    const rank=row.querySelector('.pro-rank').getBoundingClientRect();
    const name=row.querySelector('.pro-birder-name').getBoundingClientRect();
    const text=row.querySelector('.pro-patch').getBoundingClientRect();
    const notes=row.querySelector('.pro-notes').getBoundingClientRect();
    const distance=row.querySelector('.pro-distance').getBoundingClientRect();
    const nameStyle=getComputedStyle(row.querySelector('.pro-birder-name'));
    check(rank.right<=name.left+.5 && name.right<=notes.left+.5
      && text.right<=notes.left+.5 && notes.right<=distance.left+.5
      && Math.abs(rank.top-name.top)<=1 && Math.abs(name.top-distance.top)<=1
      && Math.abs(name.left-text.left)<=1 && text.top>=name.bottom-.5,
      'F1696 four-column content is top aligned without overlap: '+JSON.stringify({rank,name,text,notes,distance}));
    check(+nameStyle.fontWeight>=700 && nameStyle.textDecorationLine==='none'
      && row.querySelector('.pro-birder-name').tagName==='SPAN'
      && !row.querySelector('.pro-birder-name').hasAttribute('data-birder')
      && !row.querySelector('br') && /2cl/.test(row.textContent)
      && row.querySelector('.pro-checklists').getAttribute('aria-label')==='2 checklists',
      'F1696 natural flow, plain names and accessible abbreviated checklist counts');
    const size=parseFloat(nameStyle.fontSize);
    const canvas=document.createElement('canvas'), context=canvas.getContext('2d');
    context.font=nameStyle.font;
    check(row.querySelector('.pro-birder-name').textContent.split(/\s+/).every(word=>
      context.measureText(word).width<=name.width+.5),'F1696 names wrap between whole words at readable size');
    check(Math.abs(size-18*parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--s'))) < .1
      && ['.pro-rank','.pro-checklists','.pro-distance'].every(selector=>{
        const style=getComputedStyle(row.querySelector(selector));
        return Math.abs(parseFloat(style.fontSize)-size)<.1
          && (selector==='.pro-rank'?+style.fontWeight>=700:style.fontWeight==='400');
      }),'F1706 rank/name emphasis preserves readable size and secondary regular counts/distance');
    const link=row.querySelector('.hslink');
    check(link.getBoundingClientRect().height>=24 && parseFloat(getComputedStyle(link).fontSize)<size,
      'F1696 compact hotspot retains at least a 24px target and subordinate type');
  }
  const personalViewport=document.querySelector('.pro-personalwrap');
  check(personalViewport.tabIndex===0 && personalViewport.getAttribute('aria-label'),
    'F1696 extreme-width overflow has a named keyboard-focusable scrolling region');
  personalViewport.scrollLeft=personalViewport.scrollWidth;
  const reachable=personal()[0].querySelector('.pro-distance').getBoundingClientRect();
  check(reachable.right<=personalViewport.getBoundingClientRect().right+.5
    && reachable.left>=personalViewport.getBoundingClientRect().left-.5,
    'F1696 rightmost distance is reachable rather than clipped');
  personalViewport.scrollLeft=0;
  const firstNotes=personal()[0].querySelector('.pro-notes'), firstBirder=personal()[0].dataset.proBirder;
  firstNotes.click();
  check(!document.getElementById('patchDetail').hidden
    && document.getElementById('patchDetailBody').textContent.includes(
      data.birders.find(row=>row.id===firstBirder).n),'F1696 Notes opens the exact birder');
  A.patchCloseBirder();
  document.querySelector('[data-pro-members="LFAR"]').click();
  check(document.querySelectorAll('#appSheet .pro-member').length===33,'all 33 ranked birders remain available');
  const member=document.querySelector('#appSheet .pro-member'), name=member.textContent;
  member.click();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const detail=document.getElementById('patchDetail');
  check(!detail.hidden && detail.getBoundingClientRect().width>0
    && document.getElementById('patchDetailBody').textContent.includes(name),
    'shared member must open its exact owned birder detail');
  A.patchCloseBirder();
  out.push({...pro,forwardPatchGeometry:{proRows:4,sharedRows:2,memberNavigation:true}});
  const expanded={...data,destinations:data.destinations,
    birders:Array.from({length:205},(_,i)=>({id:'continuity-'+i,n:'Long synthetic observer '+i,
      r:i+1,t:2,p:[['LNEAR',2,2,2]]}))};
  localStorage.removeItem('ebird_patch_sort_v2');
  A.renderRegionChoicePatches(expanded);
  document.getElementById('proMorePersonal').click();
  const reading=document.querySelector('[data-pro-birder="continuity-150"]');
  reading.scrollIntoView();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const before=reading.getBoundingClientRect().top, scroll=window.scrollY;
  A.renderRegionChoicePatches({...expanded,generated:new Date().toISOString()});
  check(reading.isConnected && Math.abs(reading.getBoundingClientRect().top-before)<=1
    && Math.abs(window.scrollY-scroll)<=1,'progressive same-scope paint preserves expanded visible row and scroll');
  const pending=A.loadChoicePatches();
  check(reading.isConnected && Math.abs(reading.getBoundingClientRect().top-before)<=1,
    'actual refresh never collapses the scrolled Personal table');
  A.cancelStalledWork();
  out.push({...scan('F1664 continuous expanded Pro reader'),
    forwardPatchGeometry:{continuousRow:true,scrollBefore:scroll,anchorBefore:before,
      anchorAfter:reading.getBoundingClientRect().top}});
  // The offline harness owns cancellation; do not await intentionally blocked network.
  pending.catch(error=>{throw error;});
  A.cancelStalledWork();
  A.showSection('sec-surgeBtn',{load:false});
  const stamp=new Date(),pad=value=>String(value).padStart(2,'0');
  const when=stamp.getFullYear()+'-'+pad(stamp.getMonth()+1)+'-'+pad(stamp.getDate())
    +' '+pad(stamp.getHours())+':'+pad(stamp.getMinutes());
  A.renderSurge([],[],[],[],[],{foy:'ok',foyRows:[{code:'amerob',name:'American Robin',date:A.todayStr()}],
    suppressNotifications:true});
  document.getElementById('surgeResults').innerHTML='<ul id="surgeFeed" class="obs card-sm surgefeed">'
    +A.surgeAlertCard({kind:'foy',name:'American Robin',code:'amerob',
      icon:window.BirdIcons.photoSlot('American Robin','amerob'),
      when:when,time:Date.now(),why:'Representative bundled-image control'},0)+'</ul>';
  const full=document.querySelector('#surgeFeed .thumb'),start=performance.now();
  full.dataset.q='1';
  full.innerHTML='<img class="birdpic" alt="American Robin" src="data:image/png;base64,invalid">';
  A.updateRecentBirdGen();
  const recent=document.querySelector('#recentBirdGenRows .thumb');
  window.BirdIcons.hydratePhotos(document.getElementById('surgeFeed'));
  window.BirdIcons.hydratePhotos(document.getElementById('recentBirdGenRows'));
  async function decoded(slot) {
    for(let i=0;i<100;i++){
      const image=slot.querySelector('img');
      if(image && image.complete && image.naturalWidth>0 && !image.classList.contains('isfallback'))return;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    throw new Error('F1682 cloned pending image must resolve to a useful bundled image');
  }
  check(recent,'F1682 actual Recent row exists independently of Full');
  await Promise.all([decoded(full),decoded(recent)]);
  const imageMs=performance.now()-start,loaded=recent.querySelector('img');
  A.updateRecentBirdGen();
  check(document.querySelector('#recentBirdGenRows .thumb')===recent
    && recent.querySelector('img')===loaded,'F1682 presentation update retains decoded image node');
  A.showMenu();
  check(!document.getElementById('menuPanel').hidden,'F1682 decoded images do not block menu navigation');
  A.showSection('sec-surgeBtn',{load:false});window.scrollTo(0,0);
  out.push({...scan('F1682 Full and Recent bundled-image lifecycle'),
    birdImageLifecycle:{fullDecoded:true,recentDecoded:true,retainedNode:true,settleMs:imageMs}});
  A.showSection('sec-spLookupBtn',{load:false});
  const personalOwner=A.personalListOwner(),personalKey=A.personalListKey(personalOwner);
  const retainedPersonal=localStorage.getItem(personalKey);
  localStorage.setItem(personalKey,JSON.stringify({owner:personalOwner,coverage:'complete',
    declaredCount:1,unresolved:0,paginated:false,codes:['amerob'],
    rows:[{code:'amerob',name:'American Robin'}],source:A.personalListUrl(personalOwner),
    readAt:new Date().toISOString(),readDate:A.todayStr()}));
  A.getReportSeen();
  A.seedEbirdCache(A.speciesLookupPath('US-WA','amerob',A.SP_LOOKUP_BACK),[]);
  await A.lookupSpecies('amerob','American Robin');
  window.scrollTo(0,0);
  const personalAction=document.querySelector('.stakeoutSpeciesActions [data-personal-ebird]');
  check(personalAction && personalAction.previousElementSibling.classList.contains('spLookupWatchlist'),
    'F1695 actual personal action follows Watch: '+JSON.stringify({
      evidence:A.personalListEvidence().state,action:!!personalAction,
      preceding:personalAction && personalAction.previousElementSibling.className,
      status:document.getElementById('spLookupStatus').textContent,
      actions:document.querySelector('.stakeoutSpeciesActions')?.innerHTML,
      watch:!!document.querySelector('.stakeoutSpeciesActions .spLookupWatchlist')}));
  const actionBox=personalAction.getBoundingClientRect(),labelBox=personalAction.querySelector('span').getBoundingClientRect();
  check(actionBox.left>=0 && actionBox.right<=innerWidth+.5 && labelBox.left>=actionBox.left
    && labelBox.right<=actionBox.right+.5,
    'F1695 personal action wraps inside its actual touch target');
  check(actionBox.height>=44,'F1695 personal action target at least 44px at normal text');
  out.push({...scan('F1695 personal observation action after Watch'),personalAction:{wrapped:true,afterWatch:true}});
  if(retainedPersonal===null)localStorage.removeItem(personalKey);
  else localStorage.setItem(personalKey,retainedPersonal);
  return out;
};
