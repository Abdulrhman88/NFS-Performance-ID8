'use strict';
const assert = require('assert');
const net = require('net');
const {encode,parseFrame,snapshot,Client} = require('../apps/nfs_performance/enet');
function response(control, payload) {
  const h=Buffer.alloc(6); h.writeUInt32BE(payload.length); h.writeUInt16BE(control,4);
  return Buffer.concat([h,Buffer.from(payload)]);
}
(async() => {
  assert.strictEqual(encode('rpm').toString('hex'),'000000050001f41222f40c');
  assert.throws(()=>encode('write'));
  assert.strictEqual(encode('probe','obd').toString('hex'),'000000040001f4120100');
  assert.strictEqual(encode('iat','obd').toString('hex'),'000000040001f412010f');
  assert.throws(()=>encode('probe','uds'));
  assert.throws(()=>encode('write','obd'));
  assert.throws(()=>encode('rpm','write'));
  assert.throws(()=>encode('boost'));
  assert.strictEqual(parseFrame(Buffer.from([0,0,0])),null);
  assert.throws(()=>parseFrame(Buffer.from([0,0,32,0,0,1])));
  const values={0x0c:[0x0c,0x80],0x05:[130],0x5c:[140],0x0f:[70],0x0b:[120],0x33:[100]};
  const requests=[];
  let connections=0;
  const server=net.createServer(socket=>{
    connections++;socket.setNoDelay(true);
    let data=Buffer.alloc(0);
    socket.on('data',b=>{
      data=Buffer.concat([data,b]); let f;
      while((f=parseFrame(data))){
        data=f.rest; const p=f.payload;
        assert.deepStrictEqual([...p.slice(0,4)],[0xf4,0x12,0x22,0xf4]);
        const pid=p[4]; requests.push(pid);
        // Ignore ACK and split a diagnostic reply across TCP writes.
        const ack=response(2,[0x12,0xf4]);
        if(pid===0x5c){socket.write(Buffer.concat([ack,response(1,[0x12,0xf4,0x7f,0x22,0x31])]));continue;}
        const packet=response(1,[0x12,0xf4,0x62,0xf4,pid,...values[pid]]);
        socket.write(Buffer.concat([ack,packet.slice(0,7)]));
        setTimeout(()=>socket.write(packet.slice(7)),10);
      }
    });
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try {
    const result=await snapshot('127.0.0.1',server.address().port,['rpm','coolant','oil','iat','boost']);
    assert.strictEqual(result.rpm.value,800);
    assert.strictEqual(result.coolant.value,90);
    assert.strictEqual(result.iat.value,30);
    assert.strictEqual(result.oil.value,null);
    assert(result.oil.error.includes('refused'));
    assert(Math.abs(result.boost.value-2.900754754)<1e-6);
    assert.strictEqual(requests.length,6);
    assert(!result.error);
    const link={},updates=[];
    try{
      for(const map of [95,100,120]){
        values[11]=[map];updates.length=0;
        const t=Date.now();
        const out=await snapshot('127.0.0.1',server.address().port,['boost','rpm','coolant','oil','iat'],
          {link,onSample:k=>updates.push([k,Date.now()-t])});
        assert.strictEqual(out.boost.value,(map-100)*0.1450377377);
        assert.deepStrictEqual(updates.map(x=>x[0]),['map','baro','boost','rpm','coolant','map','boost','oil','iat']);
        console.log('Loopback, first Boost ms:',updates[2][1],'full sweep ms:',Date.now()-t);
      }
      assert.strictEqual(connections,2,'three linked sweeps use a single connection');
    }finally{if(link.client)link.client.close();}
    console.log('PASS: read allowlist, frame encoding, size limit, ACK, fragmented frames, unsupported PID, six serial requests, conversions');
  } finally {server.close();}
  const obdRequests=[];
  const obd=net.createServer(socket=>{
    let data=Buffer.alloc(0);socket.on('data',b=>{
      data=Buffer.concat([data,b]);let f;
      while((f=parseFrame(data))){
        data=f.rest;const p=f.payload;
        assert.deepStrictEqual([...p.slice(0,3)],[0xf4,0x12,0x01]);
        const pid=p[3];obdRequests.push(pid);
        if(pid===0)socket.write(response(1,[0x12,0xf4,0x41,0,0xff,0xff,0xff,0xff]));
        else if(pid===0x0f)socket.write(response(1,[0x12,0xf4,0x41,pid,70]));
        else socket.write(response(1,[0x12,0xf4,0x7f,1,0x31]));
      }
    });
  });
  await new Promise(r=>obd.listen(0,'127.0.0.1',r));
  try{
    const opts={mode:'obd',stopped:false,guard:()=>true};
    const probe=await snapshot('127.0.0.1',obd.address().port,['probe'],opts);
    assert.strictEqual(probe.probe.value,0xffffffff);
    const updates=[];
    const samples=await snapshot('127.0.0.1',obd.address().port,['iat','lambda'],Object.assign({},opts,{onSample:(k,v)=>updates.push(k)}));
    assert.strictEqual(samples.iat.value,30);assert.strictEqual(samples.lambda.nrc,0x31);
    assert.deepStrictEqual(updates,['iat','lambda']);
    const stopped=await snapshot('127.0.0.1',obd.address().port,['iat'],Object.assign({},opts,{guard:()=>false}));
    assert.strictEqual(stopped.error,'Monitor paused');
    assert.deepStrictEqual(obdRequests,[0,0xf,0x34]);
    console.log('PASS: Mode 01 probe, exact response matching, rejection and session guard');
  }finally{obd.close();}
  const silent=net.createServer(()=>{});
  await new Promise(r=>silent.listen(0,'127.0.0.1',r));
  try{
    const c=new Client('127.0.0.1',silent.address().port);
    await c.open();
    await assert.rejects(c.read('rpm'),/timeout/);
    c.close();
    const timeout=await snapshot('127.0.0.1',silent.address().port,['iat','boost']);
    assert.strictEqual(timeout.error,'Read timeout');
    assert.strictEqual(timeout.failedKey,'iat');
    assert.strictEqual(timeout.boost,undefined,'unattempted boost must not be marked failed');
    console.log('PASS: bounded read timeout; closes connection and identifies only the failed PID');
  }finally{silent.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
