const assert=require('assert'),path=require('path');
const {headUnit}=require('../kit/tools/hu-stub');
const stage=path.resolve(__dirname,'../dist/nfs_performance');
const hu=headUnit(stage,{fresh:true,dataDir:process.argv[2],sets:{source:'dme'},image:async()=>{}});
const stamps={};
const mode=process.argv[3],stale=[],pending={},lag={},frames={},prev={};
let rendered=[],sent=0,reply,visibility;
// Simulate the visible software loop and cancellation of its timer on kick.
const loop=hu.ctx.loop, draws=stamps.draw=[];
let timer,previous;
hu.ctx.loop=(name,fps,fn)=>{
 const run=async()=>{clearTimeout(timer);await fn();timer=setTimeout(run,1000/fps);};
 loop(name,fps,run);
 return {kick(){clearTimeout(timer);timer=setTimeout(run,0);}};
};
const canvas=hu.ctx.canvas;
hu.ctx.canvas=(...args)=>{
 const cv=canvas(...args);rendered=[];
 if(!cv.tracked){const old=cv.text.bind(cv);cv.text=(s,...p)=>{if(p[0]===207&&p[1]===168&&p[2]===50&&s!=='--'&&s!==previous){draws.push(Date.now());previous=s;}
 if(String(s).startsWith('STALE'))stale.push(s);
 if(p[2]===50&&s!=='--'){
 const k=['boost','lambda','iat','rail','coolant','oil','rpm','throttle'][(p[0]-207)/394+(p[1]===396?4:0)];
 if(prev[k]!==s&&pending[k]){
   (lag[k]||(lag[k]=[])).push(Date.now()-pending[k]);
   (frames[k]||(frames[k]=[])).push(Date.now());prev[k]=s;
 }
 }
 rendered.push(s);return old(s,...p);};cv.tracked=true;}
 return cv;
};
hu.ctx.ui.onVisible=f=>visibility=f;
const sig=hu.ctx.signals,subs={};
sig.watch=async(iface,i,h)=>{subs[iface.split('.').pop()]=h;return {available:true,shutdown(){}};};
sig.proxy=async()=>({});
sig.on=async(p,n,f)=>reply=f;
sig.onAvailable=async(p,f)=>f(true);
let seq=0;
sig.call=async(p,n,r)=>{
 const id=Array.from(r.udsData),group=id.length>2,full=id.length===12;
 const reject=group&&(mode==='single'||(full&&mode==='split'));
 const x=(seq++%10),raw=(150+x)*128;
 const tail=[244,52,128+x,0,0,0,244,35,7,8+x*10,244,17,51+x*3,244,15,70+x];
 const bytes=group?(reject?[127,34,49]:[98,...(full?[66,5,raw>>8,raw&255,66,1,100,0]:[]),...tail]):
 [65,...id,...({112:[3,0,0,raw>>10,(raw>>2)&255],51:[100],52:[128+x,0,0,0],15:[70+x],35:[7,8+x*10],17:[51+x*3]})[id[0]]];
 setTimeout(()=>{
 if(!reject)for(const k of group?(full?['boost','iat','throttle','lambda','rail']:['iat','throttle','lambda','rail']):[({112:'boost',51:'baro',52:'lambda',15:'iat',35:'rail',17:'throttle'})[id[0]]])pending[k]=Date.now();
 reply({udsResponse:[0,0,0,0,0,0,18,0,0,...bytes]});
 },reject?5:mode==='single'?235:30);
 return 'NO_ERROR';
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 hu.start();await hu.loopFn();await sleep(50);
 let rpm=6000;
 function native(){
 subs.Vehicle2.statusCarSpeed2({speedVehicleCentreOfGravity:640});
 pending.rpm=Date.now();subs.CDS.statusEngineSpeed2({actualValueRPMEngineCrankshaft:rpm+=4});
 subs.CDS.statusEngineTemperature({temperatureEngineDrive:137,temperatureEngineOilDrive:144});
 }
 native();setInterval(native,100);
 await sleep(7400);
 console.log(mode,'stale',stale.length);
 for(const key of ['rpm','boost','lambda','iat','throttle','rail']){
 const a=frames[key],m=b=>b.sort((x,y)=>x-y)[Math.floor(b.length/2)];
 console.log(key,a.length,'median draw gap',m(a.slice(1).map((t,i)=>t-a[i])),'median lag',m(lag[key]));
 assert(a.length>=3);
 }
 console.log(hu.ctx.sessionReport.text());
 assert(!stale.length);process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
