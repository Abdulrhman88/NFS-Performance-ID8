'use strict';
// Local experiment. BMW measured channels, never labelled as MHD streams.
const {ReadOnlyDiag}=require('./kit/readonly-diag');
const {DidReader}=require('./kit/dids');
const batch=require('./telemetry');
const defs={
  charge:{obd:'70'},
  baro:{obd:'33',min:50,max:115},map:{obd:'0B',min:1,max:255},
  iat:{obd:'0F',offset:-40,max:200},coolant:{obd:'05',offset:-40,max:200},
  oil:{obd:'5C',offset:-40,max:200},rpm:{obd:'0C',bytes:2,factor:0.25,max:12000},
  rail:{obd:'23',bytes:2,factor:0.1,max:600},lambda:{obd:'34',bytes:2,factor:1/32768},
  throttle:{obd:'11',factor:100/255},volt:{obd:'42',bytes:2,factor:0.001,max:32}
};
// DME8FF_R reference, pressure before throttle and ambient, converted to kPa.
const alternative={
  charge:{did:'4205',bytes:2,factor:1/128,min:20,max:511.99},
  baro:{did:'4201',bytes:2,factor:1/256,min:50,max:115}
};
// Same OBD channel and units over UDS. No target or estimated values.
for(const key of ['iat','throttle','lambda','rail']){
  const cfg=Object.assign({},defs[key]);
  cfg.did='F4'+cfg.obd;delete cfg.obd;
  alternative[key]=cfg;
}
const intervals={charge:80,baro:10000,iat:750,oil:750,coolant:750,volt:1000};
// PID 70 sensor A: data byte A flags, B/C commanded, D/E measured.
function measuredKpa(reply){
  if(!reply||reply.length<7||reply[0]!==0x41||reply[1]!==0x70||!(reply[2]&2))return null;
  const kpa=(reply[5]*256+reply[6])/32;
  return kpa>=20&&kpa<=600?kpa:null;
}
function turboPsi(kpa,ambient){
  if(!Number.isFinite(kpa)||!Number.isFinite(ambient)||ambient<50||ambient>115)return null;
  return Math.max(0,(kpa-ambient)*0.1450377377);
}
function create(ctx,link,stats){
  const note=stats?stats.note:()=>{};
  link=link||new ReadOnlyDiag(ctx.signals,ctx.log,{liveReads:true,monitor:ctx.monitor});
  const reader=new DidReader(link,{ecu:18});
  let generation=0,timer=null,wakeAt=0;
  const ready=link.init().catch(e=>ctx.log.warn(String(e)));
  function stop(){generation++;clearTimeout(timer);link.cancel();}
  function start(allowed,keys,emit,report){
    stop();
    const gen=generation,due={},seen={},failed={};
    let baro=null,previous=null;
    const seenGood={},useDid={},triedOther={},misses={};
    let nextSecondary=0,slowUntil=0;
    let busyDelay=0,batchAt=0,batchFailures=0,success=false;
    const valid=()=>generation===gen&&allowed();
    function again(ms){if(generation===gen)timer=setTimeout(step,ms);}
    async function step(){
      try{
        if(!valid()){baro=null;delete due.baro;return again(100);}
        if(!link.available||link.parked)return again(500);
        const now=Date.now();
        if(link.silent(18)){
          if(now<wakeAt)return again(500);
          link.wake(18);wakeAt=now+10000;
        }
        // Plan at the next permitted dispatch. The link still enforces its full gap.
        const dispatch=Math.max(now,link.next||0);
        const list=keys(),boost=list.includes('boost');
        // One queued read for the five diagnostic dials. Fall back on any mismatch.
        const secondary=link.readMany&&
          ['lambda','rail','throttle','iat'].every(k=>list.includes(k));
        if(secondary&&boost&&list.length===5&&dispatch>=batchAt){
          let raw,why='';
          try{raw=await link.readMany(18,batch.ids,350);}
          catch(e){why=String(e.message||e);}
          if(!valid())return again(100);
          const end=Date.now(),v=batch.decode(raw);
          if(v){
            note('group','',end-dispatch);
            if(!success)ctx.log.warn('DME group active');
            success=true;batchFailures=0;
            baro={value:v.baro,at:end};
            if(report){report('charge',null);report('baro',null);}
            for(const k of Object.keys(v)){
              seen[k]=end;due[k]=end+(intervals[k]||120);
              misses[k]=failed[k]=0;triedOther[k]=false;
              if(k!=='charge')emit(k,v[k]);
            }
            emit('boost',turboPsi(v.charge,v.baro));
            return again(Math.max(25,100-(end-dispatch)));
          }
          why=why||(!raw?'no reply':raw[0]===127?'NRC '+raw[2].toString(16):'layout');
          note('group',why,end-dispatch);
          ctx.log.warn('DME group fallback '+why);
          batchFailures++;
          if(success&&batchFailures===1&&!/^NRC|layout/.test(why))return again(150);
          success=false;
          batchAt=end+(/NRC (11|12|31)|layout/.test(why)?Infinity:30000);
          for(const k of Object.keys(due))delete due[k];
          return again(50);
        }
        const requests=Array.from(new Set((boost?['baro','charge']:[]).concat(list))).filter(k=>
          Object.prototype.hasOwnProperty.call(defs,k)&&(!due[k]||due[k]<=dispatch)&&
          (k!=='charge'||(baro&&now-baro.at<15000)));
        requests.sort((a,b)=>(seen[a]||0)-(seen[b]||0));
        if(!requests.length)return again(boost&&baro&&due.charge>now?Math.min(25,due.charge-now):25);
        // Alternate pressure with the oldest waiting channel, even on slow links.
        const i=requests.indexOf('charge');
        if(dispatch>=slowUntil&&i>=0&&requests.length>1&&!triedOther.charge&&!failed.charge){
          requests.splice(i,1);
          if(previous==='charge')requests.push('charge');
          else requests.unshift('charge');
        }
        const key=requests[0],pressure=key==='charge'||key==='baro',cfg=useDid[key]?alternative[key]:defs[key];
        // Try the four standard channels separately from BMW pressure identifiers.
        // One shared queue, no extra concurrent requests. Keep the singles as fallback.
        if(secondary&&['lambda','rail','throttle','iat'].includes(key)&&dispatch>=nextSecondary){
          let raw,reason='';
          try{raw=await link.readMany(18,batch.secondaryIds,350);}
          catch(e){reason=String(e.message||e);}
          if(!valid())return again(100);
          const end=Date.now(),values=batch.decode(raw,true);
          if(values){
            note('secondary','',end-dispatch);
            for(const name of Object.keys(values)){
              seen[name]=end;due[name]=boost?end+(intervals[name]||120):dispatch+100;
              misses[name]=failed[name]=0;triedOther[name]=false;
              emit(name,values[name]);
            }
            previous='secondary';
            return again(0);
          }
          reason=reason||(!raw?'no reply':raw[0]===127?'NRC '+raw[2].toString(16):'layout');
          note('secondary',reason,end-dispatch);
          nextSecondary=/NRC (11|12|31)|layout/.test(reason)?Infinity:end+30000;
          return again(0);
        }
        previous=key;
        let value=null,why='';
        try{
          if(key==='charge'&&!useDid[key]){
            const raw=await link.physical(18,1,[0x70],350,
              u=>(u[0]===0x41&&u[1]===0x70)||(u[0]===0x7f&&u[1]===1));
            value=measuredKpa(raw);
            if(value===null)why=!raw?'no reply':raw[0]===127?'NRC '+raw[2].toString(16):'invalid sensor A';
          }else{
            value=await reader.read(Object.assign({timeoutMs:350},cfg));
            why=reader.raws[reader.key(cfg)].why;
          }
        }catch(e){why=String(e.message||e);}

        if(!valid())return again(100);
        const t=Date.now();seen[key]=t;
        // On slow links serve the oldest eligible signal before repeating boost.
        if(t-dispatch>=150)slowUntil=t+3000;
        note(key+'/'+(cfg.did||cfg.obd),Number.isFinite(value)?'':why||'invalid',t-dispatch);
        if(!Number.isFinite(value)){
          const busy=/BUSY|TEMPORARILY_NOT_ACCEPTED|NRC 21/i.test(why);
          const name=cfg.did||cfg.obd;
          ctx.log.warn('DME '+key+' '+name+' '+why+' '+(t-dispatch)+'ms');
          if(report&&pressure)report(key,busy?'BUSY':key==='baro'?'NO BARO':'NO PSI');
          if(busy){
            busyDelay=Math.min(1000,busyDelay+100);
            due[key]=t+busyDelay;
            return again(busyDelay);
          }
          misses[key]=(misses[key]||0)+1;
          const unsupported=/NRC (11|12|31)\b/i.test(why);
          if(alternative[key]&&!triedOther[key]&&((pressure&&!seenGood[key])||unsupported||misses[key]>=2)){
            misses[key]=0;
            useDid[key]=!useDid[key];triedOther[key]=true;
            due[key]=t+100;
          }else{
            failed[key]=(failed[key]||0)+1;
            // A single lost sample must not force a two-second pressure outage.
            due[key]=t+Math.min(6000,150*Math.pow(2,Math.min(6,failed[key]-1)));
            triedOther[key]=false;
            if(!pressure&&failed[key]>=3&&unsupported)due[key]=t+30000;
          }
        }else{
          if(misses[key]||triedOther[key]||failed[key])
            ctx.log.warn('DME recovered '+key+' '+(cfg.did||cfg.obd)+' '+(t-dispatch)+'ms');
          seenGood[key]=true;misses[key]=0;busyDelay=0;triedOther[key]=false;
          if(pressure&&report)report(key,null);
          failed[key]=0;due[key]=(key==='charge'?dispatch:t)+(intervals[key]||120);
          if(key==='baro')baro={value,at:t};
          if(key==='charge'){
            if(baro&&t-baro.at<15000)emit('boost',turboPsi(value,baro.value));
          }else emit(key,value);
        }
        again(0);
      }catch(e){ctx.log.warn(String(e));again(500);}
    }
    ready.then(()=>again(0));
  }
  return {start,stop};
}
module.exports={create,measuredKpa,turboPsi};
