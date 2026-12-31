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
  assert.throws(()=>encode('boost'));
  assert.strictEqual(parseFrame(Buffer.from([0,0,0])),null);
  assert.throws(()=>parseFrame(Buffer.from([0,0,32,0,0,1])));
  const values={0x0c:[0x0c,0x80],0x05:[130],0x5c:[140],0x0f:[70],0x0b:[120],0x33:[100]};
  const requests=[];
  const server=net.createServer(socket=>{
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
    console.log('PASS: read allowlist, frame encoding, size limit, ACK, fragmented frames, unsupported PID, six serial requests, conversions');
  } finally {server.close();}
  const silent=net.createServer(()=>{});
  await new Promise(r=>silent.listen(0,'127.0.0.1',r));
  try{
    const c=new Client('127.0.0.1',silent.address().port);
    await c.open();
    await assert.rejects(c.read('rpm'),/timeout/);
    c.close();
    console.log('PASS: bounded read timeout; closes connection');
  }finally{silent.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
