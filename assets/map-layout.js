'use strict';

async function mapLayout(scan, mutation) {
  const A=window.__app, out=[];
  const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const check=(ok,message,data)=>{if(!ok)throw new Error(message+': '+JSON.stringify(data));};
  const box=node=>{const r=node.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,bottom:r.bottom};};
  const savedFetch=window.fetch, slug=A.getReportSlug(), county=A.getCountyView();
  let homeKeys=[];
  try {
    A.cancelStalledWork();A.setActiveReport('wa');A.setCountyView('');
    homeKeys=['lat','lng'].map(part=>[A.homeKey(part),localStorage.getItem(A.homeKey(part))]);
    A.resetTransientAnchor();
    localStorage.setItem(A.homeKey('lat'),'46.4');localStorage.setItem(A.homeKey('lng'),'-120.4');
    const recentRow={subId:'S1395AUDIT',isoObsDate:A.todayStr()+' 09:00',numSpecies:12,subnational1Code:'US-WA',
      loc:{locId:'L1395AUDIT',name:'Representative public patch',isHotspot:true,latitude:46.5,longitude:-120.5}};
    window.fetch=(url,init)=>/photon\.komoot\.io/.test(String(url))?Promise.resolve({ok:true,status:200,
      json:()=>Promise.resolve({features:[{geometry:{coordinates:[-121.82,47.86]},
        properties:{name:'Sultan',housenumber:'12345',street:'Representative Long Street Northeast',
          city:'Sultan',county:'Snohomish County',state:'Washington',country:'United States',countrycode:'US'}}]})})
      :/api\.ebird\.org/.test(String(url))?Promise.resolve({ok:true,status:200,
      headers:{get:()=>null},json:()=>Promise.resolve(/product\/lists\//.test(String(url))?[recentRow]:[])}):savedFetch(url,init);
    A.showSection('sec-destBtn',{load:false});
    const target=document.getElementById('destMap');
    const destinations=[{locId:'L1393AUDIT',locName:'Representative map patch',lat:46.5,lng:-120.5,
      score:1,dist:10,species:[{code:'verfly',name:'Vermilion Flycatcher'}]}];
    const create=window.L.map;
    let replacedMap;
    try {
      window.L.map=function(...args){
        if(mutation==='zoom-lifecycle')args[1]=Object.assign({},args[1],{zoomAnimation:true});
        replacedMap=create.apply(this,args);return replacedMap;
      };
      A.renderDestinations(destinations,target,document.getElementById('destResults'),true);
    }finally{window.L.map=create;}
    await paint();
    const zoom=replacedMap.getZoom();
    const zoomState={animated:replacedMap._zoomAnimated};
    if(zoomState.animated){
      await new Promise(resolve=>{
        replacedMap.once('zoomanim',()=>setTimeout(()=>{
          zoomState.activeAtRemoval=replacedMap._animatingZoom;
          A.renderDestinations(destinations,target,document.getElementById('destResults'),true);
          resolve();
        },0));
        replacedMap.zoomIn(1,{animate:true});
      });
    }else{
      replacedMap.zoomIn(1,{animate:true});
      A.renderDestinations(destinations,target,document.getElementById('destResults'),true);
    }
    check(replacedMap.getZoom()===zoom+1,'F1393 interactive zoom stopped working',{});
    await new Promise(resolve=>setTimeout(resolve,300));
    await paint();
    const canvas=target.querySelector('.mapcanvas');
    check(canvas&&canvas.querySelector('.leaflet-marker-icon'),'F1393 actual Leaflet map required',{});
    canvas.querySelector('.leaflet-marker-icon[title^="1:"]').click();
    await paint();
    check(canvas.querySelector('.leaflet-popup'),'F1393 actual map popup required',{});
    if(mutation==='containment')target.style.isolation='auto';
    canvas.scrollIntoView({block:'end'});
    document.getElementById('navRegion').focus({preventScroll:true});document.getElementById('navRegion').click();
    await paint();
    const stateList=document.getElementById('regionChooserStateList');
    stateList.open=true;
    const choice=stateList.querySelector('.regionchoice:not([aria-current="true"])');
    check(choice,'F1393 actual alternative region choice required',{});
    choice.scrollIntoView({block:'start'});
    await paint();
    const bounds=canvas.getBoundingClientRect();
    let sampled=0,escaped=0,choices=0;
    for(let y=Math.max(0,bounds.top)+3;y<Math.min(innerHeight,bounds.bottom);y+=9)
      for(let x=Math.max(0,bounds.left)+3;x<Math.min(innerWidth,bounds.right);x+=9){
        const layers=document.elementsFromPoint(x,y), first=layers[0];sampled++;
        if(first&&first.closest('.regionchoice'))choices++;
        if(first&&target.contains(first))escaped++;
      }
    check(sampled>0&&choices>0&&escaped===0,'F1393 map escaped chooser hit-testing',
      {sampled,choices,escaped,map:box(canvas),choice:box(choice)});
    const search=document.getElementById('regionChooserSearch');search.value='US-WA';search.dispatchEvent(new Event('input'));
    const filterButtons=[...document.querySelectorAll('[data-region-location]')];
    if(mutation==='chooser-target')Object.assign(filterButtons[0].style,{minHeight:'12px',height:'12px'});
    filterButtons[0].scrollIntoView({block:'center'});
    await paint();
    const modeReference=document.getElementById('destBtn').closest('section').querySelector('.modebtn');
    const modeMinimum=parseFloat(getComputedStyle(modeReference).minHeight);
    const filters=filterButtons.map(button=>{
      const rect=button.getBoundingClientRect();
      const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
      return {label:button.textContent,...box(button),hit:button.contains(hit),
        hitElement:hit&&{tag:hit.tagName,id:hit.id,className:hit.className}};
    });
    check(filters.length===3&&filters.every(r=>r.height>=modeMinimum-.5&&r.width>43.5&&r.hit),
      'F1392 filter targets must match shared mode sizing and remain reachable',{modeMinimum,filters});
    document.getElementById('regionChooserClose').click();
    check(document.activeElement.id==='navRegion','F1393 chooser focus not restored',{});
    check(canvas.querySelector('.leaflet-marker-icon')&&canvas.querySelector('.leaflet-popup'),
      'F1393 underlying marker or popup state lost',{});
    const credits=target.querySelector('.mapcredits'), attribution=credits&&credits.querySelector('a[href="https://www.openstreetmap.org/copyright"]');
    if(mutation==='credits')credits.style.display='none';
    if(mutation==='credit-size')credits.style.fontSize='8px';
    const creditBox=credits&&box(credits), mapBox=box(canvas);
    const scale=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--s'));
    check(attribution&&creditBox.height>0&&creditBox.top>=mapBox.bottom-.5
      && parseFloat(getComputedStyle(credits).fontSize)>=14*scale-.1,
      'F1394 readable required credit must be outside useful map', {creditBox,mapBox,scale});
    check(document.querySelector('footer a[href="https://leafletjs.com"]'),'F1394 Leaflet footer credit missing',{});
    check(!/Leaflet/.test(credits.textContent),'F1394 optional Leaflet credit belongs only in the footer',{});
    const maps=[];
    for(const id of ['destMap','excMap','tripMap','hotMap','coldMap','cklMap','quickMap','favMap','spLookupMap']) {
      const host=document.getElementById(id);if(!host)throw new Error('Missing map '+id);
      const section=host.closest('section');A.showSection(section.id,{load:false});
      const results=document.getElementById(id.replace(/Map$/,'Results'));
      check(results&&section.contains(results),'F1640 map requires its own result host',{id});
      const picklists=[...section.querySelectorAll('.picklist')].map(node=>[node,node.innerHTML]);
      // The legacy route section is intentionally absent from the active menu.
      if(id==='tripMap')section.hidden=false;
      const createMap=window.L.map;
      let currentMap;
      try {
        window.L.map=function(...args){currentMap=createMap.apply(this,args);return currentMap;};
        const repaint=()=>id==='tripMap'
          ? A.renderRoute({stops:destinations.map(row=>({...row,leg:10})),total:10},A.activeSavedBase(),
            host,document.getElementById('tripResults'),document.getElementById('tripStatus'))
          : A.renderDestinations(destinations,host,results,true);
        repaint();
        await paint();
        const viewport=host.querySelector('.mapcanvas'),r=box(viewport),ratio=id==='spLookupMap'?8/7:8/5;
        check(r.width>0&&Math.abs(r.width/r.height-ratio)<.025,'F1395 shared viewport ratio mismatch',{id,...r});
        const beforeZoom=currentMap.getZoom();
        host.querySelector('.leaflet-control-zoom-in').click();
        await new Promise(resolve=>setTimeout(resolve,130));
        check(currentMap.getZoom()===beforeZoom+1,'F1640 '+id+' plus survives late automatic fit',
          {beforeZoom,actualZoom:currentMap.getZoom()});
        host.querySelector('.leaflet-control-zoom-out').click();
        await new Promise(resolve=>setTimeout(resolve,130));
        check(currentMap.getZoom()===beforeZoom,'F1640 '+id+' minus survives late automatic fit',
          {beforeZoom,actualZoom:currentMap.getZoom()});
        currentMap.panBy([25,15],{animate:false});
        const center=currentMap.getCenter(),zoom=currentMap.getZoom();
        repaint();
        await new Promise(resolve=>setTimeout(resolve,130));
        check(currentMap.getZoom()===zoom
          &&currentMap.project(center).distanceTo(currentMap.project(currentMap.getCenter()))<=1,
          'F1640 '+id+' viewport survives shared-renderer repaint',{zoom,actualZoom:currentMap.getZoom()});
        check(picklists.every(([node,html])=>node.innerHTML===html),
          'F1640 map fixture must not overwrite search picklists',{id});
        maps.push({id,...r,retainedZoom:zoom});
      } finally {window.L.map=createMap;}
    }
    A.showSection(document.getElementById('recentMap').closest('section').id,{load:false});
    A.clearChaseCache();
    window.BirdLogic.planConvoyFeeds(A.getReport()).forEach(feed=>{
      A.seedEbirdCache(window.BirdLogic.requestUrl(feed),[recentRow]);
    });
    await A.recentChecklistFilter('all','all');
    A.loadRecentChecklists();
    const ownRow=()=>document.querySelector('#recentResults [data-recent-sub="S1395AUDIT"]');
    for(let i=0;i<200&&!ownRow();i++)await new Promise(r=>setTimeout(r,25));
    const recent=document.querySelector('#recentMap .mapcanvas');
    check(recent&&ownRow(),'F1395 populated Recent loader did not render',{
      status:document.getElementById('recentStatus').textContent,
      result:document.getElementById('recentResults').textContent.slice(0,250),
      profile:A.bcProfile(),area:A.getReportSlug(),county:A.getCountyView(),
      sourceRows:document.querySelectorAll('#recentResults [data-recent-sub]').length});
    if(mutation==='sizing')recent.style.aspectRatio='auto';
    const recentBox=box(recent);
    check(recentBox.width>0&&Math.abs(recentBox.width/recentBox.height-8/5)<.025,
      'F1395 populated Recent map collapsed or changed ratio',recentBox);
    const originBefore=JSON.stringify(A.anchorPoint());
    document.querySelector('#sec-recentBtn [data-anchor="find"]').click();
    const findInput=document.getElementById('anchorFind');
    findInput.value='Sultan';
    findInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    for(let i=0;i<200&&document.getElementById('anchorFindPreview').hidden;i++)
      await new Promise(resolve=>setTimeout(resolve,25));
    const preview=document.getElementById('anchorFindPreview'),confirm=document.getElementById('anchorFindGo');
    check(!preview.hidden&&/47.86000/.test(preview.textContent)&&confirm.textContent==='Use this location',
      'F1639 real Chrome resolved location preview missing',{text:preview.textContent});
    check(JSON.stringify(A.anchorPoint())===originBefore,'F1639 preview changed the origin before confirmation',{});
    confirm.scrollIntoView({block:'center'});await paint();
    const confirmBox=confirm.getBoundingClientRect(),hit=document.elementFromPoint(
      confirmBox.left+confirmBox.width/2,confirmBox.top+confirmBox.height/2);
    check(confirmBox.height>=44&&confirm.contains(hit),'F1639 confirmation must be reachable and touch sized',
      {height:confirmBox.height,hit:hit&&hit.id});
    out.push(Object.assign(scan('F1639 resolved Find confirmation'),{
      findConfirmationGeometry:{height:confirmBox.height,hit:confirm.contains(hit)}
    }));
    A.hideSheet();
    const realMap=window.L.map;
    let activeMap;
    const mapRows=[recentRow,{...recentRow,subId:'S1640SECOND',
      loc:{...recentRow.loc,locId:'L1640SECOND',latitude:46.8,longitude:-120.8}}];
    let viewportProof;
    try {
      window.L.map=function(...args){activeMap=realMap.apply(this,args);return activeMap;};
      A.renderRecentChecklistBatch(mapRows,1,2);
      await new Promise(resolve=>setTimeout(resolve,120));
      const initialZoom=activeMap.getZoom();
      document.querySelector('#recentMap .leaflet-control-zoom-in').click();
      await paint();
      const userZoom=activeMap.getZoom();
      check(userZoom===initialZoom+1,'F1640 actual plus control must zoom in',{initialZoom,userZoom});
      activeMap.panBy([35,20],{animate:false});
      const userCenter=activeMap.getCenter();
      const centerShift=center=>activeMap.project(activeMap.getCenter()).distanceTo(activeMap.project(center));
      A.renderRecentChecklistBatch([],1,2);
      A.renderRecentChecklistBatch(mapRows.concat({...recentRow,subId:'S1640LATE'}),2,2);
      await new Promise(resolve=>setTimeout(resolve,160));
      check(activeMap.getZoom()===userZoom&&centerShift(userCenter)<=1,
        'F1640 user zoom and pan survive delayed Recent repaint',
        {userZoom,actualZoom:activeMap.getZoom(),userCenter,actualCenter:activeMap.getCenter()});
      document.querySelector('#recentMap .leaflet-control-zoom-out').click();
      await paint();
      const minusZoom=activeMap.getZoom(),minusCenter=activeMap.getCenter();
      await A.loadRecentChecklists();
      await new Promise(resolve=>setTimeout(resolve,160));
      check(activeMap.getZoom()===minusZoom&&centerShift(minusCenter)<=1,
        'F1640 manual refresh retains the chosen viewport',
        {minusZoom,actualZoom:activeMap.getZoom(),minusCenter,actualCenter:activeMap.getCenter()});
      localStorage.setItem(A.homeKey('lat'),'47.8');
      A.renderRecentChecklistBatch(mapRows,2,2);
      await new Promise(resolve=>setTimeout(resolve,160));
      check(activeMap.getBounds().contains([47.8,-120.4])
        && activeMap.getCenter().distanceTo(minusCenter)>100,
        'F1640 an intentional origin change must still frame the new origin',{center:activeMap.getCenter()});
      viewportProof={initialZoom,userZoom,minusZoom,originChangeCenter:activeMap.getCenter()};
    } finally {window.L.map=realMap;}
    out.push(Object.assign(scan('F1640 retained Recent map viewport'),{viewportProof}));
    const savedL=window.L;
    try {window.L=undefined;A.renderRecentChecklistBatch([{subId:'S1395SVG',isoObsDate:A.todayStr()+' 09:00',subnational1Code:'US-WA',
      loc:{locId:'L1395SVG',name:'Representative fallback patch',isHotspot:true,latitude:46.5,longitude:-120.5}}],1,1);}
    finally{window.L=savedL;}
    const fallback=document.querySelector('#recentMap .mapcanvas svg'), fallbackBox=fallback&&box(fallback);
    check(fallbackBox&&fallbackBox.height>0,'F1395 SVG fallback collapsed',fallbackBox);
    const savedMapConstructor=window.L.map;
    let savedLocationMap;
    try {
      window.L.map=function(...args){
        const map=savedMapConstructor.apply(this,args);
        if(args[0].parentNode.id==='homeSavedMap')savedLocationMap=map;
        return map;
      };
      const repaint=()=>{A.openSavedLocationEditor('home');document.getElementById('clearHomeBtn').click();};
      repaint();await paint();
      const host=document.getElementById('homeSavedMap');
      check(host.getBoundingClientRect().height>0,'F1640 saved Home map is visible',{});
      const zoom=savedLocationMap.getZoom();
      host.querySelector('.leaflet-control-zoom-in').click();
      savedLocationMap.panBy([25,15],{animate:false});
      const center=savedLocationMap.getCenter();
      repaint();
      await new Promise(resolve=>setTimeout(resolve,160));
      check(savedLocationMap.getZoom()===zoom+1
        &&savedLocationMap.project(center).distanceTo(savedLocationMap.project(savedLocationMap.getCenter()))<=1,
        'F1640 saved Home summary retains user viewport',{zoom,actualZoom:savedLocationMap.getZoom()});
      maps.push({id:'homeSavedMap',...box(host.querySelector('.mapcanvas')),retainedZoom:savedLocationMap.getZoom()});
    } finally {window.L.map=savedMapConstructor;}
    out.push(Object.assign(scan('F1392-F1395 actual maps and chooser'),{mapGeometry:{zoomState,sampled,choices,escaped,filters,mapBox,creditBox,maps,recentBox,fallbackBox}}));
  }catch(error){out.push({label:'F1392-F1395 map geometry',fixtureError:error.message});}
  finally{
    if(!document.getElementById('regionChooser').hidden)document.getElementById('regionChooserClose').click();
    window.fetch=savedFetch;
    homeKeys.forEach(([key,value])=>value===null?localStorage.removeItem(key):localStorage.setItem(key,value));
    A.setActiveReport(slug);A.setCountyView(county);A.showMenu();
  }
  return out;
}
module.exports=mapLayout;
