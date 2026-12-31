const assert=require('assert'),path=require('path');
const {headUnit}=require('../kit/tools/hu-stub');
const stage=path.resolve(__dirname,'../dist/nfs_performance');
const hu=headUnit(stage,{fresh:true,dataDir:process.argv[2],sets:{source:'dme',boostSource:process.argv[3]||'auto'},image:async()=>{}});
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
const sport=require('../dist/nfs_performance/source/javascript/sport');
const tracker=sport.tracker();
assert.strictEqual(tracker.sample(100,1),null);
for(const u of [1,2,3,'BAR','KPA','PSI']){
 tracker.setUnit(u);tracker.reset();
 assert.strictEqual(tracker.sample(0,1),null);
 assert.strictEqual(tracker.sample(0,11),null);
 assert.strictEqual(tracker.sample(100,21).toFixed(1),u===3||u==='PSI'?'10.0':'14.5');
 assert.strictEqual(tracker.sample(255,22),null);
 assert.strictEqual(tracker.sample(100,23),null);
 assert.strictEqual(tracker.sample(50,1600),null);
}
let full=0,partial=0;
sig.call=async(p,n,r)=>{
 const id=Array.from(r.udsData);
 const body=[244,52,128,0,0,0,244,35,7,8,244,17,51,244,15,70];
 if(id.length===12)full++;else if(id.length===8)partial++;
 else throw Error('unexpected request');
 const bytes=[98,...(id.length===12?[66,5,75,0,66,1,100,0]:[]),...body];
 setTimeout(()=>reply({udsResponse:[0,0,0,0,0,0,18,0,0,...bytes]}),12);
 return 'NO_ERROR';
};
const wait=n=>new Promise(r=>setTimeout(r,n));
(async()=>{
 const mode=process.argv[3]||'auto';
 hu.start();await hu.loopFn();await wait(30);
 subs.Vehicle2.statusCarSpeed2({speedVehicleCentreOfGravity:0});
 subs.CDS.statusEngineSpeed2({actualValueRPMEngineCrankshaft:6000});
 subs.CDS.statusEngineTemperature({temperatureEngineDrive:137,temperatureEngineOilDrive:144});
 await wait(290);await hu.loopFn();
 if(mode!=='fes')assert(rendered.includes('7.3')&&rendered.includes('Turbo PSI (DME)'));
 if(mode==='dme'){assert(!subs.FES);console.log('PASS DME only');process.exit(0);}
 const unit=v=>subs.Vehicle.statusNewCurrentUnitsStatusExt({unitOfMeasurementAirPressure:v});
 const feed=v=>subs.FES.statusSwitchDriveDynamicSport2({displayBoostPressure:v});
 unit(3);feed(0);feed(100);await hu.loopFn();
 assert(rendered.includes('Turbo PSI (FES)')&&rendered[4]==='10.0');
 await wait(180);const previous=full;await wait(320);
 assert.strictEqual(full,previous);assert(partial>=2);
 feed(137);await hu.loopFn();assert.strictEqual(rendered[4],'13.7');
 unit('BAR');feed(0);feed(100);await hu.loopFn();assert.strictEqual(rendered[4],'14.5');
 await wait(1200);await hu.loopFn();
 if(mode==='fes'){assert.strictEqual(full,0);assert(rendered.some(t=>/^STALE/.test(t)));}
 else {assert(full>previous);assert(rendered.includes('Turbo PSI (DME)')&&rendered[4]==='7.3');}
 feed(0);feed(100);await hu.loopFn();assert.strictEqual(rendered[4],'14.5');
 assert(hu.ctx.sessionReport.text().includes('FES '));
 visibility('MAIN',false);feed(166);await wait(150);
 console.log('PASS',mode,full,partial);process.exit(0);
})().catch(e=>{console.error(e,rendered.slice(0,12));process.exit(1)});
