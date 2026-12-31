'use strict';
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const enet = require('./enet');
const { listSheet } = require('./kit/sheet');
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
  cv.text('PARKED TEST | NO LOG',1568,62,20,AMBER,{align:'right'});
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
    const state={values:{},peaks:{},history:{},unavailable:{},status:'Ready. Confirm adapter IP; press Start while parked.'};
    let active=false, busy=false, blocked=false, token=null, until=0,next=0,failures=0,visible=true;
    function stop(msg) {
      active=false;
      if(token){token.stopped=true;if(token.close)token.close();}
      state.values={}; // stale values never appear as live
      state.status=msg||'Stopped. Peaks retained.';
    }
    function reset(){state.history={};state.peaks={};state.values={};state.unavailable={};}
    ctx.ui.onClick('BTN_START',()=>{
      if(active){stop();return;}
      if(busy||blocked||!visible)return;
      reset();failures=0;active=true;until=Date.now()+60000;next=0;state.status='Connecting to '+ctx.settings.get('host')+'...';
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
    async function poll(){
      busy=true;token={stopped:false,close:null};
      const mine=token;
      try {
        // Read speed first. The proof-of-concept never initiates a moving-car test.
        const host=ctx.settings.get('host')||'192.168.4.1';
        const gate=await enet.snapshot(host,6801,['speed'],mine);
        if(mine.stopped||!active)return;
        if(!gate.speed||!valid(gate.speed.value)){stop('Speed check failed. Test stopped: '+(gate.error||'unsupported PID'));return;}
        if(gate.speed.value>0){stop('Vehicle moving. Park before testing.');return;}
        const keys=Array.from(new Set(DEFAULT.map((_,i)=>slot(ctx,i)).concat(["speed"])));
        const out=await enet.snapshot(host,6801,keys,mine);
        if(mine.stopped||!active)return;
        if(!out.speed||out.speed.value!==0){stop('Speed unavailable or moving. Test stopped.');return;}
        let count=0;
        for(const key of keys) {
          const r=out[key], v=r&&r.value;
          state.values[key]=valid(v)?v:null;
          state.unavailable[key]=!!(r&&r.error);
          if(!valid(v))continue;
          count++;
          const h=state.history[key]||(state.history[key]=[]);h.push(v);if(h.length>40)h.shift();
          const p=state.peaks[key];state.peaks[key]=p?{min:Math.min(v,p.min),max:Math.max(v,p.max)}:{min:v,max:v};
        }
        failures=count>1?0:failures+1;
        state.status=out.error?'Partial: '+out.error:'ENET response | '+count+' channels | read only';
        if(failures>=2)stop('No measurements returned. Verify adapter / DME.');
      }catch(e){stop('Connection error: '+String(e.message||e));}
      finally{busy=false;if(token===mine)token=null;next=Date.now()+850;}
    }
    ctx.loop('MAIN',3,()=>{
      if(active&&Date.now()>=until)stop('60-second test finished. Press Start to repeat.');
      if(active&&!busy&&!blocked&&visible&&Date.now()>=next)poll();
      return render(ctx,state);
    });
  }
});
