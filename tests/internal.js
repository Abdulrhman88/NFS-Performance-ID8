'use strict';
const assert=require('assert');
const {create}=require('../dist/nfs_performance/source/javascript/dme');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const requests=[],samples=[];
let press=90,ambient=100,allowed=true;
const link={init:async()=>{},available:true,silent:()=>false,cancel:()=>{},physical:async(ecu,sid,id)=>{
  assert.strictEqual(ecu,18);requests.push([sid,...id]);await sleep(8);
  if(id[0]===112)return [65,112,3,0,0,press>>3,(press*32)&255];
  if(sid===34&&id[0]===66&&id[1]===1)return [98,66,1,0,0];
  if(sid===34&&id[0]===244)return null;
  assert.strictEqual(sid,1);
  const b={51:[ambient],52:null,15:[70],35:[7,8],17:[51]}[id[0]];
  return b?[65,...id,...b]:null;
}};
const d=create({log:{warn:console.log}},link);
function begin(){d.start(()=>allowed,()=>['boost','lambda','iat','rail','throttle'],(k,v)=>samples.push([k,v]));}
(async()=>{
 begin();await sleep(170);
 assert(samples.some(([k,v])=>k==='boost'&&v===0));
 assert(samples.some(([k,v])=>k==='iat'&&v===30));
 assert(samples.some(([k,v])=>k==='rail'&&v===180));
 assert(samples.some(([k,v])=>k==='throttle'&&v===20));
 assert(!samples.some(([k])=>k==='lambda'));
 press=200;await sleep(200);
 assert(samples.some(([k,v])=>k==='boost'&&Math.abs(v-14.50377)<0.0001));
 press=288;await sleep(180);
 assert(samples.some(([k,v])=>k==='boost'&&v>27));
 allowed=false;await sleep(40);const n=requests.length;await sleep(120);assert.strictEqual(requests.length,n);
 allowed=true;ambient=0;samples.length=0;begin();await sleep(220);
 assert(!samples.some(([k])=>k==='boost'));
 d.stop();const m=requests.length;await sleep(150);assert.strictEqual(requests.length,m);
 console.log('PASS: internal DME, missing Lambda, valid zero, positive boost, bad BARO, pause and stop');
})().catch(e=>{console.error(e);process.exit(1)});
