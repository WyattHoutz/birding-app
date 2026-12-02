'use strict';

module.exports = async function submenuBrandLayout(scan) {
  const A=window.__app, out=[], bar=document.getElementById('navbar');
  const button=document.getElementById('navMain'), image=button.querySelector('img');
  const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const check=(ok,message)=>{if(!ok)throw new Error('F1583 '+message);};
  A.cancelStalledWork();
  for(const id of ['sec-surgeBtn','sec-rankBtn','settingsPanel']) {
    A.showSection(id,{load:false});
    await paint();
    const saved=image.getAttribute('style');
    let control, measured;
    try {
      image.style.width='26px';image.style.height='26px';
      control={bar:bar.getBoundingClientRect().height,image:image.getBoundingClientRect().width};
      function restore() {
        if(saved==null)image.removeAttribute('style');else image.setAttribute('style',saved);
      }
      function verify() {
        const bounds=bar.getBoundingClientRect(), target=button.getBoundingClientRect();
        const photo=image.getBoundingClientRect();
        check(photo.width>control.image && photo.height>control.image,'bird photo was not enlarged');
        check(Math.abs(bounds.height-control.bar)<=.5,'enlarging the photo increased navbar height');
        check(target.width>=44 && target.height>=44 && photo.left>=target.left-.5
          && photo.right<=target.right+.5 && photo.top>=target.top-.5
          && photo.bottom<=target.bottom+.5,'bird photo must fit the existing touch target');
        return {barHeight:bounds.height,controlBarHeight:control.bar,
          photoWidth:photo.width,controlPhotoWidth:control.image,targetWidth:target.width};
      }
      restore();
      measured=verify();
      for(const size of [control.image,control.bar+20]) {
        image.style.width=size+'px';image.style.height=size+'px';
        let killed=false;
        try {verify();}catch(error){killed=/not enlarged|increased navbar height/.test(error.message);}
        restore();
        check(killed,'small/oversized photo mutation survived');
      }
      verify();
      const result=scan('F1583 larger submenu bird: '+id);
      result.submenuBrand=Object.assign(measured,{mutationsKilled:2});
      out.push(result);
      button.click();
      check(!document.getElementById('menuPanel').hidden && bar.hidden,
        'bird button must still return to the main menu');
    } finally {
      if(saved==null)image.removeAttribute('style');else image.setAttribute('style',saved);
    }
  }
  return out;
};
