// Translation by: 抖音 小白科技杂物社 / BiliBili 小白151 / GitHub JackieZ123430
// https://github.com/JackieZ123430/idrive7-apps-cn
'use strict';
const mgu = require('./kit/mgu');

const sport=require('./sport');
const gauges=require('./kit/gauges');
const enet = require('./enet');
const { listSheet } = require('./kit/sheet');
const SPEED_IF='de.bmw.infotainment.vehicle.Vehicle2', ENGINE_IF='de.bmw.infotainment.vehicle.CDS';
const FRESH=3500, ENET_FRESH=1800, HOLD=30000;
function scaled(raw,bad,k,offset,min,max){
  if(!Number.isInteger(raw)||raw<0||raw>=bad)return null;
  const v=raw*k+offset;return v>=min&&v<=max?v:null;
}
const DEFAULT = ['boost','lambda','iat','rail','coolant','oil','rpm','throttle'];
const W=1600,H=520;
const BG='#000000', ORANGE='#ef5919', AMBER='#fcb76c', TEXT='#f5f6f7', MUTED='#a6aab1', TRACK='#202936';
function slot(ctx,i) {
  const k=ctx.settings.get('slot'+i);
  return Object.prototype.hasOwnProperty.call(enet.CHANNELS,k)?k:DEFAULT[i];
}
function valid(x) {return Number.isFinite(x);}
function number(key,value) {
  if(!valid(value))return '--';
  return value.toFixed(key==='lambda'?3:key==='boost'||key==='volt'?1:0);
}
function dialPoint(cx,cy,r,deg){
  const a=deg*Math.PI/180;return [cx+Math.sin(a)*r,cy-Math.cos(a)*r];
}
function render(ctx,state) {
  const cv=ctx.canvas(W,H).clear(BG);
  cv.text('NFS',26,35,32,ORANGE,{font:'bold'});
  cv.text('PERFORMANCE',94,34,23,TEXT,{font:'bold'});
  cv.text(state.status.slice(0,74),340,33,21,MUTED);
  cv.text(state.monitoring?'LIVE | READ ONLY':'READ ONLY',1570,33,19,MUTED,{align:'right'});
  cv.line(20,52,1580,52,1,TRACK);
  for(let i=0;i<8;i++){
    const key=slot(ctx,i),c=enet.CHANNELS[key],x=18+(i%4)*394,y=62+Math.floor(i/4)*228;
    const v=state.values[key],stale=state.stale[key],p=state.peaks[key],cx=x+189,cy=y+99;
    const accent=stale?MUTED:ORANGE,center={align:'center'};
    cv.arc(cx,cy,94,96,-132,132,'#a8b6c4');
    cv.arc(cx,cy,75,90,-132,132,TRACK);
    cv.arc(cx,cy,84,90,-132,132,'#455566');
    if(stale||!valid(v))gauges.smooth('nfs/'+i+'/'+key,null);
    if(valid(v)){
      const low=state.internal&&key==='boost'?0:c.min;
      const high=state.internal&&key==='boost'?35:c.max;
      const shown=stale?v:gauges.smooth('nfs/'+i+'/'+key,v);
      const a=-132+264*Math.max(0,Math.min(1,(shown-low)/(high-low)));
      if(a>-131.9)cv.arc(cx,cy,75,90,-132,a,accent);
      const t=dialPoint(cx,cy,71,a),u=dialPoint(cx,cy,100,a);
      cv.line(t[0],t[1],u[0],u[1],4,TEXT);
    }
    for(let j=0;j<=20;j++){
      const a=-132+j*13.2,t=dialPoint(cx,cy,j%5?83:75,a),u=dialPoint(cx,cy,91,a);
      cv.line(t[0],t[1],u[0],u[1],2,BG);
    }
    cv.text(number(key,v),cx,cy+7,50,stale?AMBER:TEXT,{align:'center',font:'num'});
    cv.text(c.unit,cx,cy+36,20,MUTED,center);
    cv.text(number(key,p&&p.min),cx-64,cy+84,22,TEXT,center);
    cv.text(number(key,p&&p.max),cx+64,cy+84,22,TEXT,center);
    const label=({boost:state.internal?(state.fes?'Turbo PSI (FES)':'Turbo PSI (DME)'):'Boost (MAP)',lambda:'Lambda B1S1',iat:'Intake air',rail:'Fuel rail',coolant:'Coolant',oil:'Oil temp',rpm:'Engine RPM',throttle:'Throttle',map:'MAP',baro:'Barometer',speed:'Speed',volt:'ECU voltage'})[key]||c.label;
    cv.text(label,cx,cy+111,23,TEXT,{align:'center',font:'bold'});
    if(stale||!valid(v))cv.text(stale?'STALE '+stale+'s':state.unavailable[key]?'UNSUPPORTED':(state.internal&&key==='boost'&&(state.baroError||state.chargeError))||state.waiting||'NO DATA',cx,cy-36,16,AMBER,center);
  }
  return ctx.ui.image('MAIN_GFX',cv);
}
mgu.run({
  async start(ctx) {
    const stats=require('./telemetry').session();
    ctx.sessionReport=stats;
    const state={values:{},stale:{},peaks:{},history:{},unavailable:{},status:'Ready. Confirm adapter IP; press Start while parked.',monitoring:false};
    let active=false, busy=false, blocked=false, token=null,next=0,visible=true;
    let dme=null,displayLoop=null,lastDraw=0;
    let session=null,wanted=true,last={},restartAt=0;
    function disconnect(s){
      if(token){token.stopped=true;if(token.close)token.close();}
      if(s&&s.link.client){s.link.client.close();s.link.client=null;}
    }
    // Coalesce samples that arrive in one burst. Don't lose a refresh between frames.
    let drawTimer=null;
    function wakeDisplay(){
      if(!displayLoop||!displayLoop.kick||drawTimer!==null||!active||!visible)return;
      drawTimer=setTimeout(()=>{
        drawTimer=null;
        if(active&&visible&&!blocked)displayLoop.kick();
      },Math.max(0,50-(Date.now()-lastDraw)));
    }
    function measurement(s,key,value){
      if(key!=='speed'&&valid(value)&&state.internal)stats.sample(key==='boost'?'FES':key);
      s.native[key]={value,at:Date.now()};
      if(key!=='speed'&&valid(value))wakeDisplay();
    }
    function current(s,key){
      const x=s&&s.native[key],age=x?Date.now()-x.at:Infinity;
      return x&&age>=0&&age<=(key==='boost'?sport.freshMs:FRESH)&&valid(x.value)?x.value:null;
    }
    function safe(s){return s===session&&active&&!blocked&&visible&&s.speedWatch&&s.speedWatch.available===true&&valid(current(s,'speed'));}
    function subscribe(s,iface,handlers,kind){
      ctx.signals.watch(iface,'1',handlers,ctx.log,kind==='fes'?undefined:{pollMs:kind==='units'?10000:400}).then(w=>{
        if(s!==session||!active){if(w.shutdown)w.shutdown();return;}
        s.watches.push(w);if(kind==='speed'){s.speedWatch=w;if(w.error)retrySpeed();}
      }).catch(e=>{if(s===session&&active&&kind==='speed')retrySpeed();});
    }
    function retrySpeed(){
      restartAt=Date.now()+1500;
      stop('Waiting for BMW speed signal');
    }
    function stop(msg) {
      for(let i=0;i<8;i++)gauges.smooth('nfs/'+i+'/'+slot(ctx,i),null);
      clearTimeout(drawTimer);drawTimer=null;
      if(dme)dme.stop();
      disconnect(session);
      active=false;
      if(session){const old=session;session=null;old.watches.forEach(w=>{if(w.shutdown)w.shutdown();});}
      state.waiting=wanted?'WAIT BMW':'STOPPED';
      state.values={};state.stale={}; state.monitoring=false; // stale values never appear as live
      state.status=msg||'Stopped. Peaks retained.';
    }
    function pauseForSpeed(){
      disconnect(session);state.waiting='WAIT BMW';
      if(session){
        session.diagnostic={};
        session.sport.reset();delete session.native.boost;
        for(const key of selected())showLast(session,key,Date.now());
      }
      state.monitoring=false;state.status='Waiting for BMW speed signal';
    }
    function reset(){last={};state.history={};state.peaks={};state.values={};state.stale={};state.unavailable={};}
    function begin(){
      if(active)return;
      if(busy||blocked||!visible)return;
      active=true;next=0;state.waiting='WAIT BMW';state.unavailable={};
      const s=session={last,link:{},native:{},diagnostic:{},rejected:{},watches:[],speedWatch:null,started:Date.now(),mode:null,reason:'',delayed:{},retryAt:0,retries:0,lastSample:0};
      state.internal=ctx.settings.get('source')==='dme';
      s.preference=state.internal?(ctx.settings.get('boostSource')||'auto'):'dme';
      state.fes=state.internal&&s.preference==='fes';
      s.sport=sport.tracker();
      if(state.internal){
        s.mode='dme';state.baroError=state.chargeError=null;
        if(!dme)dme=require('./dme').create(ctx,null,stats);
        dme.start(()=>safe(s),()=>selected().filter(k=>k!=='speed'&&!(k==='boost'&&s.preference==='fes')&&!valid(current(s,k))),
          (key,value)=>record(s,key,{value}),
          (key,error)=>{if(session===s)state[key+'Error']=error;});
      }
      state.status='Checking BMW vehicle speed...';
      if(!ctx.signals||!ctx.signals.watch){retrySpeed();return;}
      subscribe(s,SPEED_IF,{statusCarSpeed2:v=>{
        if(s!==session)return;
        const kmh=scaled(v&&v.speedVehicleCentreOfGravity,65535,0.015625,0,0,400);
        measurement(s,'speed',kmh);
        if(kmh===null)pauseForSpeed();
      }},'speed');
      subscribe(s,ENGINE_IF,{
        statusEngineSpeed2:v=>{if(s===session)measurement(s,'rpm',scaled(v&&v.actualValueRPMEngineCrankshaft,65535,0.25,0,0,12000));},
        statusEngineTemperature:v=>{if(s===session){
          measurement(s,'coolant',scaled(v&&v.temperatureEngineDrive,255,1,-48,-48,200));
          measurement(s,'oil',scaled(v&&v.temperatureEngineOilDrive,255,1,-48,-48,200));
        }}
      },'engine');
      if(state.internal&&s.preference!=='dme'){
        subscribe(s,'de.bmw.infotainment.vehicle.Vehicle',{statusNewCurrentUnitsStatusExt:v=>{
          if(s!==session)return;
          if(s.sport.setUnit(v&&v.unitOfMeasurementAirPressure))delete s.native.boost;
        }},'units');
        subscribe(s,'de.bmw.infotainment.drivingexcitement.FES',{statusSwitchDriveDynamicSport2:v=>{
          if(s!==session||!safe(s))return;
          const psi=s.sport.sample(v&&v.displayBoostPressure,Date.now());
          if(!valid(psi)){delete s.native.boost;return;}
          if(!valid(current(s,'boost')))delete s.diagnostic.boost;
          measurement(s,'boost',psi);
          if(selected().includes('boost'))peak('boost',psi);
        }},'fes');
      }
    }
    ctx.ui.onClick('BTN_START',()=>{
      if(blocked)return;
      wanted=!wanted;
      if(!wanted)stop();
      else{reset();restartAt=0;begin();}
    });
    ctx.ui.onClick('BTN_CLEAR',()=>{if(session&&current(session,'speed')!==0)return;state.peaks={};state.history={};});
    const monitor=ctx.monitor=require('./kit/monitor')(ctx);
    visible=monitor.active;
    monitor.onChange(on=>{
      visible=on;
      if(!on&&wanted)stop('Paused while inactive');
      if(on)restartAt=0;
    });
    if(ctx.onPanic)ctx.onPanic(on=>{blocked=on;if(on){wanted=false;stop('Stop all is active.');}});
    if(ctx.settings.onChange)ctx.settings.onChange(k=>{if(k==='host'||k==='source'||k==='boostSource'){stop('Adapter changed');reset();restartAt=0;}});
    if(ctx.onTap)ctx.onTap((x,y)=>{
      if(!session||!safe(session)||current(session,'speed')!==0)return;
      if(x<18||x>=1594||y<62||y>=518)return;
      const i=Math.floor((x-18)/394)+4*Math.floor((y-62)/228);
      const row=ctx.settings.schema && ctx.settings.schema.find(s=>s.key==='slot'+i);
      if(i<0||i>7||!row)return;
      if(ctx.sheet){
        const sh=listSheet(ctx.settings,'Gauge '+(i+1));
        sh.open=row;sh.sub=Math.max(0,row.options.findIndex(o=>o[0]===slot(ctx,i)));
        const choose=sh.choose.bind(sh);sh.choose=()=>{choose();return 'close';};
        sh.back=()=> 'close';
        if(ctx.sheet(sh))return;
      }
      if(ctx.ui.open)ctx.ui.open('SETTINGS');
    });
    function selected(){return Array.from(new Set(DEFAULT.map((_,i)=>slot(ctx,i))));}
    function delayKey(s,key){
      const old=s.delayed[key],count=old?old.count+1:1;
      s.delayed[key]={count,until:Date.now()+Math.min(6000,1200*count)};
    }
    function delayed(s,key,now){
      const d=s.delayed[key];return !!(d&&now<d.until);
    }
    function record(s,key,r){
      if(s!==session||!safe(s)||key==='probe')return;
      if(key==='boost'&&valid(current(s,'boost')))return;
      const value=r&&r.value;
      if(state.internal&&valid(value))stats.sample(key==='boost'?'DME':key);
      if(valid(value)){s.diagnostic[key]={value,at:Date.now()};delete s.rejected[key];delete s.delayed[key];
        if(state.internal&&key==='boost')peak(key,value);
        if(state.internal)wakeDisplay();
      }
      else if(r&&r.error){
        // A definitive rejection is not retried; temporary failure is isolated.
        if([0x11,0x12,0x31].indexOf(r.nrc)>=0){
          s.rejected[key]=r.error;delete s.diagnostic[key];
        }else delayKey(s,key);
        s.reason=r.error;
      }
    }
    function showLast(s,key,now){
      const last=s.last[key],age=last?now-last.at:Infinity;
      state.values[key]=null;delete state.stale[key];
      if(last&&age>=0&&age<=HOLD&&!s.rejected[key]){
        state.values[key]=last.value;state.stale[key]=Math.max(1,Math.ceil(age/1000));
      }
    }
    function peak(key,v){
      const p=state.peaks[key];
      state.peaks[key]=p?{min:Math.min(v,p.min),max:Math.max(v,p.max)}:{min:v,max:v};
    }
    function refresh(s){
      const now=Date.now(), keys=selected();let nativeCount=0,adapterCount=0;
      state.monitoring=false;
      const sample=now-s.lastSample>=200;
      for(const key of keys){
        const local=current(s,key), r=s.diagnostic[key];
        if(key==='boost'&&state.internal){
          const useSport=valid(local)||s.preference==='fes';
          if(useSport!==state.fes)DEFAULT.forEach((_,i)=>gauges.smooth('nfs/'+i+'/boost',null));
          state.fes=useSport;
        }
        let v=null;delete state.stale[key];
        if(valid(local)){v=local;nativeCount++;}
        else if(r&&valid(r.value)&&now-r.at<=HOLD&&!s.rejected[key]){
          v=r.value;const age=now-r.at;
          if(age>ENET_FRESH||s.retries>0||delayed(s,key,now)||(key==='boost'&&(delayed(s,'map',now)||delayed(s,'baro',now))))state.stale[key]=Math.max(1,Math.ceil(age/1000));
          else adapterCount++;
        }
        if(valid(v)){
          s.last[key]=valid(local)?s.native[key]:r;
          state.values[key]=v;
        }else{
          showLast(s,key,now);v=state.values[key];
        }
        state.unavailable[key]=!!s.rejected[key]&&!valid(v);
        if(sample){
        const h=state.history[key]||(state.history[key]=[]);h.push(v);if(h.length>40)h.shift();}
        if(!valid(v)||state.stale[key])continue;
        peak(key,v);
      }
      state.waiting=s.retries?'RETRY ENET':s.mode?'WAIT DATA':'CHECK ENET';
      state.monitoring=nativeCount+adapterCount>0;
      if(sample)s.lastSample=now;
      const transport=state.internal?'Internal':s.mode==='obd'?'OBD 01':s.mode==='uds'?'UDS':'Checking';
      state.status='BMW '+nativeCount+(state.internal?' | DME ':' | ENET ')+adapterCount+' | '+transport+(s.reason?' | '+s.reason:'');
    }
    async function poll(){
      busy=true;token={stopped:false,close:null};
      const mine=token, s=session;
      try {
        if(!safe(s)){pauseForSpeed();return;}
        mine.link=s.link;mine.guard=()=>safe(s);
        const host=ctx.settings.get('host')||'192.168.4.1';
        const keys=selected();
        const now=Date.now();
        // Start after a failed channel so a slow PID cannot starve later ones.
        const offset=keys.indexOf(s.resumeKey);
        if(offset>=0)keys.push(...keys.splice(0,offset+1));
        const requested=keys.filter(k=>k!=='speed'&&!valid(current(s,k))&&!s.rejected[k]&&!delayed(s,k,now)&&!(k==='boost'&&(s.rejected.map||s.rejected.baro||delayed(s,'map',now)||delayed(s,'baro',now))));
        if(!requested.length){next=Date.now()+250;return;}
        if(!s.mode){
          // Standard supported-PID query; not a manufacturer-specific address scan.
          mine.mode='obd';
          const p=await enet.snapshot(host,6801,['probe'],mine);
          if(mine.stopped||!safe(s))return;
          if(p.error){
            s.reason=p.error;s.retries++;s.retryAt=Date.now()+Math.min(6000,500*s.retries);
            if(p.failedKey==='probe'&&s.retries>=2){s.mode='uds';s.retries=0;s.reason='OBD probe timed out; trying read-only UDS';}
            return;
          }
          s.retries=0;s.mode=p.probe&&valid(p.probe.value)&&p.probe.value!==0?'obd':'uds';
          s.reason=s.mode==='obd'?'Mode 01 available':'Mode 01 unavailable';
          // If the support bitmap is available, skip PIDs explicitly excluded in its first page.
          if(s.mode==='obd'){
            const bits=p.probe.value>>>0;
            for(const k of Object.keys(enet.CHANNELS)){
              const pid=enet.CHANNELS[k].pid;
              if(pid>=1&&pid<=32&&!(bits&(1<<(32-pid))))s.rejected[k]='PID not supported';
            }
            if(s.rejected.map||s.rejected.baro)s.rejected.boost='MAP/baro unsupported';
          }
          for(let i=requested.length-1;i>=0;i--)if(s.rejected[requested[i]])requested.splice(i,1);
          if(!requested.length||!safe(s))return;
        }
        const delivered={};
        mine.mode=s.mode;mine.onSample=(k,r)=>{if(mine.stopped)return;delivered[k]=true;record(s,k,r);};
        const out=await enet.snapshot(host,6801,requested,mine);
        if(mine.stopped||!active||s!==session)return;
        if(!safe(s)){pauseForSpeed();return;}
        for(const k of Object.keys(out))if(k!=='error'&&k!=='failedKey'&&!delivered[k])record(s,k,out[k]);
        if(s.rejected.map||s.rejected.baro){s.rejected.boost='MAP/baro unsupported';delete s.diagnostic.boost;}
        if(out.error){
          if(out.failedKey){s.resumeKey=['map','baro'].includes(out.failedKey)?'boost':out.failedKey;delayKey(s,out.failedKey);s.reason=out.failedKey+': '+out.error;s.retries=0;s.retryAt=Date.now()+100;}
          else{s.reason=out.error;s.retries++;s.retryAt=Date.now()+Math.min(6000,500*s.retries);}
        }else{s.retries=0;s.retryAt=0;s.resumeKey=null;}
        if(!out.error&&requested.every(k=>s.rejected[k]))s.reason=s.rejected[requested[0]]||'Selected PIDs unsupported';
        else if(!out.error&&requested.some(k=>out[k]&&valid(out[k].value)))s.reason='';
      }catch(e){
        if(s===session&&active&&!mine.stopped){s.reason=String(e.message||e);s.retries++;s.retryAt=Date.now()+Math.min(6000,500*s.retries);}
      }
      finally{busy=false;if(token===mine)token=null;}
    }
    displayLoop=ctx.loop('MAIN',10,()=>{
      if(!active&&wanted&&!blocked&&visible&&!busy&&Date.now()>=restartAt)begin();
      if(!active&&wanted&&visible)for(const key of selected())showLast({last,rejected:{}},key,Date.now());
      if(active&&session&&!safe(session)){
        const s=session;
        pauseForSpeed();
        if(Date.now()-s.started>8000){
          stop('Refreshing BMW speed subscription');
          if(!busy){begin();pauseForSpeed();}
        }
      }
      if(active&&safe(session)){
        session.started=Date.now();
        refresh(session);
        if(!state.internal&&!busy&&Date.now()>=next&&Date.now()>=session.retryAt)poll();
      }
      clearTimeout(drawTimer);drawTimer=null;lastDraw=Date.now();
      return render(ctx,state);
    });
  }
});
