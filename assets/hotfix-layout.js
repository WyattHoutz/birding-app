'use strict';

async function hotfixLayout(scan) {
  const A = window.__app, results = [];
  const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  function savedBaseEntry(kind) {
    const editor=document.getElementById(kind==='temp'?'settingsTempHomeEditor':'settingsHomeEditor');
    const target=kind==='home'?document.getElementById('setHome'):editor.querySelector('input');
    check(kind==='home'?!editor.open&&!target.hidden:editor.open,
      'saved-base shortcut must offer Home first or open its active Temp editor');
    check(document.activeElement===target,'saved-base entry must receive focus');
  }
  async function record(label, run) {
    try {
      const measurements = await run();
      results.push(Object.assign(scan(label), {hotfixGeometry: measurements}));
    }
    catch (error) { results.push({label, fixtureError: error.message}); }
  }
  A.cancelStalledWork();
  A.setActiveReport('wa'); A.setCountyView('');
  await A.ensureActiveCountyCatalog();
  await record('F1555 F1556 F1557 saved-home painted chips and interaction', async () => {
    const prior=A.tempHome(),priorTheme=A.getTheme(),measurements=[],submenus=[],dialogs=[];
    let resizeObserverDeliveryErrors=0;
    const resizeError=event=>{
      if(String(event.message).includes('ResizeObserver loop')) resizeObserverDeliveryErrors++;
    };
    window.addEventListener('error',resizeError);
    const settle=async()=>{
      await paint();await new Promise(resolve=>requestAnimationFrame(resolve));
      check(!resizeObserverDeliveryErrors,'Home size updates must not trigger ResizeObserver delivery errors');
    };
    function chip(home,scope,label) {
      const surface=home.querySelector('.saved-home-chip') || home;
      const style=getComputedStyle(surface),region=getComputedStyle(scope);
      const painted=surface.getBoundingClientRect(),adjacent=scope.getBoundingClientRect();
      const target=home.getBoundingClientRect(),glyph=home.querySelector('svg').getBoundingClientRect();
      const regionTarget=scope.closest('button').getBoundingClientRect();
      for(const property of ['backgroundColor','borderTopWidth','borderTopStyle','borderTopColor','borderRadius','color']) {
        check(style[property]===region[property],label+' surface differs at '+property);
      }
      check(style.backgroundColor!=='rgba(0, 0, 0, 0)' && style.borderTopStyle!=='none',
        label+' must have a visible filled bordered surface');
      check(Math.abs(painted.height-adjacent.height)<=.5,label+' painted height must match the region chip');
      check(target.width>=43.5 && target.height>=43.5,label+' must retain its 44px touch target');
      check(regionTarget.width>=43.5 && regionTarget.height>=43.5,label+' region must retain its 44px touch target');
      check(glyph.width>=18 && glyph.height>=18 && glyph.top>=painted.top
        && glyph.bottom<=painted.bottom+.5,label+' glyph must remain readable and unclipped');
      return {target:target.toJSON(),regionTarget:regionTarget.toJSON(),painted:painted.toJSON(),region:adjacent.toJSON(),
        background:style.backgroundColor,border:style.borderTopWidth+' '+style.borderTopStyle+' '+style.borderTopColor};
    }
    try {
      await A.clearTempHome();
      for(const kind of ['home','temp']) {
        if(kind==='temp') await A.saveTempHome({lat:47.8,lng:-122.3,label:'Synthetic saved trip'});
        for(const theme of A.THEMES) {
          A.setTheme(theme);A.showMenu();await settle();
          const home=document.getElementById('hdrHome'),scope=document.getElementById('hdrScopeTag');
          const geometry=chip(home,scope,kind+'/'+theme+'/main');
          const text=scope.textContent,width=scope.getBoundingClientRect().width;
          scope.style.maxWidth=width+'px';scope.textContent=text+' '+text;
          await settle();
          const wrapped=chip(home,scope,kind+'/'+theme+'/wrapped main');
          check(wrapped.region.height>geometry.region.height,'wrapped-label control must actually add a line');
          scope.textContent=text;scope.style.maxWidth='';await settle();
          check(home.dataset.savedBaseKind===kind,'shortcut must identify the active saved location');
          const saved=JSON.stringify([A.getHome(),A.tempHome()]);
          home.click();await settle();
          savedBaseEntry(kind);
          check(JSON.stringify([A.getHome(),A.tempHome()])===saved,'opening the shortcut cannot change saved locations');
          measurements.push({kind,theme,...geometry,wrapped});
          for(const section of ['sec-surgeBtn','sec-spLookupBtn','sec-rankBtn','sec-destBtn']) {
            A.showSection(section,{load:false});await settle();
            const shortcut=document.getElementById('navHome'),tag=document.getElementById('navScopeTag');
            submenus.push({kind,theme,section,...chip(shortcut,tag,kind+'/'+theme+'/'+section)});
            check(shortcut.contains(document.elementFromPoint(
              shortcut.getBoundingClientRect().left+shortcut.getBoundingClientRect().width/2,
              shortcut.getBoundingClientRect().top+shortcut.getBoundingClientRect().height/2)),
              'submenu shortcut must remain independently hit-testable');
            if(section==='sec-surgeBtn') {
              A.showInfoSheet('bird-gen-feed',{});await settle();
              dialogs.push({kind,theme,...chip(shortcut,tag,kind+'/'+theme+'/dialog')});
              document.getElementById('appSheet').querySelector('.sheetclose').click();await settle();
              chip(shortcut,tag,kind+'/'+theme+'/closed dialog');
            }
            const before=JSON.stringify([A.getHome(),A.tempHome(),A.activeScope(),A.personalPeriod()]);
            shortcut.focus();shortcut.click();await settle();
            savedBaseEntry(kind);
            document.getElementById('navBack').click();await settle();
            check(!document.getElementById(section).hidden && document.activeElement===shortcut,
              'Back must restore the actual submenu and shortcut focus');
            chip(shortcut,tag,kind+'/'+theme+'/returned '+section);
            check(JSON.stringify([A.getHome(),A.tempHome(),A.activeScope(),A.personalPeriod()])===before,
              'submenu editor and Back must preserve saved scope and personal period');
          }
        }
      }
    } finally {
      if(prior) await A.saveTempHome(prior);else await A.clearTempHome();
      A.setTheme(priorTheme);
      A.showMenu();await settle();
      window.removeEventListener('error',resizeError);
    }
    return {measurements,submenus,dialogs,resizeObserverDeliveryErrors,nativeScreenshotAcceptanceVerified:false};
  });
  await record('F1545 cold startup before app initialization', async () => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox','allow-same-origin');
    frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:10000;background:white';
    try {
      const loaded = new Promise(resolve=>{ frame.onload=resolve; });
      frame.src='/index.html'; document.body.appendChild(frame);
      await loaded; await paint();
      const W=frame.contentWindow, doc=W.document;
      check(!W.__app, 'startup control must hold app-script execution');
      check([...doc.querySelectorAll('main > section.panel')].every(panel =>
        W.getComputedStyle(panel).display==='none'), 'uninitialized report panels must not paint');
      const status=doc.getElementById('startupStatus'), rect=status && status.getBoundingClientRect();
      check(status && !status.hidden && rect.width>0 && rect.height>0,
        'startup must expose visible truthful feedback');
      check(!doc.getElementById('runtime').textContent.trim(),
        'the footer must not duplicate the opening status');
      const footer=doc.querySelector('footer').getBoundingClientRect();
      check(footer.width===0 && footer.height===0,
        'held startup must not draw the legacy attribution/debug page');
      check(document.getElementById('startupStatus').hidden
        && document.querySelector('main').getAttribute('aria-busy')!=='true',
        'the actual initialized app must release startup protection');
      return {feedback:rect.toJSON(),footer:footer.toJSON(),rawPanelsHidden:true,nativeStartupDelayVerified:false};
    } finally { frame.remove(); }
  });
  await record('F1545 retained-scale provincial geography workload', async () => {
    const fetch=window.fetch, membership=window.BirdLogic.administrativeMembership;
    try {
      const ring=Array.from({length:6000},(_,i)=>{
        const angle=i*Math.PI*2/6000;
        return [-123.4+Math.cos(angle),48.45+Math.sin(angle)];
      });
      ring.push(ring[0]);
      window.fetch=(url,options)=>/geo\.statcan\.gc\.ca/.test(String(url))
        ? Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({
          type:'FeatureCollection',features:[{type:'Feature',properties:{PRUID:'59',
            PRENAME:'Synthetic provincial control'},geometry:{type:'Polygon',coordinates:[ring]}}]
        })}) : fetch(url,options);
      await A.loadRegionBoundary('CA-BC','CA-BC');
      await A.ensurePatchScope({effectiveRegion:'CA-BC'});
      let calls=0;
      window.BirdLogic.administrativeMembership=(...args)=>{ calls++; return membership(...args); };
      const rows=Array.from({length:3000},(_,i)=>({speciesCode:'control'+i,
        lat:48.45+(i%16)*0.001,lng:-123.4,subnational1Code:'CA-BC'}));
      const started=performance.now();
      const accepted=A.patchEvidenceRows(rows,{effectiveRegion:'CA-BC',publicEvidence:true});
      const elapsedMs=performance.now()-started;
      check(accepted.length===rows.length,'geographic reuse must preserve all qualified rows');
      check(calls===new Set(rows.map(row=>row.lat+','+row.lng)).size,
        'repeated species at the same geography must not repeat polygon traversal');
      return {rows:rows.length,vertices:ring.length,membershipCalls:calls,elapsedMs,
        nativeFreezeCauseVerified:false};
    } finally { window.fetch=fetch; window.BirdLogic.administrativeMembership=membership; }
  });
  await record('F1545 actual cold/warm chooser workload', async () => {
    const timings = [], create = document.createElement.bind(document);
    let buttons = 0;
    document.createElement = function(tag, ...args) {
      if (tag === 'button') buttons++;
      return create(tag, ...args);
    };
    try {
      for (const state of ['cold', 'warm']) {
        const started = performance.now();
        A.openRegionChooser();
        await paint();
        const openToPaintMs = performance.now() - started;
        const search = document.getElementById('regionChooserSearch');
        for (const query of ['no-such-jurisdiction', 'British Columbia', 'US-WA-033', '']) {
          buttons = 0;
          search.value = query;
          const before = performance.now();
          search.oninput();
          const handlerMs = performance.now() - before;
          await paint();
          timings.push({state, query, buttons,
            matches:document.getElementById('regionChooserResults').children.length,
            handlerMs, inputToPaintMs:performance.now()-before, openToPaintMs});
          check(!document.getElementById('regionChooser').hidden, 'search must preserve the visible chooser');
        }
        document.getElementById('regionChooserClose').click();
      }
    } finally { document.createElement = create; }
    return {timings, nativeWhiteScreenVerified:false};
  });
  await record('F1545 actual Full feed and refresh feedback paint', async () => {
    const timings = [], fetch = window.fetch;
    const reachability = A.LOADERS.surgeBtn.reachability;
    A.LOADERS.surgeBtn.reachability = false;
    window.fetch = () => new Promise(() => {});
    try {
      const now = Date.now();
      const inheritedFavoriteMembership = A.isSpeciesSeen('coripl', 'Common Ringed Plover');
      A.renderSurge([], [], [{locId:'LF1545PAINT',loc:'Public marsh',locationPrivate:false,
        observers:10,baseline:2,ratio:5,latest:new Date(now-60000).toISOString(),
        lat:47.75,lng:-122.16}], [], [], {observations:'ok',suppressNotifications:true});
      for (const action of ['open','refresh']) {
        A.cancelStalledWork();
        if (action === 'open') A.showMenu();
        else A.showSection('sec-surgeBtn', {load:false});
        const feed = document.getElementById('surgeFeed');
        check(feed && feed.querySelector('[data-alert-kind="hotspot"][data-hsloc="LF1545PAINT"]'),
          'feedback control requires a genuinely qualified retained hotspot alert');
        const started = performance.now();
        document.getElementById(action === 'open' ? 'recentBirdGenOpen' : 'surgeBtn').click();
        const handlerMs = performance.now()-started;
        check(document.getElementById('surgeFeed')===feed, 'input handler must retain the painted feed');
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const status = document.getElementById('surgeStatus'), rect = status.getBoundingClientRect();
        check(!document.getElementById('sec-surgeBtn').hidden && !status.hidden
          && rect.width>0 && rect.height>0, 'the owned shell must expose visible feedback');
        check(document.getElementById('surgeFeed')===feed, 'first feedback frame must retain cards');
        timings.push({action,handlerMs,feedbackFrameMs:performance.now()-started});
        A.showSection('sec-rankBtn', {load:false});
        await paint();
        check(!document.getElementById('sec-rankBtn').hidden, 'retired feedback cannot navigate back');
      }
      return {timings,retainedCards:true,inheritedFavoriteMembership,nativeWhiteScreenVerified:false};
    } finally {
      A.cancelStalledWork(); window.fetch=fetch;
      A.LOADERS.surgeBtn.reachability=reachability;
    }
  });
  await record('F1546 F1547 shared submenu Home hit targets and return context', async () => {
    const saved = JSON.stringify([A.getHome(), A.tempHome(), A.activeScope(), A.personalPeriod()]);
    const controls = [];
    for (const section of ['sec-spLookupBtn', 'sec-rankBtn', 'sec-destBtn']) {
      A.showSection(section, {load:false});
      await paint();
      const home = document.getElementById('navHome'), region = document.getElementById('navRegion');
      check(home, 'submenu Home must exist');
      const box = home.getBoundingClientRect(), scope = region.getBoundingClientRect();
      check(box.width>=43.5 && box.height>=43.5 && box.left>=0 && box.right<=scope.left+.5,
        'submenu Home must retain a distinct 44px target before scope');
      check(home.contains(document.elementFromPoint(box.left+box.width/2, box.top+box.height/2)),
        'submenu Home must be independently hit-testable');
      home.focus(); home.click();
      await paint();
      savedBaseEntry(A.tempHome()?'temp':'home');
      document.getElementById('navBack').click();
      await paint();
      check(!document.getElementById(section).hidden && document.activeElement===home,
        'Back must restore the submenu and Home focus');
      check(JSON.stringify([A.getHome(),A.tempHome(),A.activeScope(),A.personalPeriod()])===saved,
        'editor navigation must not change saved scope, period or Home');
      controls.push({section,home:box.toJSON(),scope:scope.toJSON()});
    }
    return {controls};
  });
  await record('F1545 actual held Stakeout entry and late-source ownership', async () => {
    A.cancelStalledWork(); A.fgWindowReset(); A.fgSchedReset(Date.now());
    const original = window.fetch;
    let settle;
    const requestPaths=[];
    window.fetch = function(url, options) {
      requestPaths.push(new URL(String(url),location.href).pathname);
      if (/data\/obs\/US-WA\/recent\/coripl/.test(String(url)))
        return new Promise(resolve => { settle = () => resolve({ok:true,status:200,json:async()=>[]}); });
      return original(url, options);
    };
    try {
      A.showSection('sec-spLookupBtn', {load:false});
      const start = performance.now();
      const pending = A.lookupSpecies('coripl', 'Common Ringed Plover');
      await paint();
      const status = document.getElementById('spLookupStatus'), box = status.getBoundingClientRect();
      check(!status.hidden && box.width>0 && box.height>0 && status.textContent.trim(),
        'held sightings need a painted truthful loading surface');
      const firstPaintMs = performance.now()-start;
      for (let i=0; !settle && i<100; i++) await new Promise(resolve=>setTimeout(resolve,20));
      check(settle, 'held source must genuinely start; requests='+requestPaths.join(',')
        + '; region='+A.getObsRegion()+'; status='+status.textContent
        + '; prior starts='+A.fgWindowState().length);
      A.showSection('sec-rankBtn', {load:false});
      settle(); await pending; await paint();
      check(!document.getElementById('sec-rankBtn').hidden, 'late source must not navigate back to Stakeout');
      A.showSection('sec-spLookupBtn', {load:false});
      await paint();
      return {firstPaintMs, loading:box.toJSON(), lateSourceRejected:true, nativeWhiteScreenVerified:false};
    } finally { if (settle) settle(); window.fetch = original; A.clearSpeciesLookup(); A.showMenu(); }
  });
  await record('F1550 obsolete source Retry exposes feedback inside its dialog', async () => {
    A.showSection('sec-surgeBtn', {load:false});
    A.renderSurge([],[],[],[],[],{mass:'failed',foy:'failed'},[],[],[]);
    A.showInfoSheet('bird-gen-feed', {});
    const dialog = document.getElementById('appSheet');
    try {
      const host = document.getElementById('birdGenSourceStatus');
      const details = host.querySelector('details');
      if (!details.open) details.querySelector('summary').click();
      const button = host.querySelector('[data-source-retry="mass"]');
      check(button, 'actual obsolete source Retry must exist');
      button.scrollIntoView({block:'center'});
      button.focus(); button.click();
      await paint();
      const message = host.querySelector('[data-source-retry-unavailable]');
      check(message && message.getAttribute('role') === 'status'
        && /Retry unavailable.*no longer owns/.test(message.textContent),
        'lost-owner feedback must be inside the visible source dialog');
      const rect = message.getBoundingClientRect();
      check(rect.height > 0 && rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth,
        'Retry explanation must render without horizontal clipping');
      check(document.activeElement === button, 'feedback must preserve Retry focus');
      button.click();
      check(host.querySelectorAll('[data-source-retry-unavailable]').length === 1,
        'repeated Retry must not duplicate the explanation');
      check(document.getElementById('surgeResults').dataset.sourceMass === 'failed',
        'obsolete Retry cannot restart the full feed');
      return {feedback:rect.toJSON(),focusPreserved:true,nativePaintVerified:false};
    } finally {
      dialog.querySelector('.sheetclose').click();
      A.showMenu();
    }
  });
  await record('F1548 opt-in timing capture and Debug copy geometry', async () => {
    const descriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');
    const toggle=document.getElementById('dbgTimingsToggle');
    let copied='';
    try {
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        writeText:text=>{ copied=text; return Promise.resolve(); }
      }});
      document.getElementById('openDebugBtn').click();
      if(document.getElementById('dbgTools').hidden) document.getElementById('dbgMore').click();
      check(toggle && toggle.getAttribute('aria-pressed')==='false','timing capture must default off');
      toggle.click();
      A.loadSurgeRetained();
      document.getElementById('dbgCopy').click();
      await paint();
      check(copied.includes('PHASE TIMINGS JSON\n'),'Copy all must include opt-in phase evidence');
      const evidence=JSON.parse(copied.split('PHASE TIMINGS JSON\n')[1]);
      check(evidence.samples.length>0 && evidence.samples.length<=64,'timing evidence must be bounded');
      check(document.getElementById('dbgTimingStatus').textContent.includes('debug.copy.clipboard'),
        'clipboard completion must expose its separate elapsed measurement');
      const rect=toggle.getBoundingClientRect();
      check(rect.width>=44 && rect.height>=44 && rect.left>=0 && rect.right<=innerWidth,
        'timing capture must have a bounded accessible phone hit target');
      return {toggle:rect.toJSON(),samples:evidence.samples.length,
        optIn:true,nativeCpuProfileVerified:false};
    } finally {
      if(toggle && toggle.getAttribute('aria-pressed')==='true') toggle.click();
      document.getElementById('dbgClose').click();
      if(descriptor) Object.defineProperty(navigator,'clipboard',descriptor);
      else delete navigator.clipboard;
    }
  });
  await record('F1553 actual cached forty-card Today scroll and map controls', async () => {
    const profile=A.chaseAcquisitionProfile(),scope=A.activeScope();
    const places=Array.from({length:40},(_,i)=>({
      locId:'LCHROMEBATCH'+i,locName:'Representative cached patch '+i,
      lat:47.75+i*.001,lng:-122.16,dist:1,score:1,rare:1,
      species:[{code:'coripl',name:'Common Ringed Plover',dateStr:A.todayStr(),subId:'SCHROMEBATCH'+i}]
    }));
    const merged=places.map(place=>({...place,code:'coripl',name:'Common Ringed Plover',kind:'Rarity',
      dateStr:A.todayStr(),state:'US-WA'}));
    const source={profile,t:Date.now(),cv:{merged}};
    const root=document.getElementById('destResults'),map=document.getElementById('destMap');
    const patch=window.BirdLogic.patchEvidence;
    let builds=0;
    window.BirdLogic.patchEvidence=function(rows,...args) {
      if(rows===merged) builds++;
      return patch(rows,...args);
    };
    try {
      A.seedChase(profile.slug,source);
      places.forEach(place=>A.seedEbirdCache('data/obs/'+place.locId+'/recent?back=3',[{
        speciesCode:'coripl',comName:'Common Ringed Plover',locId:place.locId,
        lat:place.lat,lng:place.lng,subnational1Code:'US-WA',obsDt:A.todayStr(),subId:'S'+place.locId
      }]));
      A.showSection('sec-destBtn',{load:false});
      const started=performance.now();
      A.renderDestinations(places,map,root,true,false,scope);
      const cardBuildMs=performance.now()-started;
      await A.hydrateLocSpecies(root,null,scope);
      await paint();
      const cards=[...root.querySelectorAll('[data-hsloc]')];
      check(cards.length===40 && builds===1,'cached owned cards must share one qualified whole-snapshot index');
      check(!root.querySelector('.patch-loading,.patch-load-error'),'all cached cards must settle');
      const rect=map.getBoundingClientRect(),zoom=map.querySelector('.leaflet-control-zoom-in');
      check(rect.width>0 && rect.height>0 && zoom,'the actual Leaflet map and zoom control must be visible');
      const pane=map.querySelector('.leaflet-marker-pane'),before=pane.innerHTML;
      zoom.click();await paint();
      check(pane.innerHTML!==before,'the actual zoom click must move marker geometry');
      cards.at(-1).scrollIntoView({block:'end'});await paint();
      const last=cards.at(-1).getBoundingClientRect();
      check(window.scrollY>0 && last.bottom<=window.innerHeight+1,'the last cached card must remain reachable by scrolling');
      const measurements={cards:cards.length,indexBuilds:builds,cardBuildMs,map:rect.toJSON(),
        lastCard:last.toJSON(),scrollY:window.scrollY,zoomResponded:true,nativeWhiteScreenVerified:false};
      window.scrollTo(0,0);await paint();
      return measurements;
    } finally {window.BirdLogic.patchEvidence=patch;}
  });
  return results;
}

module.exports = hotfixLayout;
