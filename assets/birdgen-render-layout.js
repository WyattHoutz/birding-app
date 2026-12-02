'use strict';

module.exports = async function birdGenRenderLayout(scan) {
  var A = window.__app, now = Date.now(), states = {leaderboard:'ok',
    observations:'loading',hotspots:'loading',suppressNotifications:true};
  var codes = ['amerob','annhum','norfli','mallar','grycat','amecro',
    'houspa','sonspa','bkcchi','rewbla','daejun','rubkin'];
  var rows = codes.map(function (code, i) {
    var when = new Date(now - (i + 1) * 60000).toISOString().slice(0,16).replace('T',' ');
    return {code:code,species:'Synthetic bird '+i,latest:when,earliest:when,
      birders:Array.from({length:5},function (_,n) { return {name:'Birder '+n,rank:n+1}; }),
      recent:[{locId:'LRENDER'+i,locName:'Public park '+i,lat:47.76,lng:-122.16,
        obsDt:when,subId:'SRENDER'+i,howMany:1}]};
  });
  function require(value, message) { if (!value) throw new Error('F1578 '+message); }
  function frames() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () { requestAnimationFrame(resolve); });
    });
  }
  A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
  A.showSection('sec-surgeBtn',{load:false});
  A.renderSurge([],rows,[],[],[],states);
  await frames();
  var feed = document.getElementById('surgeFeed'), initial = Array.from(feed.children);
  require(initial.filter(function(row){return row.dataset.alertKind==='cascade';}).length === 12,
    'fixture must contain all twelve synthetic Cascade cards');
  var lower = initial[8], photo = lower.querySelector('img');
  require(photo, 'lower-half photo must be admitted');
  lower.scrollIntoView({block:'start'});
  await frames();
  var top = lower.getBoundingClientRect().top, scroll = window.scrollY, before = performance.now();
  A.renderSurge([],rows,[],[],[],Object.assign({},states,{observations:'partial'}));
  var elapsed = performance.now()-before;
  await frames();
  var same = initial.filter(function (row) { return row.isConnected; }).length;
  console.log('F1578_RENDER_MEASUREMENT '+JSON.stringify({
    cards:initial.length,retainedCards:same,retainedLowerPhoto:photo.isConnected,
    synchronousRenderMs:elapsed,scrollCompensation:window.scrollY-scroll
  }));
  require(same === initial.length, 'source-state update replaced '+(initial.length-same)+' unchanged cards');
  require(lower.querySelector('img') === photo && photo.isConnected, 'lower photo was discarded');
  require(Math.abs(lower.getBoundingClientRect().top-top) <= 1, 'scrolled reading position moved: '
    +JSON.stringify({before:top,after:lower.getBoundingClientRect().top,scrollBefore:scroll,
      scrollAfter:window.scrollY}));
  var result = scan('F1578 incremental lower Bird Gen feed');
  result.birdGenRender = {cards:initial.length,retainedCards:same,retainedLowerPhoto:true,
    synchronousRenderMs:elapsed};
  var results = [result], originalFetch = window.fetch;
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
  return results;
};
