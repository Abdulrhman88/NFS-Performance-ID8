'use strict';
// RAM only. Keep a compact report even if the normal rotating app log is full.
function session(){
  let rows,start,samples;
  function clear(){rows=Object.create(null);samples=Object.create(null);start=Date.now();}
  clear();
  function note(key,reason,ms){
    const x=rows[key]||(rows[key]={ok:0,fail:0,worst:0,reason:''});
    if(reason){
      x.fail++;
      const code=/NRC [0-9a-f]+|no reply|invalid sensor A|short|range|busy|refused|timeout|layout|unsupported/i.exec(reason);
      x.reason=code?code[0]:'other';
    }else x.ok++;
    x.worst=Math.max(x.worst,ms);
  }
  function sample(key){
    const now=Date.now(),a=samples[key]||(samples[key]={n:0,first:now,last:now,max:0});
    a.max=Math.max(a.max,now-a.last);a.last=now;a.n++;
  }
  function text(){
    return ['BMW internal since '+new Date(start).toISOString(),'key ok fail max_ms last_error'].concat(
      Object.keys(rows).map(k=>{const x=rows[k];return [k,x.ok,x.fail,x.worst,x.reason].join(' ');})
    ).concat(['signal count avg_gap_ms max_gap_ms'],Object.keys(samples).map(k=>{
      const a=samples[k];return [k,a.n,a.n>1?Math.round((a.last-a.first)/(a.n-1)):'-',a.max].join(' ');
    })).join('\n');
  }
  return {note,clear,text,sample};
}
// Same F4xx quantities as the individual fallback reads. Only accept complete ordered replies.
const ids=[0x4205,0x4201,0xf434,0xf423,0xf411,0xf40f];
const secondaryIds=ids.slice(2);
function decode(b,secondary){
  const expected=secondary?secondaryIds:ids;
  if(!b||b[0]!==0x62)return null;
  let pos=1;
  const raw=[];
  for(const id of expected){
    const size=id===0xf434?4:id===0xf411||id===0xf40f?1:2;
    if(b.length<pos+2+size||b[pos]*256+b[pos+1]!==id)return null;
    pos+=2;
    raw.push(size===1?b[pos]:b[pos]*256+b[pos+1]);pos+=size;
  }
  if(pos!==b.length)return null;
  if(secondary){
    const [l,r,t,i]=raw;
    if(r>6000||i>240)return null;
    return {lambda:l/32768,rail:r/10,throttle:t*100/255,iat:i-40};
  }
  const [p,a,l,r,t,i]=raw;
  if(p<2560||p===65535||a<12800||a>29440||r>6000||i>240)return null;
  return {charge:p/128,baro:a/256,lambda:l/32768,rail:r/10,throttle:t*100/255,iat:i-40};
}
module.exports={ids,secondaryIds,decode,session};
