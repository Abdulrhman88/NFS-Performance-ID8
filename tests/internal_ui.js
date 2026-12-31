const assert=require('assert'),path=require('path');
const {headUnit}=require('../kit/tools/hu-stub');
const stage=path.resolve(__dirname,'../dist/nfs_performance');
const hu=headUnit(stage,{fresh:true,dataDir:process.argv[2],sets:{source:'dme'},image:async()=>{}});
let rendered=[],sent=0,reply,visibility;
const canvas=hu.ctx.canvas;
hu.ctx.canvas=(...args)=>{
 const cv=canvas(...args);rendered=[];
 if(!cv.tracked){const old=cv.text.bind(cv);cv.text=(s,...p)=>{rendered.push(s);return old(s,...p);};cv.tracked=true;}
 return cv;
};
hu.ctx.ui.onVisible=f=>visibility=f;
const sig=hu.ctx.signals,subs={};
sig.watch=async(iface,i,h)=>{subs[iface.split('.').pop()]=h;return {available:true,shutdown(){}};};
sig.proxy=async()=>({});
sig.on=async(p,n,f)=>reply=f;
sig.onAvailable=async(p,f)=>f(true);
sig.call=async(p,n,r)=>{
 sent++;
 const id=Array.from(r.udsData);
 if(id.length>2){
   setTimeout(()=>reply({udsResponse:[0,0,0,0,0,0,18,0,0,127,34,49]}),5);
   return 'NO_ERROR';
 }
 const bytes=r.serviceID===34?[98,...id,150,0]:[65,...id,...({112:[3,0,0,18,192],51:[100],52:[128,0,0,0],15:[70],35:[7,8],17:[51]})[id[0]]];
 setTimeout(()=>reply({udsResponse:[0,0,0,0,0,0,18,0,0,...bytes]}),5);
 return 'NO_ERROR';
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 hu.start();await hu.loopFn();await sleep(50);
 subs.Vehicle2.statusCarSpeed2({speedVehicleCentreOfGravity:640});
 subs.CDS.statusEngineSpeed2({actualValueRPMEngineCrankshaft:6000});
 subs.CDS.statusEngineTemperature({temperatureEngineDrive:137,temperatureEngineOilDrive:144});
 await sleep(800);await hu.loopFn();
 console.log(sent,rendered.slice(0,14));
 for(const v of ['7.3','1.000','30','180','89','96','1500','20','Turbo PSI (DME)'])assert(rendered.includes(v),v);
 visibility('MAIN',false);await sleep(80);const prev=sent;await sleep(250);assert.strictEqual(sent,prev);
 console.log('PASS: eight gauges via mock TASU and BMW signals. No adapter. Paused while hidden.');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
