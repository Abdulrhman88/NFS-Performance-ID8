'use strict';
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const enet = require('./enet');
const { listSheet } = require('./kit/sheet');
const SPEED_IF='de.bmw.infotainment.vehicle.Vehicle2', ENGINE_IF='de.bmw.infotainment.vehicle.CDS';
const FRESH=3500, TEST_MS=300000, ENET_FRESH=5000;
function scaled(raw,bad,k,offset,min,max){
  if(!Number.isInteger(raw)||raw<0||raw>=bad)return null;
  const v=raw*k+offset;return v>=min&&v<=max?v:null;
}
const DEFAULT = ['boost','lambda','iat','rail','coolant','oil','rpm','throttle'];
const W=1600,H=520;
const BG='#0b111b', TILE='#131f2c', CYAN='#56cbe8', AMBER='#ffc16e', TEXT='#f0f5fc', MUTED='#a0b1c5', TRACK='#304253';
function slot(ctx,i) {
  const k=ctx.settings.get('slot'+i);
  return Object.prototype.hasOwnProperty.call(enet.CHANNELS,k)?k:DEFAULT[i];
}
function valid(x) {return Number.isFinite(x);}
function number(key,value) {
  if(!valid(value))return '--';
  return value.toFixed(key==='lambda'?3:key==='boost'||key==='volt'?1:0);
}
function render(ctx,state) {
  const cv=ctx.canvas(W,H).clear(BG);
  const t=ctx.theme();
  G.frame(cv,t,['NFS Performance'],0,[]);
  cv.text(state.status.slice(0,100),32,62,23,MUTED);
  cv.text(state.remaining===null?'PARKED | NO LOG':'PARKED | '+state.remaining+'s',1568,62,20,AMBER,{align:'right'});
  for(let i=0;i<8;i++){
    const key=slot(ctx,i), c=enet.CHANNELS[key], x=18+(i%4)*394,y=78+Math.floor(i/4)*216,w=380,h=202;
    const v=state.values[key], p=state.peaks[key], history=state.history[key]||[];
    const color=valid(v)?CYAN:MUTED, cx=x+94,cy=y+117,r=67;
    cv.roundRect(x,y,w,h,14,TILE);
    cv.text(c.label,x+15,y+30,25,TEXT,{font:'bold'});
    cv.text(String(i+1),x+w-15,y+29,17,MUTED,{align:'right'});
    cv.arc(cx,cy,r-10,r,-130,130,TRACK,{round:true});
    if(valid(v)){
      const f=Math.max(0,Math.min(1,(v-c.min)/(c.max-c.min)));
      if(f>0.001)cv.arc(cx,cy,r-10,r,-130,-130+260*f,color,{round:true});
    }
    cv.text(number(key,v),cx,cy+5,36,TEXT,{align:'center',font:'num'});
    cv.text(c.unit,cx,cy+30,18,MUTED,{align:'center'});
    const rx=x+184, rw=175, ry=y+62, rh=76;
    for(let j=0;j<3;j++)cv.line(rx,ry+j*rh/2,rx+rw,ry+j*rh/2,1,TRACK);
    const trace=history.slice(-40);
    for(let j=1;j<trace.length;j++) {
      if(!valid(trace[j])||!valid(trace[j-1]))continue;
      const ty=z=>ry+rh*(1-Math.max(0,Math.min(1,(z-c.min)/(c.max-c.min))));
      cv.line(rx+(j-1)*rw/39,ty(trace[j-1]),rx+j*rw/39,ty(trace[j]),2.5,CYAN);
    }
    cv.text('MIN  '+(p?number(key,p.min):'--'),rx,y+164,17,MUTED);
    cv.text('MAX  '+(p?number(key,p.max):'--'),rx,y+186,17,MUTED);
    if(!valid(v))cv.text(state.unavailable[key]?'UNSUPPORTED':'NO DATA',cx,y+190,15,AMBER,{align:'center'});
  }
  return ctx.ui.image('MAIN_GFX',cv);
}
mgu.run({
  async start(ctx) {
    const state={values:{},peaks:{},history:{},unavailable:{},status:'Ready. Confirm adapter IP; press Start while parked.',remaining:null};
    let active=false, busy=false, blocked=false, token=null, until=0,next=0,failures=0,visible=true;
    let session=null;
    function measurement(s,key,value){s.native[key]={value,at:Date.now()};}
    function current(s,key){
      const x=s&&s.native[key];return x&&Date.now()-x.at<=FRESH&&valid(x.value)?x.value:null;
    }
    function safe(s){return s===session&&active&&!blocked&&visible&&Date.now()<until&&s.speedWatch&&s.speedWatch.available===true&&current(s,'speed')===0;}
    function subscribe(s,iface,handlers,kind){
      ctx.signals.watch(iface,'1',handlers,ctx.log,{pollMs:1000}).then(w=>{
        if(s!==session||!active){if(w.shutdown)w.shutdown();return;}
        s.watches.push(w);if(kind==='speed'){s.speedWatch=w;if(w.error)stop('BMW speed unavailable: '+w.error);}
      }).catch(e=>{if(s===session&&active&&kind==='speed')stop('BMW speed unavailable: '+e.message);});
    }
    function stop(msg) {
      active=false;
      if(session){const old=session;session=null;old.watches.forEach(w=>{if(w.shutdown)w.shutdown();});}
      if(token){token.stopped=true;if(token.close)token.close();}
      state.values={}; state.remaining=null; // stale values never appear as live
      state.status=msg||'Stopped. Peaks retained.';
    }
    function reset(){state.history={};state.peaks={};state.values={};state.unavailable={};}
    ctx.ui.onClick('BTN_START',()=>{
      if(active){stop();return;}
      if(busy||blocked||!visible)return;
      reset();failures=0;active=true;until=Date.now()+TEST_MS;next=0;
      const s=session={native:{},diagnostic:{},rejected:{},watches:[],speedWatch:null,started:Date.now(),mode:null,reason:'',adapterPaused:false,lastSample:0};
      state.status='Checking BMW vehicle speed...';
      if(!ctx.signals||!ctx.signals.watch){stop('BMW speed signal unavailable.');return;}
      subscribe(s,SPEED_IF,{statusCarSpeed2:v=>{
        if(s!==session)return;
        const kmh=scaled(v&&v.speedVehicleCentreOfGravity,65535,0.015625,0,0,400);
        measurement(s,'speed',kmh);
        if(kmh!==0)stop(kmh===null?'BMW speed invalid. Test stopped.':'Vehicle moving. Test stopped.');
      }},'speed');
      subscribe(s,ENGINE_IF,{
        statusEngineSpeed2:v=>{if(s===session)measurement(s,'rpm',scaled(v&&v.actualValueRPMEngineCrankshaft,65535,0.25,0,0,12000));},
        statusEngineTemperature:v=>{if(s===session){
          measurement(s,'coolant',scaled(v&&v.temperatureEngineDrive,255,1,-48,-48,200));
          measurement(s,'oil',scaled(v&&v.temperatureEngineOilDrive,255,1,-48,-48,200));
        }}
      },'engine');
    });
    ctx.ui.onClick('BTN_CLEAR',()=>{state.peaks={};state.history={};});
    if(ctx.ui.onVisible)ctx.ui.onVisible((name,on)=>{if(name==='MAIN'){visible=on;if(!on)stop('Paused: screen closed. Press Start to resume.');}});
    if(ctx.onPanic)ctx.onPanic(on=>{blocked=on;if(on)stop('Stop all is active.');});
    if(ctx.settings.onChange)ctx.settings.onChange(k=>{if(k==='host' && active)stop('Adapter changed. Press Start again.');});
    if(ctx.onTap)ctx.onTap((x,y)=>{
      if(x<18||x>=1594||y<78||y>=510)return;
      const i=Math.floor((x-18)/394)+4*Math.floor((y-78)/216);
      const row=ctx.settings.schema && ctx.settings.schema.find(s=>s.key==='slot'+i);
      if(i<0||i>7||!row)return;
      stop('Select parameter, then press Start.');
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
    function record(s,key,r){
      if(s!==session||!safe(s)||key==='probe')return;
      const value=r&&r.value;
      if(valid(value)){s.diagnostic[key]={value,at:Date.now()};delete s.rejected[key];}
      else if(r&&r.error){
        delete s.diagnostic[key];
        // A permanent rejection is never looped again in the same parked test.
        if(Number.isInteger(r.nrc)||r.error==='Unexpected data length')s.rejected[key]=r.error;
        s.reason=r.error;
      }
    }
    function refresh(s){
      const now=Date.now(), keys=selected();let nativeCount=0,adapterCount=0;
      state.remaining=Math.max(0,Math.ceil((until-now)/1000));
      const sample=now-s.lastSample>=200;
      for(const key of keys){
        const local=current(s,key), r=s.diagnostic[key];
        let v=null;
        if(valid(local)){v=local;nativeCount++;}
        else if(r&&now-r.at<=ENET_FRESH&&valid(r.value)){v=r.value;adapterCount++;}
        state.values[key]=v;state.unavailable[key]=!!s.rejected[key]&&!valid(v);
        if(!sample)continue;
        const h=state.history[key]||(state.history[key]=[]);h.push(v);if(h.length>40)h.shift();
        if(!valid(v))continue;
        const p=state.peaks[key];state.peaks[key]=p?{min:Math.min(v,p.min),max:Math.max(v,p.max)}:{min:v,max:v};
      }
      if(sample)s.lastSample=now;
      const transport=s.mode==='obd'?'OBD 01':s.mode==='uds'?'UDS':'Checking';
      state.status='BMW '+nativeCount+' | ENET '+adapterCount+' | '+transport+(s.reason?' | '+s.reason:'');
    }
    async function poll(){
      busy=true;token={stopped:false,close:null};
      const mine=token, s=session;
      try {
        if(!safe(s)){stop('BMW speed not confirmed as zero. Test stopped.');return;}
        mine.guard=()=>safe(s);
        const host=ctx.settings.get('host')||'192.168.4.1';
        const keys=selected();
        const requested=keys.filter(k=>k!=='speed'&&!valid(current(s,k))&&!s.rejected[k]&&!(k==='boost'&&(s.rejected.map||s.rejected.baro)));
        if(!requested.length){next=Date.now()+1000;return;}
        if(!s.mode){
          // Standard supported-PID query; not a manufacturer-specific address scan.
          mine.mode='obd';
          const p=await enet.snapshot(host,6801,['probe'],mine);
          if(mine.stopped||!safe(s))return;
          s.mode=p.probe&&valid(p.probe.value)&&p.probe.value!==0?'obd':'uds';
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
          return;
        }
        mine.mode=s.mode;mine.onSample=(k,r)=>record(s,k,r);
        const out=await enet.snapshot(host,6801,requested,mine);
        if(mine.stopped||!active)return;
        if(!safe(s)){stop('BMW speed unavailable or moving. Test stopped.');return;}
        for(const k of Object.keys(out))if(k!=='error')record(s,k,out[k]);
        if(s.rejected.map||s.rejected.baro)s.rejected.boost='MAP/baro unsupported';
        if(out.error){s.reason=out.error;s.adapterPaused=true;}
        else if(requested.every(k=>s.rejected[k]))s.reason=s.rejected[requested[0]]||'Selected PIDs unsupported';
        else if(requested.some(k=>out[k]&&valid(out[k].value)))s.reason='';
      }catch(e){
        if(s===session&&active){s.reason=String(e.message||e);s.adapterPaused=true;}
      }
      finally{busy=false;if(token===mine)token=null;next=Date.now()+500;}
    }
    ctx.loop('MAIN',4,()=>{
      if(active&&Date.now()>=until)stop('5-minute test finished. Press Start to repeat.');
      if(active&&session&&!safe(session)){
        const s=session;
        if(s.speedWatch&&current(s,'speed')!==null&&current(s,'speed')!==0)stop('Vehicle moving. Test stopped.');
        else if(busy||Date.now()-s.started>5000||(s.speedWatch&&current(s,'speed')===null&&s.native.speed))stop('BMW speed missing/stale. Test stopped.');
      }
      if(active&&safe(session)){
        refresh(session);
        if(!busy&&!session.adapterPaused&&Date.now()>=next)poll();
      }
      return render(ctx,state);
    });
  }
});
