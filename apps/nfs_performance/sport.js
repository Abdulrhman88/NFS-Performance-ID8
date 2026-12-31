'use strict';
// Sport display samples use the pressure unit configured on the head unit.
const units = {1:'BAR',2:'KPA',3:'PSI',BAR:'BAR',KPA:'KPA',PSI:'PSI'};
const freshMs=900;
function tracker(){
  let unit=null,first=null,trusted=false,last=null;
  function reset(){first=null;trusted=false;last=null;}
  function setUnit(code){
    const next=Object.prototype.hasOwnProperty.call(units,code)?units[code]:null;
    if(next!==unit){unit=next;reset();return true;}
    return false;
  }
  function sample(raw,now){
    if(!unit||!Number.isInteger(raw)||raw<0||raw>=255){reset();return null;}
    if(last!==null&&(now<last||now-last>freshMs))reset();
    last=now;
    const psi=unit==='PSI'?raw/10:raw*0.1450377377;
    if(first===null)first=psi;
    if(Math.abs(psi-first)>=0.435)trusted=true;
    return trusted?psi:null;
  }
  return {setUnit,sample,reset};
}
module.exports={tracker,freshMs};
