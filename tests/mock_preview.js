// Offline-only visual test. Never included in the installed runtime.
const path=require('path'), fs=require('fs'), assert=require('assert');
const {headUnit}=require('../kit/tools/hu-stub');
const stage=path.resolve(__dirname,'../dist/nfs_performance');
const out=path.resolve(process.argv[2]||'preview-mock');
fs.mkdirSync(out,{recursive:true});
const enet=require(path.join(stage,'source/javascript/enet.js'));
let tick=0, calls=0;
const vif='de.bmw.infotainment.vehicle.Vehicle2', eif='de.bmw.infotainment.vehicle.CDS';
const sample={speed:0,boost:2.4,lambda:0.998,iat:34,rail:180,coolant:92,oil:98,rpm:820,throttle:8};
enet.snapshot=async(host,port,keys)=>{
   ++calls;const r={};for(const k of keys){let v=sample[k];if(k==='rpm')v+=tick*15;if(k==='rail')v+=tick;if(k==='boost')v+=tick*0.05;r[k]={value:typeof v==='number'?v:null,error:null};}return r;
};
let frames=0;
const hu=headUnit(stage,{dataDir:out,fresh:true,image:async(name,cv)=>{fs.writeFileSync(path.join(out,'mock-'+(frames++)+'.png'),Buffer.isBuffer(cv)?cv:cv.png());}});
const subs={};
hu.ctx.signals.watch=async(iface,inst,handlers)=>{
  const sub={handlers,available:true,shutdown:()=>{if(subs[iface]===sub)delete subs[iface];return Promise.resolve();}};
  subs[iface]=sub;return sub;
};
hu.feed=(iface,field,v)=>{if(subs[iface])subs[iface].handlers[field](v);};
hu.start();
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 await hu.loopFn(); assert.strictEqual(calls,0);
 await hu.handlers.BTN_START(); await pause(20);
 await hu.loopFn(); assert.strictEqual(calls,0,'No ENET read before speed');
 for(let i=0;i<4;i++){
   tick=i;hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:0});
   hu.feed(eif,'statusEngineSpeed2',{actualValueRPMEngineCrankshaft:3200});
   await hu.loopFn();await pause(1000);
 }
 await hu.loopFn();assert(calls>=3);assert(frames>=5);
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:64});
 const before=calls;
 await hu.loopFn();assert.strictEqual(calls,before,'Moving must stop reads');
 await hu.handlers.BTN_START();await pause(20);
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:65535});
 await hu.loopFn();assert.strictEqual(calls,before,'Invalid speed must stop reads');
 await hu.handlers.BTN_START();await pause(20);
 hu.feed(vif,'statusCarSpeed2',{speedVehicleCentreOfGravity:0});
 await hu.loopFn();await pause(3700);await hu.loopFn();
 const staleCalls=calls;await pause(1000);await hu.loopFn();
 assert.strictEqual(calls,staleCalls,'Stale speed must stop reads');
 console.log('PASS: no ENET before valid zero speed; zero enables reads; moving, invalid and stale signals stop reads');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
