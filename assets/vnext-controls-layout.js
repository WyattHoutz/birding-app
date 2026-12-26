'use strict';

module.exports = async function vnextControlsLayout(scan, preparePersonalFixture) {
  const A=window.__app, originalFetch=window.fetch, results=[];
  const originalModel=A.spuhModel(),originalReport=A.getReportSlug(),originalCounty=A.getCountyView();
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const saved=new Map(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]));
  const loc={locId:'L183000',name:'Synthetic public park',latitude:47.75,longitude:-122.16,
    isHotspot:true,countryCode:'US',subnational1Code:'US-WA',subnational2Code:'US-WA-033'};
  const stamp=new Date(Date.now()-86400000).toISOString().slice(0,10)+' 08:00', rows=[0,1].map(i=>({
    subId:'S183000'+i,locId:loc.locId,isoObsDate:stamp,numSpecies:1,loc}));
  const totals=[0,15,50,100,150,200,250,300,400,500,600,null];
  const directory=totals.map((total,i)=>({locId:'L183100'+i,locName:'Synthetic public patch '+i,
    lat:47.75+(i+1)*.001,lng:-122.16,subnational1Code:'US-WA',subnational2Code:'US-WA-033',
    countryCode:'US',latestObsDt:stamp,...(total===null?{}:{numSpeciesAllTime:total})}));
  let directoryReads=0;
  function check(ok,message){if(!ok)throw new Error('F1830 F1835 F1836 '+message);}
  async function until(predicate,message) {
    const deadline=performance.now()+15000;
    while(!predicate()){check(performance.now()<deadline,message+'; status='
      +document.getElementById('spuhReportStatus').textContent+'; disabled='
      +document.getElementById('spuhReportBtn').disabled+'; rows='
      +document.querySelectorAll('[data-spuh-report-id]').length);await frame();}
  }
  window.fetch=function(request,options) {
    const url=String(request);
    if (/ebird\.org\/region\/US-WA\/bird-list/.test(url)) {
      const html=`<title>Bird List - Washington</title><div class="BirdList"><div class="BirdList-controls">
        <a aria-current="true" href="/region/US-WA/bird-list">0 All Years</a>
        <a aria-current="true" href="/region/US-WA/bird-list">Last Observed</a></div>
        <section><h3>Native and Naturalized (0)</h3></section><section><h3>Other</h3><ol>
        ${rows.map((r,i)=>`<li id="${i?'grebes':'loon'}" class="BirdList-list-list-item">
          <div class="Obs-date"><a href="/checklist/${r.subId}"><time datetime="${stamp}"></time></a></div>
          <div class="Obs-location-name"><a href="/region/${loc.locId}">Park</a></div></li>`).join('')}
        </ol></section></div>`;
      return Promise.resolve({ok:true,status:200,text:async()=>html});
    }
    if(!/api\.ebird\.org/.test(url))return originalFetch.call(this,request,options);
    let body=[];
    if(/ref\/hotspot\/geo/.test(url)){body=directory;directoryReads++;}
    if(/ref\/hotspot\/US\?/.test(url))body=directory;
    if(/ref\/hotspot\/CA\?/.test(url))body=[{...directory[0],locId:'L18481',countryCode:'CA',
      subnational1Code:'CA-BC',subnational2Code:'CA-BC-001',numSpeciesAllTime:640}];
    if(/ref\/hotspot\/PM\?/.test(url))body=[{...directory[0],locId:'L18482',countryCode:'PM',
      subnational1Code:'',subnational2Code:'',numSpeciesAllTime:10}];
    if(/ref\/hotspot\/US-WA\?/.test(url))body=[{...loc,lat:loc.latitude,lng:loc.longitude,locName:loc.name}];
    if(/product\/lists\/US-WA-033/.test(url))body=rows;
    const match=/product\/checklist\/view\/(S183000[01])/.exec(url);
    if(match)body={subId:match[1],locId:loc.locId,obsDt:stamp,subnational1Code:'US-WA',userDisplayName:'Long Observer Display Name',
      obs:[match[1].endsWith('0')?{speciesCode:'loon',howMany:12,comments:
        'COLO?\n'+('Common Loon or Yellow-billed Loon; the identification remains uncertain. ').repeat(20)}
        :{speciesCode:'grebes',comments:'A distant grebe with a long neck. Glare obscured the face, so I could not determine the eye position.',mediaCounts:{P:3}}]};
    return Promise.resolve({ok:true,status:200,json:async()=>body,text:async()=>JSON.stringify(body)});
  };
  try {
    A.cancelStalledWork();A.showMenu();A.setActiveReport('wa');A.setCountyView('');
    localStorage.setItem(A.homeKey('lat'),'47.75');localStorage.setItem(A.homeKey('lng'),'-122.16');
    await frame();await frame();
    A.fgWindowReset();A.fgSchedReset(Date.now());
    A.setSpuhModel(window.Spuh.createFromTaxonomy([
      {speciesCode:'comloo',comName:'Common Loon',sciName:'Gavia immer',category:'species',order:'Gaviiformes',bandingCodes:['COLO']},
      {speciesCode:'yebloo',comName:'Yellow-billed Loon',sciName:'Gavia adamsii',category:'species',order:'Gaviiformes'},
      {speciesCode:'wesgre',comName:'Western Grebe',sciName:'Aechmophorus occidentalis',category:'species'},
      {speciesCode:'clagre',comName:"Clark's Grebe",sciName:'Aechmophorus clarkii',category:'species'},
      {speciesCode:'bird1',comName:'bird sp.',sciName:'Aves sp.',category:'spuh'},
      {speciesCode:'limited',comName:'unresolved loon sp.',sciName:'Unpublished sp.',category:'spuh',order:'Gaviiformes'},
      {speciesCode:'loon',comName:'loon sp.',sciName:'Gavia sp.',category:'spuh',order:'Gaviiformes'},
      {speciesCode:'grebes',comName:"Western/Clark's Grebe",sciName:'Aechmophorus occidentalis/clarkii',category:'slash'}
    ]));
    A.showSection('sec-spuhReportBtn',{load:false});
    const section=document.getElementById('spuhReportBtn').closest('section');
    section.querySelector('.refreshbtn').click();
    await until(()=>!document.getElementById('spuhReportBtn').disabled
      &&document.querySelectorAll('[data-spuh-report-id]').length===2,'real report load');
    check(document.querySelectorAll('#spuhReportResults .stakeoutFlatChecklists > .cklcard-sm .cklid').length===2,
      'one Stakeout checklist row per regional source');
    const commented=[...document.querySelectorAll('#spuhReportTaxonomy [data-spuh-branch]')];
    const note=section.querySelector('[data-note-bird="loon"] .fieldNote'), style=getComputedStyle(note);
    for(const selector of ['.ckdate','.ckwho','.cklid','.ckcount','.cklead']){
      const context=note.closest('article').querySelector(selector).getBoundingClientRect();
      check(context.width>0&&context.left>=0&&context.right<=innerWidth&&context.bottom<=note.getBoundingClientRect().top,
        'F1857 visible context before note '+selector);
    }
    check(note.getBoundingClientRect().height>0&&style.whiteSpace==='pre-wrap'
      &&parseFloat(style.lineHeight)>=1.45*parseFloat(style.fontSize)
      &&note.querySelector('a[data-sp="comloo"]').getBoundingClientRect().width>0,
      'expanded observation comment preserves lines and exposes the bird code');
    check(commented.length===2&&commented.every(button=>button.getBoundingClientRect().height>=44),
      'only branches with comments are shown and tappable');
    document.querySelector('#spuhReportEvidence [data-value="all"]').click();
    const branches=[...document.querySelectorAll('#spuhReportTaxonomy li [data-spuh-branch]')];
    check(branches.length===3&&branches.every(button=>button.getBoundingClientRect().height>=44),
      'direct children including unreported labels are visible and tappable');
    check(!document.querySelector('#spuhReportTaxonomy details'),'no full taxonomy tree');
    const direct=scan('F1854 direct spuh children and matching checklist rows');
    direct.spuhDirectChildren=branches.length;
    results.push(direct);
    const query=document.getElementById('spuhReportQuery').getBoundingClientRect();
    const minimum=document.getElementById('spuhReportLength').getBoundingClientRect();
    check(query.height>=44&&minimum.height>=44,'filters visible without expanding a disclosure');
    if (innerWidth>=393&&parseFloat(style.fontSize)<=16) check(Math.abs(query.top-minimum.top)<1,'compact search row');
    document.querySelector('#spuhReportEvidence [data-value="comments"]').click();
    document.querySelector('#spuhReportOrigin [data-origin="find"]').click();
    check(!document.getElementById('spuhReportFind').hidden,'Find is visible');
    check(document.querySelector('#spuhReportRange .twopill:not(.multipill)'),'Chase/All use the two-option control');
    document.querySelector('#spuhReportRange [data-value="all"]').click();
    section.querySelectorAll('details').forEach(details=>{details.open=true;});
    await frame();await frame();
    const reportGeometry=scan('F1830 actual comment/media report, expanded filters and candidates');
    for(const id of ['spuhMapCode','spuhMapMonth','spuhMapOpen','spuhMapManual']){
      const box=document.getElementById(id).getBoundingClientRect();
      check(box.height>=44&&box.left>=0&&box.right<=innerWidth,'F1856 usable map control '+id+' '+JSON.stringify(box));
    }
    reportGeometry.spuhReportEntries=section.querySelectorAll('[data-spuh-report-id]').length;
    results.push(reportGeometry);
    check(section.querySelectorAll('[data-spuh-report-id]').length===2,'original reported IDs survive expansion');
    A.showSection('sec-quickBtn',{load:false});A.fgWindowReset();A.fgSchedReset(Date.now());
    await A.loadQuickOuting('home');
    const host=document.getElementById('quickResults');
    check(document.querySelector('#quickRadius [data-value="closest"][aria-pressed="true"]'),'Closest default');
    check(host.querySelectorAll('[data-hsloc]').length===10,'nearest ten by default');
    check(document.querySelectorAll('#quickRadius [data-value]')[1].textContent.trim()==='Top in Washington',
      'statewide ranking next to Closest');
    document.querySelector('#quickRadius [data-value="5"]').click();
    while(host.querySelector('.progressive-more')){host.querySelector('.progressive-more').click();await frame();}
    const pins=[...document.querySelectorAll('#quickMap .richness b')];
    check(pins.length===12,'all deliberately expanded cards have matching pins');
    check(pins.every((pin,i)=>pin.textContent===String(i+1)),'pin numbers are visible list positions');
    function luminance(color) {
      return color.match(/[\d.]+/g).slice(0,3).map(Number).map(value=>{
        const v=value/255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
      }).reduce((sum,value,i)=>sum+value*[.2126,.7152,.0722][i],0);
    }
    const indices=[...host.querySelectorAll('.hsnum.richness b')];
    check(indices.length===pins.length&&indices.every((caption,i)=>{
      const card=getComputedStyle(caption.parentElement),pin=getComputedStyle(pins[i].parentElement);
      return caption.textContent===pins[i].textContent&&card.backgroundColor===pin.backgroundColor
        &&card.backgroundImage===pin.backgroundImage&&card.borderStyle===pin.borderStyle;
    }),'card indices match pin numbers, fills, patterns and borders');
    const contrasts=pins.concat(indices).map(pin=>{
      const style=getComputedStyle(pin),components=style.backgroundColor.match(/[\d.]+/g).map(Number);
      check((components.length===3||components[3]===1)&&style.backgroundImage==='none',
        'number captions have an opaque solid background, not inherited stripes');
      const a=luminance(style.color),b=luminance(style.backgroundColor);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    });
    check(contrasts.every(value=>value>=4.5),'solid number captions meet 4.5:1 despite stripe patterns');
    check(document.querySelector('#quickRadius [data-value="5"][aria-pressed="true"]'),'explicit five-mile range');
    check(!document.querySelector('#quickOptions select'),'shared pills, not dropdowns');
    check(document.querySelector('#quickRadius [data-value="closest"]')
      &&document.querySelector('#quickRadius [data-value="chase"]')&&!document.getElementById('quickSort'),
      'one Nearby range');
    const before=directoryReads;
    document.querySelector('#quickRadius [data-value="2"]').click();
    check(directoryReads===before,'distance pills do not acquire another directory');
    const measured=scan('F1835 F1836 actual pills, indexed pins and labelled richness key');
    measured.vnextControls={pins:pins.length,minCaptionContrast:Math.min(...contrasts),directoryReads};
    results.push(measured);
    A.seedEbirdCache('ref/hotspot/US-WA?fmt=json',directory.concat([{
      ...directory[0],locId:'L184400',locName:'Eastern Park',lat:47.66,lng:-117.05,
      subnational2Code:'US-WA-063',numSpeciesAllTime:610
    }]));
    document.querySelector('#quickRadius [data-value="55"]').click();
    await until(()=>!document.getElementById('quickBtn').disabled,'bounded state directory');
    check(!host.querySelector('[data-hsloc="L184400"]'),'55 mi excludes the border park');
    document.querySelector('#quickMap .leaflet-control-zoom-in').click();
    await frame();await frame();
    document.querySelector('#quickRadius [data-value=""]').click();
    await until(()=>host.querySelector('[data-hsloc]')?.dataset.hsloc==='L184400','statewide leader');
    await frame();await frame();
    check(/13 hotspots across US-WA/.test(document.getElementById('quickStatus').textContent),
      'regional count and coverage');
    check(document.querySelectorAll('#quickMap .richness b').length===10,'first statewide batch only');
    const east=document.querySelector('#quickMap [title^="1: Eastern Park"]').getBoundingClientRect();
    const viewport=document.getElementById('quickMap').getBoundingClientRect();
    check(east.width>0&&east.left>=viewport.left&&east.right<=viewport.right
      &&east.top>=viewport.top&&east.bottom<=viewport.bottom,'eastern leader visible after local zoom');
    const statewide=scan('F1844 statewide Nearby range, status and first ten pins');
    statewide.statewideNearby=true;
    results.push(statewide);
    A.cancelStalledWork();A.setActiveReport('aba');A.setCountyView('');
    A.showSection('sec-quickBtn',{load:false});A.fgWindowReset();A.fgSchedReset(Date.now());
    await A.loadQuickOuting('home');
    document.querySelector('#quickRadius [data-value="max"]').click();
    await until(()=>!document.getElementById('quickBtn').disabled,'Max scan');
    check(document.getElementById('quickLimit').getBoundingClientRect().height>0,'visible 500 km warning');
    results.push(scan('F1849 Nearby Max distance warning'));
    document.querySelector('#quickRadius [data-value="top-aba"]').click();
    await until(()=>host.querySelector('[data-hsloc]')?.dataset.hsloc==='L18481','ABA leaders');
    check(document.getElementById('quickLimit').hidden,'no local cap on regional leaders');
    results.push(scan('F1848 Top in ABA controls and results'));
    A.cancelStalledWork();A.setActiveReport('wa');A.setCountyView('');
    A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
    await preparePersonalFixture(A,window,{yearList:[]});
    A.showSection('sec-recentBtn',{load:false});A.fgWindowReset();A.fgSchedReset(Date.now());
    const recentRows=Array.from({length:9},(_,i)=>({...rows[0],subId:'S1851'+i,
      isoObsDate:stamp.slice(0,10)+' 08:0'+i,subnational1Code:'US-WA'}));
    recentRows.forEach(row=>A.seedEbirdCache('product/checklist/view/'+row.subId,
      {subId:row.subId,obs:[{speciesCode:'verfly'}]}));
    A.seedEbirdCache('ref/taxonomy/ebird?fmt=json&locale=en&species=verfly',
      [{speciesCode:'verfly',comName:'Vermilion Flycatcher'}]);
    A.renderRecentChecklistBatch(recentRows,1,1);
    await A.recentChecklistFilter('unseen','1','3');
    const more=document.getElementById('recentCheckMore'),recent=document.getElementById('recentResults');
    check(recent.querySelectorAll('[data-recent-sub]').length===8&&!more.hidden,'eight confirmed rows and next page');
    await frame();await frame();
    const button=more.getBoundingClientRect();
    check(button.height>=44&&button.width>0&&more.scrollWidth<=more.clientWidth+1,
      'Recent Check more is visible, usable and unclipped: '+JSON.stringify({
        height:button.height,width:button.width,scrollWidth:more.scrollWidth,clientWidth:more.clientWidth
      }));
    const recentGeometry=scan('F1851 Recent Unseen eight rows, date/distance controls and Check more');
    recentGeometry.recentUnseenPages=true;
    results.push(recentGeometry);
    more.click();
    await until(()=>more.hidden&&recent.querySelectorAll('[data-recent-sub]').length===9,'remaining Recent row');
  } finally {
    window.fetch=originalFetch;A.setSpuhModel(originalModel);
    A.setActiveReport(originalReport);A.setCountyView(originalCounty);A.cancelStalledWork();
    for(const key of Object.keys(localStorage))if(!saved.has(key))localStorage.removeItem(key);
    for(const [key,value]of saved)localStorage.setItem(key,value);
  }
  return results;
};
