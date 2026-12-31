'use strict';
const assert=require('assert');
const {create}=require('../dist/nfs_performance/source/javascript/dme');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let missed=0,wakes=0;
const errors=[],seen={},warnings=[],reads=[];
const link={available:true,init:async()=>{},cancel(){},silent:()=>missed>=5,wake(){wakes++;missed=0;},
 async physical(ecu,sid,id){
  await sleep(5);reads.push([sid,...id]);
  if(!wakes){missed++;return null;}
  if(sid===1){
    if([17,15].includes(id[0]))return [127,1,18];
    return null;
  }
  const data={0x4201:[100,0],0x4205:[75,0],0xf434:[128,0,0,0],0xf423:[7,8],0xf40f:[70],0xf411:[51]}[id[0]*256+id[1]];
  return data?[98,...id,...data]:null;
 }};
const d=create({log:{warn:x=>warnings.push(x)}},link);
(async()=>{
 d.start(()=>true,()=>['boost','lambda','iat','rail','throttle'],(k,v)=>seen[k]=v,(k,e)=>{if(e)errors.push([k,e]);});
 await sleep(1900);d.stop();
 assert.strictEqual(wakes,1);
 assert.strictEqual(seen.boost.toFixed(1),'7.3');
 assert.deepStrictEqual([seen.rail,seen.lambda,seen.iat,seen.throttle],[180,1,30,20]);
 assert(errors.every(([k])=>['baro','charge'].includes(k)));
 assert(warnings.some(x=>x.includes('NRC 12')));
 assert(reads.every(([sid])=>sid===1||sid===34));
 console.log('PASS: five consecutive misses, NRC 12, pressure and four channels recovered via mock UDS');
})().catch(e=>{console.error(e,warnings);process.exit(1)});
