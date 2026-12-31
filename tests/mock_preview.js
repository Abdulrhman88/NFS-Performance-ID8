// Offline-only visual test. Never included in the installed runtime.
const path=require('path'), fs=require('fs'), assert=require('assert');
const {headUnit}=require('../kit/tools/hu-stub');
const stage=path.resolve(__dirname,'../dist/nfs_performance');
const out=path.resolve(process.argv[2]||'preview-mock');
fs.mkdirSync(out,{recursive:true});
const enet=require(path.join(stage,'source/javascript/enet.js'));
let tick=0, calls=0, rejectedCalls=0, pendingProbe=false, failIat=false, iatAttempts=0, railAttempts=0;
const vif='de.bmw.infotainment.vehicle.Vehicle2', eif='de.bmw.infotainment.vehicle.CDS';
const sample={speed:0,boost:2.4,lambda:0.998,iat:34,rail:180,coolant:92,oil:98,rpm:820,throttle:8};
enet.snapshot=async(host,port,keys)=>{
   ++calls;const r={};
   if(keys[0]==='probe'){pendingProbe=true;await new Promise(r=>setTimeout(r,600));pendingProbe=false;return {probe:{value:0xffffffff,error:null}};}
   for(const k of keys){
     if(k==='iat'){iatAttempts++;if(failIat){r.error='Read timeout';r.failedKey='iat';break;}}
     if(k==='rail')railAttempts++;
     if(k==='lambda'&&!process.env.ALL_OK){++rejectedCalls;r[k]={value:null,error:'DME refused 0x31',nrc:0x31};continue;}
     let v=sample[k];if(k==='rpm')v+=tick*15;if(k==='rail')v+=tick;if(k==='boost')v+=tick*0.05;
     r[k]={value:typeof v==='number'?v:null,error:null};
   }return r;
};
let frames=0;
const hu=headUnit(stage,{dataDir:out,fresh:true,image:async(name,cv)=>{fs.writeFileSync(path.join(out,'mock-'+(frames++)+'.png'),Buffer.isBuffer(cv)?cv:cv.png());}});
const subs={};
let drawn=[],readouts=[];const observed=new WeakSet();
const originalCanvas=hu.ctx.canvas;
hu.ctx.canvas=(...args)=>{
  drawn=[];readouts=[];const cv=originalCanvas(...args);if(observed.has(cv))return cv;observed.add(cv);const old=cv.text.bind(cv);
  cv.text=(v,...rest)=>{drawn.push(String(v));if(rest[4]&&rest[4].font==='num')readouts.push(String(v));return old(v,...rest);};return cv;
};
hu.ctx.signals.watch=async(iface,inst,handlers)=>{
  const sub={handlers,available:true,shutdown:()=>{if(subs[iface]===sub)delete subs[iface];return Promise.resolve();}};
  subs[iface]=sub;return sub;
};
hu.feed=(iface,field,v)=>{if(subs[iface])subs[iface].handlers[field](v);};
let visibility,panic;
hu.ctx.ui.onVisible=f=>{visibility=f;};
hu.ctx.onPanic=f=>{panic=f;};
hu.start();
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 await hu.loopFn(); assert.strictEqual(calls,0);
 await pause(20);
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:640});
 await hu.loopFn();assert(pendingProbe,'valid speed starts monitoring on entry');
 for(let i=0;i<4;i++){
   tick=i;hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:0});
   hu.feed(eif,'statusEngineSpeed2',{actualValueRPMEngineCrankshaft:3200});
   await hu.loopFn();
   if(i===0){assert(pendingProbe,'probe still pending');assert(drawn.includes('800'),'native RPM shown without waiting on ENET');}
   await pause(1000);
 }
 await hu.loopFn();assert(calls>=3);assert(frames>=5);assert.strictEqual(rejectedCalls,process.env.ALL_OK?0:1,'permanently refused PID not repeatedly requested');
 if(process.env.ALL_OK){
   for(const speed of [1,40,90,15,0]){
     hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:speed*64});
     hu.feed(eif,'statusEngineSpeed2',{actualValueRPMEngineCrankshaft:4000+speed*4});
     ++tick;const old=calls;await pause(300);await hu.loopFn();await pause(25);await hu.loopFn();
     assert(calls>old);assert.strictEqual(readouts.length,8);assert(!readouts.includes('--'));
     assert(readouts.includes(String(1000+speed)));assert(readouts.includes(String(180+tick)));
   }
   const last=readouts.slice(),n=calls,clock=Date.now;
   hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:65535});
   await hu.loopFn();assert.deepStrictEqual(readouts,last);assert.strictEqual(calls,n);
   assert.strictEqual(drawn.filter(x=>x.startsWith('STALE ')).length,8);
   try{Date.now=()=>clock()+31000;await hu.loopFn();assert(readouts.every(x=>x==='--'));}finally{Date.now=clock;}
   hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:1280});
   hu.feed(eif,'statusEngineSpeed2',{actualValueRPMEngineCrankshaft:5600});
   await pause(350);await hu.loopFn();assert(pendingProbe);await pause(650);await hu.loopFn();
   assert(readouts.includes('1400')&&!readouts.includes('--')&&calls>n);
   console.log('PASS: invalid speed holds eight marked readings, expires, resumes in motion');
   for(let i=0;i<3;i++){
     const old=calls,prior=subs[vif];
     visibility('MAIN',false);await hu.loopFn();
     assert(!subs[vif]&&!subs[eif]&&calls===old);
     visibility('MAIN',true);await hu.loopFn();await pause(5);
     if(prior)prior.handlers.statusCarSpeed2({speedVehicleCentreOfGravity:640});
     await hu.loopFn();assert.strictEqual(calls,old);
     hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:640});
     await hu.loopFn();assert(pendingProbe);
     if(i===0){visibility('MAIN',false);await pause(650);assert.strictEqual(calls,old+1);continue;}
     await pause(650);await hu.loopFn();assert(!readouts.includes('--'));
   }
   panic(true);panic(false);visibility('MAIN',false);visibility('MAIN',true);await hu.loopFn();
   assert(!subs[vif]&&drawn.includes('STOPPED'));
   console.log('PASS: interrupted probe, repeated view restoration in motion, stale callbacks, Stop all');
   console.log('PASS: eight simultaneous values and changing RPM/rail across simulated speeds');process.exit(0);
 }
 // Simulate a previously healthy PID timing out while other parameters still work.
 failIat=true;
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:0});
 await pause(600);await hu.loopFn();await pause(50);
 const failedAttempts=iatAttempts, previousRail=railAttempts;
 await pause(650);hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:0});
 hu.feed(eif,'statusEngineSpeed2',{actualValueRPMEngineCrankshaft:3200});
 await hu.loopFn();await pause(50);await hu.loopFn();
 assert.strictEqual(iatAttempts,failedAttempts,'timed-out PID cooled down');
 assert(railAttempts>previousRail,'other PIDs continue after isolated timeout');
 assert(drawn.some(v=>v.startsWith('STALE ')),'last timed-out value visibly marked stale');
 failIat=false;
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:64});
 const before=calls;
 await pause(650);await hu.loopFn();assert(calls>before,'Moving continues reads');
 const movingCalls=calls;
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:65535});
 await hu.loopFn();assert.strictEqual(calls,movingCalls,'Invalid speed must pause reads');
 assert(drawn.includes('Waiting for BMW speed signal'));
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:0});
 hu.feed(eif,'statusEngineSpeed2',{actualValueRPMEngineCrankshaft:3200});
 await hu.loopFn();assert(drawn.includes('800'),'Fresh zero speed automatically resumes native values');
 await pause(3700);await hu.loopFn();
 const staleCalls=calls;await pause(1000);await hu.loopFn();
 assert.strictEqual(calls,staleCalls,'Stale speed must pause reads');
 const realNow=Date.now;Date.now=()=>realNow()+360000;
 try{
   hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:0});
   hu.feed(eif,'statusEngineSpeed2',{actualValueRPMEngineCrankshaft:3600});
   await hu.loopFn();assert(drawn.includes('900'),'No fixed timer; fresh native data after six minutes');
   assert(drawn.includes('LIVE | READ ONLY'));
 }finally{Date.now=realNow;}
 await hu.handlers.BTN_START();visibility('MAIN',false);visibility('MAIN',true);await hu.loopFn();
 assert(!subs[vif],'manual stop survives view changes');
 assert(!readouts.includes('900')&&readouts.length===8&&readouts.every(v=>v==='--'),'Stop must hide stale live readings while keeping peaks');
 console.log('PASS: immediate native values; rejected PID cached; fresh speed required; movement continues; invalid/stale speed pauses and automatically resumes; no fixed timer');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
