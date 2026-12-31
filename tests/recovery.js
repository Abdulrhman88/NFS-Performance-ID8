'use strict';
const assert=require('assert');
const {create}=require('../dist/nfs_performance/source/javascript/dme');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const timestamps=[],readings=[];
const link={available:true,init:async()=>{},cancel(){},silent:()=>false,
 async physical(ecu,sid,id){
   if(id[0]===51)return [65,51,100];
   if(sid!==1||id[0]!==112)throw Error('Unexpected channel');
   timestamps.push(Date.now());
   if(timestamps.length===2)return null;
   return [65,112,3,0,0,18,192];
 }};
const d=create({log:{warn:()=>{}}},link);
(async()=>{
 d.start(()=>true,()=>['boost'],(k,v)=>{if(k==='boost')readings.push(v);});
 await sleep(650);d.stop();
 const gap=timestamps[2]-timestamps[1];
 assert(gap>=140&&gap<300);
 assert.strictEqual(readings.length,timestamps.length-1);
 assert(readings.every(x=>x.toFixed(1)==='7.3'));
 console.log('PASS: single pressure miss, retry in',gap,'ms, no synthetic samples');
})().catch(e=>{console.error(e);process.exit(1)});
