'use strict';

module.exports = async function birdGenRenderLayout(scan, withClock) {
  var A = window.__app, now = Date.now(), states = {leaderboard:'ok',
    observations:'loading',hotspots:'loading',foy:'ok',foyRows:[],suppressNotifications:true};
  var codes = ['amerob','annhum','norfli','mallar','grycat','amecro',
    'houspa','sonspa','bkcchi','rewbla','daejun','rubkin'];
  var rows = codes.map(function (code, i) {
    var when = new Date(now - (i + 1) * 60000).toLocaleString('sv-SE').slice(0,16);
    return {code:code,species:'Synthetic bird '+i,latest:when,earliest:when,
      birders:Array.from({length:5},function (_,n) { return {name:'Birder '+n,rank:n+1}; }),
      recent:[{locId:'LRENDER'+i,locName:'Public park '+i,lat:47.76,lng:-122.16,
        obsDt:when,subId:'SRENDER'+i,howMany:1}]};
  });
  function require(value, message) { if (!value) throw new Error('F1578 '+message); }
  // Compare source-state changes, not a simultaneous relative-age transition.
  function render(cards, sourceStates) {
    return withClock(window, now, function () {
      return A.renderSurge([],cards,[],[],[],sourceStates);
    });
  }
  function frames() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () { requestAnimationFrame(resolve); });
    });
  }
  A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
  A.showSection('sec-surgeBtn',{load:false});
  render(rows,states);
  await frames();
  var feed = document.getElementById('surgeFeed'), initial = Array.from(feed.children);
  require(initial.filter(function(row){return row.dataset.alertKind==='cascade';}).length === 12,
    'fixture must contain all twelve synthetic Cascade cards');
  require(initial.every(row=>!row.querySelector('.surgeage').textContent.includes('Future')),
    'source timestamps must be local and not future-dated');
  var lower = initial[8], photoSlot = lower.querySelector('.thumb[data-bird]'), photo = lower.querySelector('img');
  require(photo, 'lower-half photo must be admitted');
  var photoLoaded=photo.complete && photo.naturalWidth>0;
  lower.scrollIntoView({block:'start'});
  await frames();
  var top = lower.getBoundingClientRect().top, scroll = window.scrollY, before = performance.now();
  render(rows,Object.assign({},states,{observations:'partial'}));
  var elapsed = performance.now()-before;
  await frames();
  var same = initial.filter(function (row) { return row.isConnected; }).length;
  console.log('F1578_RENDER_MEASUREMENT '+JSON.stringify({
    cards:initial.length,retainedCards:same,retainedLowerPhoto:photo.isConnected,
    synchronousRenderMs:elapsed,scrollCompensation:window.scrollY-scroll
  }));
  require(same === initial.length, 'source-state update replaced '+(initial.length-same)+' unchanged cards');
  require(lower.querySelector('.thumb[data-bird]') === photoSlot && photoSlot.isConnected,
    'lower photo slot was discarded');
  if(photoLoaded) require(lower.querySelector('img') === photo && photo.isConnected,
    'loaded lower photo was discarded');
  require(Math.abs(lower.getBoundingClientRect().top-top) <= 1, 'scrolled reading position moved: '
    +JSON.stringify({before:top,after:lower.getBoundingClientRect().top,scrollBefore:scroll,
      scrollAfter:window.scrollY}));
  var result = scan('F1578 incremental lower Bird Gen feed');
  result.birdGenRender = {cards:initial.length,retainedCards:same,retainedLowerPhoto:photo.isConnected,
    retainedLowerPhotoSlot:true,loadedAtBaseline:!!photoLoaded,
    synchronousRenderMs:elapsed};
  var results = [result], originalFetch = window.fetch;
  var taxa = new Map();
  Object.values(window.__SEED_BIRDLIST__.seenByReport || {}).forEach(function (report) {
    (report.yearList || []).forEach(function (bird) { if (bird.code) taxa.set(bird.code, bird); });
  });
  var large = Array.from(taxa.values()).slice(0,112).map(function (bird,i) {
    return Object.assign({},rows[i % rows.length],{code:bird.code,species:'Synthetic lower bird '+i});
  });
  require(large.length === 112, 'large loading control needs 112 distinct qualified birds');
  for (var temperature of ['cold','warm']) {
    render(large,states);
    await frames();
    feed = document.getElementById('surgeFeed');
    var lowerCards = Array.from(feed.children);
    require(lowerCards.length === 112, 'large loading control cannot silently truncate cards: '
      + JSON.stringify(lowerCards.reduce(function(counts,row) {
        var kind=row.dataset.alertKind;counts[kind]=(counts[kind]||0)+1;return counts;
      },{})));
    lower = lowerCards[80];
    lower.scrollIntoView({block:'center'});
    await frames();
    var lowerSlots = lowerCards.map(function (row) { return row.querySelector('.thumb[data-bird]'); });
    if(temperature==='warm') {
      var photoDeadline=Date.now()+5000;
      while(lowerSlots.some(function(slot) {
        var image=slot.querySelector('img'); return !image || !image.complete || !image.naturalWidth;
      }) && Date.now()<photoDeadline) await frames();
    }
    var lowerPhotos = lowerSlots.map(function (slot) { return slot.querySelector('img'); });
    var loadedBefore=lowerPhotos.map(function(image) {
      return !!(image && image.complete && image.naturalWidth);
    });
    var warmCount=loadedBefore.filter(Boolean).length;
    if(temperature==='warm') require(warmCount>0, 'warm control needs actually loaded baseline images');
    top = lower.getBoundingClientRect().top;
    for (var outcome of ['partial','failed','ok']) {
      before = performance.now();
      render(large,Object.assign({},states,{observations:outcome,hotspots:outcome}));
      elapsed = performance.now()-before;
      await frames();
      var bounds=feed.getBoundingClientRect(), shown=lower.getBoundingClientRect();
      var inView=lowerCards.filter(function (row) {
        var rect=row.getBoundingClientRect();
        return rect.bottom>document.getElementById('navbar').getBoundingClientRect().bottom
          && rect.top<innerHeight && rect.height>0;
      });
      var imageCounts={admitted:0,loaded:0,failed:0};
      lowerSlots.forEach(function (slot) {
        var image=slot.querySelector('img');
        if(!image)return;
        imageCounts.admitted++;
        if(image.complete) imageCounts[image.naturalWidth ? 'loaded':'failed']++;
      });
      console.log('F1585_LOWER_MEASUREMENT '+JSON.stringify({temperature:temperature,outcome:outcome,
        cards:lowerCards.length,synchronousRenderMs:elapsed,visibleRows:inView.length,
        bodyHeight:document.documentElement.scrollHeight,feedHeight:bounds.height,
        anchorDelta:shown.top-top,images:imageCounts,warmAtBaseline:warmCount}));
      require(inView.length>0 && shown.bottom>document.getElementById('navbar').getBoundingClientRect().bottom
        && shown.top<innerHeight, 'available lower cards disappeared from the viewport: '
        +JSON.stringify({temperature:temperature,outcome:outcome,baselineTop:top,
          shown:shown.toJSON(),feed:bounds.toJSON(),scrollY:window.scrollY,viewport:innerHeight,
          navbar:document.getElementById('navbar').getBoundingClientRect().toJSON(),
          activeElement:document.activeElement && document.activeElement.outerHTML.slice(0,500),
          visibleRows:inView.length,connected:lower.isConnected,
          sectionHidden:feed.closest('section').hidden,images:imageCounts,
          originalMarkup:lower._surgeMarkup,
          replacementMarkup:Array.from(feed.children).find(row=>
            row.dataset.alertKind===lower.dataset.alertKind
              &&row.dataset.speciesCode===lower.dataset.speciesCode)?._surgeMarkup}));
      require(Math.abs(shown.top-top)<=1, 'source completion moved the lower reading anchor');
      require(lowerCards.every(function(row){return row.parentElement===feed;}),
        'partial/error/complete source publication replaced unchanged lower cards');
      require(lowerSlots.every(function(slot,i){return slot===lowerCards[i].querySelector('.thumb[data-bird]');}),
        'source publication restarted unchanged photo slots');
      if(temperature==='warm') require(lowerPhotos.every(function(image,i) {
        return !loadedBefore[i] || image===lowerSlots[i].querySelector('img');
      }), 'source publication restarted a loaded warm image');
      result=scan('F1585 '+temperature+' lower feed '+outcome);
      result.birdGenLoading={cards:112,visibleRows:inView.length,images:imageCounts,
        synchronousRenderMs:elapsed,bodyHeight:document.documentElement.scrollHeight,
        feedHeight:bounds.height,anchorDelta:shown.top-top,warmAtBaseline:warmCount};
      results.push(result);
    }
  }
  var megaDate=new Date(now-60000);
  function pad(number) { return String(number).padStart(2,'0'); }
  var megaAt=megaDate.getFullYear()+'-'+pad(megaDate.getMonth()+1)+'-'+pad(megaDate.getDate())
    +' '+pad(megaDate.getHours())+':'+pad(megaDate.getMinutes());
  require(await A.saveMegaSnapshot(Array.from({length:3},function(_,i) {
    return {speciesCode:'whoswa',comName:'Whooper Swan',obsDt:megaAt,
      locName:'Synthetic private location with a deliberately long descriptive place name',
      locId:'LPRIVATE1584',locationPrivate:true,lat:47.76,lng:-122.16,
      subnational1Code:'US-WA',subId:'SGEOMETRY1584'+i};
  }),true), 'private Mega snapshot must persist');
  A.renderSurge([],[],[],[],[],{mega:'ok',suppressNotifications:true});
  await frames();
  var mega = document.querySelector('#surgeFeed [data-alert-kind="mega"]');
  require(mega && mega.querySelector('em.surge-private-place')
    && mega.querySelector('.maplink').dataset.q==='47.76,-122.16'
    && !mega.querySelector('.surgealerttitle .hslink'), 'private Mega must retain separate safe Maps');
  mega.scrollIntoView({block:'center'});
  await frames();
  result=scan('F1584 private Mega source-coordinate Maps');
  result.birdGenRender={privateMaps:true};
  results.push(result);
  var megaDefinition=A.recentBirdGenViews.mega;
  delete A.recentBirdGenViews.mega;
  A.showMenu();
  A.updateRecentBirdGen();
  await frames();
  require(document.querySelector('#recentBirdGenRows [data-recent-kind="mega"] em.surge-private-place'),
    'full fallback must retain private semantics: '
    + document.getElementById('recentBirdGenRows').innerHTML.slice(0,2000));
  result=scan('F1584 private Mega full fallback');
  result.birdGenRender={privateMaps:true,fallback:true};
  results.push(result);
  A.recentBirdGenViews.mega=megaDefinition;
  var hotspotKey=A.bcReal('ebird_hotspots_v2:US-WA'), savedHotspots=localStorage.getItem(hotspotKey);
  var publicName='Synthetic public park with a deliberately long descriptive place name';
  try {
    localStorage.setItem(hotspotKey,JSON.stringify({at:now,rows:[{
      locId:'LPUBLIC1628',locName:publicName,lat:47.76,lng:-122.16
    }]}));
    require(await A.saveMegaSnapshot([{
      speciesCode:'whoswa',comName:'Whooper Swan',obsDt:megaAt,
      locName:publicName+', King, Washington, United States',lat:47.76,lng:-122.16,
      subnational1Code:'US-WA',subId:'SGEOMETRY1628'
    }],true),'directory-verified Mega snapshot must persist');
    A.showSection('sec-surgeBtn',{load:false});
    A.renderSurge([],[],[],[],[],{mega:'ok',suppressNotifications:true});
    await frames();
    mega=document.querySelector('#surgeFeed [data-alert-kind="mega"]');
    require(mega && mega.querySelector('.surgealerttitle .hslink[data-loc="LPUBLIC1628"]'),
      'F1628 unknown source classification must retain its directory-verified patch action');
    result=scan('F1628 directory-verified Mega patch');
    result.birdGenRender={megaPatch:true};results.push(result);
    delete A.recentBirdGenViews.mega;
    A.showMenu();A.updateRecentBirdGen();await frames();
    require(document.querySelector('#recentBirdGenRows [data-recent-kind="mega"] .hslink[data-loc="LPUBLIC1628"]'),
      'F1628 full fallback must retain the patch action');
    result=scan('F1628 directory-verified Mega patch fallback');
    result.birdGenRender={megaPatch:true,fallback:true};results.push(result);
  } finally {
    A.recentBirdGenViews.mega=megaDefinition;
    if(savedHotspots===null)localStorage.removeItem(hotspotKey);
    else localStorage.setItem(hotspotKey,savedHotspots);
  }
  var homeKeys = ['lat','lng','place'].map(function (field) { return A.homeKey(field); });
  var savedHome = homeKeys.map(function (key) { return localStorage.getItem(key); });
  var savedTemp = localStorage.getItem('ebird_temp_home_v1');
  window.fetch = function (url) {
    if (/geo\.statcan\.gc\.ca/.test(String(url))) return Promise.resolve(new Response(JSON.stringify({
      type:'FeatureCollection',features:[{type:'Feature',
        properties:{PRUID:'59',PRENAME:'British Columbia'},
        geometry:{type:'Polygon',coordinates:[[[-124,49],[-122,49],[-122,50],[-124,50],[-124,49]]]}}]
    }), {headers:{'Content-Type':'application/json'}}));
    return originalFetch.apply(this,arguments);
  };
  try {
    A.cancelStalledWork();
    localStorage.setItem(homeKeys[0],'46.1');
    localStorage.setItem(homeKeys[1],'-122.2');
    localStorage.setItem(homeKeys[2],'Public Washington fixture');
    localStorage.removeItem('ebird_temp_home_v1');
    A.showMenu();
    await A.selectRegionChoice('region:CA-BC');
    await A.reconcileSavedBase();
    A.showMenu();
    await frames();
    var notice = document.getElementById('savedBaseRegionNotice');
    var menu = document.getElementById('menuPanel');
    require(!notice.hidden && !notice.querySelector('button').hidden,
      'distant BC selection must show the Temp Home action');
    var noticeBox = notice.getBoundingClientRect();
    require(noticeBox.top >= 0 && noticeBox.top < innerHeight
      && noticeBox.bottom <= menu.getBoundingClientRect().top + 1,
    'Temp Home guidance must be visible before the long Menu');
    result = scan('F1579 visible BC Temp Home guidance');
    result.birdGenRegion = {noticeTop:noticeBox.top,noticeBottom:noticeBox.bottom};
    results.push(result);
    A.showSection('sec-surgeBtn');
    var deadline = Date.now()+5000, box = document.getElementById('surgeResults');
    while (box.dataset.sourceMega !== 'blocked' && Date.now()<deadline) await frames();
    var status = document.getElementById('surgeStatus');
    require(box.dataset.sourceMega === 'blocked' && !status.hidden
      && status.querySelector('[data-saved-base-editor="temp"]'),
    'Full feed must show an actionable geographic block, not failed providers');
    await frames();
    result = scan('F1581 Full BC geographic block');
    result.birdGenRegion = {blocked:true};
    results.push(result);
    document.getElementById('hdrHome').click();
    await frames();
    var action = document.getElementById('setTempHome');
    require(!action.hidden && !action.closest('details'),
      'Settings needs direct Temp setup outside every collapsed editor');
    require(document.getElementById('homeSavedSummary').textContent.includes('Public Washington fixture'),
      'Home-first overview must retain the saved Home value');
    action.scrollIntoView({block:'center'});
    await frames();
    var actionBox = action.getBoundingClientRect();
    require(actionBox.width >= 44 && actionBox.height >= 44
      && actionBox.left >= 0 && actionBox.right <= innerWidth+.5
      && actionBox.top >= document.getElementById('navbar').getBoundingClientRect().bottom-.5
      && actionBox.bottom <= innerHeight+.5,
    'direct Temp action must remain a visible full touch target, not scroll above the viewport');
    result = scan('F1582 direct Temp Home setup');
    result.birdGenRegion = {tempActionWidth:actionBox.width,tempActionHeight:actionBox.height};
    results.push(result);
    action.click();
    await frames();
    require(document.getElementById('settingsTempHomeEditor').open
      && !document.getElementById('settingsTempHomeEditor').hidden
      && !document.getElementById('settingsHomeEditor').open,
    'one direct action must open Temp inputs, not permanent Home');
    require(localStorage.getItem(homeKeys[0]) === '46.1' && A.tempHome() === null,
      'opening Temp setup must preserve saved Home without inventing Temp');
  } finally {
    A.cancelStalledWork();
    window.fetch = originalFetch;
    homeKeys.forEach(function (key,i) {
      if (savedHome[i] == null) localStorage.removeItem(key);
      else localStorage.setItem(key,savedHome[i]);
    });
    if (savedTemp == null) localStorage.removeItem('ebird_temp_home_v1');
    else localStorage.setItem('ebird_temp_home_v1',savedTemp);
  }
  A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
  var jumpBirds=[{code:'amerob',species:'Synthetic target bird'}].concat(
    large.filter(function (bird) {return bird.code!=='amerob';}).slice(0,19)
      .map(function (bird,i) {return {code:bird.code,species:'Earlier synthetic bird '+i};}));
  var jumpGroups={},jumpIndex={},stamp=new Date(Date.now()-3600000);
  function pad(n) {return String(n).padStart(2,'0');}
  var localStamp=stamp.getFullYear()+'-'+pad(stamp.getMonth()+1)+'-'+pad(stamp.getDate())
    +' '+pad(stamp.getHours())+':'+pad(stamp.getMinutes());
  jumpBirds.forEach(function (bird) {
    jumpGroups[bird.species]={latest:localStamp.slice(0,10),
      birders:[{name:'Synthetic contributor',rank:1,date:localStamp.slice(0,10)}]};
    jumpIndex[bird.species.toLowerCase()]=bird.code;
  });
  var jumpRows=jumpBirds.map(function (bird,i) {
    return Object.assign({},rows[i%rows.length],bird,{latest:localStamp,earliest:localStamp,
      recent:[{locId:'LF1589LAYOUT',locName:'Synthetic public marsh',lat:47.76,lng:-122.16,
        obsDt:localStamp,howMany:1,subId:'S1589'}]});
  });
  A.renderLastNew(jumpGroups,{},'US-WA',jumpIndex);
  A.renderSurge([],jumpRows,[],[],[],Object.assign({},states,{observations:'ok'}));
  for(var jumpView of ['full','recent']) {
    if(jumpView==='full') A.showSection('sec-surgeBtn',{load:false});
    else {A.showMenu();A.updateRecentBirdGen();}
    await frames();
    var source=document.getElementById(jumpView==='full'?'surgeFeed':'recentBirdGenRows');
    var controls=Array.from(source.querySelectorAll('button[data-cascade-code="amerob"]'));
    var expectedActions=jumpView==='full'?3:2;
    require(controls.length===expectedActions,
      'Cascade needs tag/image in Recent and tag/image/trophy in Full: '+jumpView);
    if(jumpView==='recent') require(!source.querySelector('.surgekindwrap'),
      'compact Recent must not restore the Full trophy column');
    for(var control of controls) {
      control.scrollIntoView({block:'center'});
      await frames();
      var touch=control.getBoundingClientRect();
      require(touch.width>=43.5 && touch.height>=43.5 && touch.left>=-.5 && touch.right<=innerWidth+.5,
        'Cascade '+jumpView+' action must have a visible 44px touch target: '+JSON.stringify(touch.toJSON()));
    }
    var originScroll=window.scrollY;
    controls[0].click();
    await frames();
    var destination=document.querySelector('#lastNewResults [data-last-new-code="amerob"]');
    var destinationBox=destination && destination.getBoundingClientRect();
    var stickyBottom=document.getElementById('navbar').getBoundingClientRect().bottom;
    require(destination && destination.querySelector('.tickwho').open,
      'Cascade '+jumpView+' must open the actual matching contributor card');
    require(document.activeElement===destination && destinationBox.top>=stickyBottom-.5
      && destinationBox.top<innerHeight-44,
      'Cascade '+jumpView+' focus must be visible below the sticky navigation: '
      +JSON.stringify({target:destinationBox && destinationBox.toJSON(),stickyBottom:stickyBottom}));
    result=scan('F1589 '+jumpView+' exact expanded Cascade destination');
    result.birdGenCascade={view:jumpView,actions:controls.length,focused:true,expanded:true,
      targetTop:destinationBox.top,stickyBottom:stickyBottom};
    results.push(result);
    document.getElementById('navBack').click();
    await frames();
    require(Math.abs(window.scrollY-originScroll)<=1,
      'Cascade '+jumpView+' Back lost the originating reading position');
  }
  return results;
};
