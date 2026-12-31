'use strict';
const assert=require('assert');
const root='../dist/nfs_performance/source/javascript/';
const {session,decode,ids}=require(root+'telemetry');
const {create}=require(root+'dme');
const {qrLogSheet}=require(root+'kit/qrlog');
const {ReadOnlyDiag}=require(root+'kit/readonly-diag');
const sample=[98,66,5,75,0,66,1,100,0,244,52,128,0,0,0,244,35,7,8,244,17,51,244,15,70];
assert.deepStrictEqual(decode(sample),{charge:150,baro:100,lambda:1,rail:180,throttle:20,iat:30});
for(let n=0;n<sample.length;n++)assert.strictEqual(decode(sample.slice(0,n)),null);
for(const i of [1,5,9,15,19,22]){const bad=sample.slice();bad[i]=0;assert.strictEqual(decode(bad),null);}
const s=session(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<20;i++)s.note('test'+i,'no reply',i*128);
const q=qrLogSheet({app:'nfs_performance',version:'0.1.14',text:s.text});
assert.strictEqual(q.contents().length,1);
s.clear();assert(!s.text().includes('test'));assert(!session().text().includes('test'));
const log={warn:()=>{},info:()=>{},error:()=>{}};
const link=new ReadOnlyDiag({},log,{liveReads:true});
let reads=0,shown=0,delayed;
Object.defineProperties(link,{available:{value:true},parked:{value:false}});
link.init=async()=>{};
link.via=async(addr,req)=>{
 assert.deepStrictEqual(req,[34,66,5,66,1,244,52,244,35,244,17,244,15]);
 reads++;
 if(reads===3)return null;
 if(reads===6)return new Promise(r=>delayed=r);
 return sample;
};
const monitor=create({log},link,s);
(async()=>{
 monitor.start(()=>true,()=>['boost','lambda','iat','throttle','rail'],(k,v)=>{
 if(k==='boost'){assert.strictEqual(v.toFixed(1),'7.3');shown++;}
 });
 for(let i=0;i<100&&!delayed;i++)await sleep(15);
 assert.strictEqual(reads,6);assert.strictEqual(shown,4);
 monitor.stop();delayed(sample);await sleep(200);
 assert.strictEqual(shown,4);assert.strictEqual(reads,6);
 assert(s.text().includes('group 4 1'));
 console.log('PASS: one QR, reset, complete group, malformed data, missed reply, recovery and cancellation');
})().catch(e=>{console.error(e);process.exit(1);});
