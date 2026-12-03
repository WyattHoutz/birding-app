'use strict';

module.exports = async function settingsLocationsLayout(scan, mutation) {
  const A=window.__app, out=[], saved=new Map(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]));
  const report=A.activeScope().parentSlug, county=A.getCountyView();
  const $=id=>document.getElementById(id);
  const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const check=(ok,message)=>{if(!ok)throw new Error('F1594 '+message);};
  async function until(predicate) {
    const deadline=performance.now()+5000;
    while(!predicate()) {check(performance.now()<deadline,'region checks must settle');await paint();}
  }
  try {
    A.cancelStalledWork();A.setActiveReport('lower48');A.setCountyView('');
    localStorage.setItem(A.homeKey('lat'),'47.75');
    localStorage.setItem(A.homeKey('lng'),'-122.16');
    localStorage.setItem(A.homeKey('place'),'Synthetic permanent base, Washington, United States');
    localStorage.setItem('ebird_temp_home_v1',JSON.stringify({
      lat:48.45,lng:-123.4,label:'Synthetic temporary base, British Columbia, Canada'
    }));
    for(const mode of ['closed','temp','home','active-home']) {
      let geometry={};
      try {
        if(mode==='active-home')localStorage.removeItem('ebird_temp_home_v1');
        A.openSavedLocationEditor(mode==='home' || mode==='active-home'?'home':'temp');
        if(mode==='closed') $('tempClearHomeBtn').click();
        if(mode==='active-home') $('clearHomeBtn').click();
        await until(()=>$('savedLocationWarnings').children.length>0);
        await paint();window.scrollTo(0,0);
        const before=JSON.stringify([A.getHome(),A.tempHome(),A.activeScope().cacheIdentity]);
        const cards=['home','tempHome'].map(prefix=>{
          const card=$(prefix+'SettingsBubble'), title=$(prefix+'SettingsTitle');
          const summary=$(prefix+'SavedSummary'), edit=$(prefix==='home'?'setHome':'setTempHome');
          const box=card.getBoundingClientRect(), heading=title.getBoundingClientRect();
          const value=summary.getBoundingClientRect(), action=edit.getBoundingClientRect();
          return {height:box.height,summaryBottom:value.bottom-box.top,headingHeight:heading.height,
            actionHeight:action.height,actionTop:action.top,headingTop:heading.top};
        });
        geometry={mode,cards,overviewHeight:$('settingsSavedLocations').getBoundingClientRect().height,
          noticeCount:$('savedLocationWarnings').children.length};
        if(mutation==='spacing') $('homeSettingsBubble').style.paddingTop='100px';
        if(mutation==='title-row') $('setHome').style.marginTop='100px';
        if(mutation==='action-overflow') {
          $('tempHomeRestore').style.width='150%';
          $('tempHomeRestore').style.maxWidth='none';
        }
        for(const prefix of ['home','tempHome']) {
          const card=$(prefix+'SettingsBubble'), box=card.getBoundingClientRect();
          const title=$(prefix+'SettingsTitle').getBoundingClientRect();
          const edit=$(prefix==='home'?'setHome':'setTempHome');
          if(!edit.hidden) {
            const action=edit.getBoundingClientRect();
            const heading=edit.closest('.saved-location-heading').getBoundingClientRect();
            check(Math.abs(action.top-title.top)<1 && Math.abs(action.right-heading.right)<1,
              'Set/Edit must sit in the upper right on the title row');
          }
          check(title.top-box.top<title.height,'headings must not have a spare line of top padding');
          for(const button of card.querySelectorAll('button')) {
            if(button.closest('[hidden]') || !button.getClientRects().length)continue;
            const rect=button.getBoundingClientRect(),range=document.createRange();
            range.selectNodeContents(button);
            check(rect.width>=44 && rect.height>=44 && rect.left>=box.left && rect.right<=box.right,
              'every visible action must remain touch-sized inside its card');
            check([...range.getClientRects()].every(text=>text.left>=rect.left-.5 && text.right<=rect.right+.5),
              'action text must wrap without clipping');
          }
          const heading=card.querySelector('.saved-location-heading');
          check(heading && heading.contains(edit),'short Set/Edit belongs with its named heading');
          const value=$(prefix+'SavedSummary'), link=value.querySelector('a');
          const point=prefix==='home'?A.getHome():A.tempHome();
          check(!value.closest('details') && (point?link && link.href:value.textContent==='Not set'),
            'saved Maps links or explicit Not set stay visible outside editors');
          if((mode==='home' || mode==='temp') && prefix===(mode==='home'?'home':'tempHome')) {
            const input=$(prefix+'Place').getBoundingClientRect();
            const row=$(prefix+'Place').closest('.saved-location-search').getBoundingClientRect();
            check(input.width>=Math.min(row.width,120*(parseFloat(getComputedStyle(document.documentElement)
              .getPropertyValue('--s'))||1))-1,'open address input retains useful width');
          }
        }
        const notices=$('savedLocationWarnings').querySelectorAll('[role="alert"]');
        check(!/Nearby searches use/.test($('settingsSavedLocations').textContent),
          'omit the redundant Nearby searches line; headings identify the active base');
        check(notices.length===1 && (mode==='active-home'?/Home is within/:/Home and Temp Home/)
          .test(notices[0].textContent)
          && /not mean/.test(notices[0].textContent),'one unavailable check must name both bases without claiming bad distance');
        if(mode==='active-home')check($('homeSettingsTitle').textContent==='Home (Active)'
          && $('setHome').textContent==='Edit' && $('tempHomeRestore').hidden,
          'active Home retains its title-row Edit and no obsolete restoration action');
        check(JSON.stringify([A.getHome(),A.tempHome(),A.activeScope().cacheIdentity])===before,
          'presentation must not change saved bases or selected region');
        out.push(Object.assign(scan('F1594 '+mode+' compact Settings'),{settingsLocationsGeometry:geometry}));
      } catch(error) {
        out.push({label:'F1594 '+mode+' compact Settings',settingsLocationsGeometry:geometry,fixtureError:error.message});
      }
    }
  } finally {
    for(const key of Object.keys(localStorage))if(!saved.has(key))localStorage.removeItem(key);
    for(const [key,value] of saved)localStorage.setItem(key,value);
    A.setActiveReport(report);A.setCountyView(county);A.showMenu();
  }
  return out;
};
