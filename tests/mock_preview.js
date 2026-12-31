// Offline-only visual test. Never included in the installed runtime.
const path=require('path'), fs=require('fs'), assert=require('assert');
const {headUnit}=require('../kit/tools/hu-stub');
const stage=path.resolve(__dirname,'../dist/nfs_performance');
const out=path.resolve(process.argv[2]||'preview-mock');
fs.mkdirSync(out,{recursive:true});
const enet=require(path.join(stage,'source/javascript/enet.js'));
let tick=0, calls=0;
const sample={speed:0,boost:2.4,lambda:0.998,iat:34,rail:180,coolant:92,oil:98,rpm:820,throttle:8};
enet.snapshot=async(host,port,keys)=>{
   ++calls;const r={};for(const k of keys){let v=sample[k];if(k==='rpm')v+=tick*15;if(k==='rail')v+=tick;if(k==='boost')v+=tick*0.05;r[k]={value:typeof v==='number'?v:null,error:null};}return r;
};
let frames=0;
const hu=headUnit(stage,{dataDir:out,fresh:true,image:async(name,cv)=>{fs.writeFileSync(path.join(out,'mock-'+(frames++)+'.png'),Buffer.isBuffer(cv)?cv:cv.png());}});
hu.start();
(async()=>{
 await hu.loopFn(); assert.strictEqual(calls,0);
 await hu.handlers.BTN_START();
 for(let i=0;i<5;i++){tick=i;await hu.loopFn();await new Promise(r=>setTimeout(r,1000));}
 await hu.loopFn();
 assert(calls>=8);assert(frames>=6);
 await hu.handlers.BTN_START();
 const before=calls;
 await hu.loopFn();assert.strictEqual(calls,before);
 console.log('PASS: 8-gauge runtime preview, manual start/stop, local synthetic data only');
 process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
