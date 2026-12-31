'use strict';
// Independent, read-only HSFZ/UDS proof of concept. Node 8-compatible.
// No flash, coding, security access, session changes or ECU writes.
const net = require('net');
const CHANNELS = {
  rpm: { pid: 0x0c, label: 'Engine speed', unit: 'RPM', min: 0, max: 8000, bytes: 2, decode: b => b.readUInt16BE(0) / 4 },
  coolant: { pid: 0x05, label: 'Coolant', unit: '°C', min: 0, max: 150, bytes: 1, decode: b => b[0] - 40 },
  oil: { pid: 0x5c, label: 'Oil temperature', unit: '°C', min: 0, max: 150, bytes: 1, decode: b => b[0] - 40 },
  iat: { pid: 0x0f, label: 'Intake air', unit: '°C', min: -20, max: 100, bytes: 1, decode: b => b[0] - 40 },
  map: { pid: 0x0b, label: 'Manifold absolute', unit: 'kPa', min: 0, max: 255, bytes: 1, decode: b => b[0] },
  baro: { pid: 0x33, label: 'Ambient pressure', unit: 'kPa', min: 50, max: 120, bytes: 1, decode: b => b[0]||NaN },
  throttle: { pid: 0x11, label: 'Throttle', unit: '%', min: 0, max: 100, bytes: 1, decode: b => b[0]*100/255 },
  rail: { pid: 0x23, label: 'Fuel rail', unit: 'bar', min: 0, max: 400, bytes: 2, decode: b => b.readUInt16BE(0)/10 },
  lambda: { pid: 0x34, label: 'Lambda B1S1', unit: 'lambda', min: 0.6, max: 1.5, bytes: 4, decode: b => b.readUInt16BE(0)*2/65536 },
  speed: { pid: 0x0d, label: 'Vehicle speed', unit: 'km/h', min: 0, max: 260, bytes: 1, decode: b => b[0] },
  volt: { pid: 0x42, label: 'ECU voltage', unit: 'V', min: 10, max: 16, bytes: 2, decode: b => b.readUInt16BE(0)/1000 },
  boost: { label: 'Manifold relative', unit: 'PSI', min: -15, max: 25 }
};
const PROBE={pid:0x00,bytes:4,decode:b=>b.readUInt32BE(0)};
function encode(key, mode) {
  mode=mode||'uds';
  if(mode!=='uds'&&mode!=='obd')throw Error('Unsupported mode');
  const c = key==='probe'&&mode==='obd'?PROBE:CHANNELS[key];
  if (!c || typeof c.pid !== 'number') throw Error('Unsupported read');
  const packet = Buffer.alloc(mode==='obd'?10:11);
  packet.writeUInt32BE(mode==='obd'?4:5, 0);
  packet.writeUInt16BE(1, 4);
  packet[6] = 0xf4; packet[7] = 0x12;
  if(mode==='obd'){packet[8]=0x01;packet[9]=c.pid;}
  else{packet[8]=0x22;packet[9]=0xf4;packet[10]=c.pid;}
  return packet;
}
function parseFrame(buffer) {
  if (buffer.length < 6) return null;
  const length = buffer.readUInt32BE(0);
  if (length > 4096) throw Error('Unexpected HSFZ frame length');
  if (buffer.length < 6 + length) return null;
  return { control: buffer.readUInt16BE(4), payload: buffer.slice(6, 6 + length), rest: buffer.slice(6 + length) };
}
class Client {
  constructor(host, port) {
    if (!/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) && host !== '127.0.0.1') throw Error('Only explicit local adapter address allowed');
    if (host.split('.').some(n => Number(n) > 255)) throw Error('Invalid address');
    this.host = host; this.port = port || 6801; this.pending = null; this.buf = Buffer.alloc(0);
  }
  open() {
    return new Promise((resolve,reject) => {
      const socket = this.socket = net.createConnection({host:this.host,port:this.port});
      const timeout = setTimeout(() => { socket.destroy(); reject(Error('Connection timeout')); }, 2000);
      socket.once('connect', () => {clearTimeout(timeout); socket.setNoDelay(true); resolve();});
      socket.on('error', e => { clearTimeout(timeout); reject(e); this.fail(e); });
      socket.on('close', () => { clearTimeout(timeout); reject(Error('Connection closed')); this.fail(Error('Connection closed')); });
      socket.on('data', b => { try { this.onData(b); } catch(e) { this.fail(e); socket.destroy(); } });
    });
  }
  fail(e) {
    if (this.pending) {
      const p = this.pending; this.pending = null; clearTimeout(p.timer); p.reject(e);
    }
  }
  finish(value) {
    const p = this.pending; this.pending = null; clearTimeout(p.timer); p.resolve(value);
  }
  onData(b) {
    this.buf = Buffer.concat([this.buf,b]);
    if (this.buf.length > 8192) throw Error('Receive limit');
    let frame;
    while ((frame = parseFrame(this.buf))) {
      this.buf = frame.rest;
      const p = this.pending;
      if (!p || frame.control !== 1 || frame.payload.length < 3) continue;
      const x = frame.payload;
      if (x[0] !== 0x12 || x[1] !== 0xf4) continue;
      const u = x.slice(2);
      if (u.length >= 3 && u[0] === 0x7f && u[1] === (p.mode==='obd'?0x01:0x22)) {
        if (u[2] === 0x78) continue; // pending: bounded by original timeout
        this.finish({value:null, error:'DME refused 0x'+u[2].toString(16), nrc:u[2]}); continue;
      }
      const offset=p.mode==='obd'?2:3;
      if(p.mode==='obd') {if(u[0]!==0x41||u[1]!==p.channel.pid)continue;}
      else if(u[0]!==0x62||u[1]!==0xf4||u[2]!==p.channel.pid)continue;
      if(u.length!==offset+p.channel.bytes){this.finish({value:null,error:'Unexpected data length'});continue;}
      const value=p.channel.decode(u.slice(offset));
      this.finish({value:Number.isFinite(value)?value:null,error:Number.isFinite(value)?null:'Invalid data'});
    }
  }
  read(key, mode) {
    mode=mode||'uds';
    if (!this.socket || this.socket.destroyed) return Promise.reject(Error('Not connected'));
    if (this.pending) return Promise.reject(Error('One request at a time'));
    let packet;
    try { packet = encode(key,mode); } catch(e) {return Promise.reject(e);}
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => { this.fail(Error('Read timeout')); this.socket.destroy(); }, 1500);
      this.pending = {channel:key==='probe'?PROBE:CHANNELS[key],mode,resolve,reject,timer};
      this.socket.write(packet);
    });
  }
  close() { if(this.socket) this.socket.destroy(); this.fail(Error('Closed')); }
}
async function snapshot(host, port, keys, cancel) {
  const link=cancel&&cancel.link;
  let client=link&&link.client;
  if(client&&(client.host!==host||client.port!==port||client.socket.destroyed)){
    client.close();client=null;
  }
  if(!client)client=new Client(host,port);
  const result = {};
  const mode=cancel&&cancel.mode||'uds';
  if (cancel) cancel.close = () => client.close();
  let reading=null;
  try {
    if (cancel && cancel.stopped) return result;
    if(link)link.client=client;
    if(!client.socket)await client.open();
    const requested = keys || Object.keys(CHANNELS);
    const reads = [];
    for (const k of requested) {
      for (const key of (k === 'boost' ? ['map','baro'] : [k])) {
        if ((key==='probe'&&mode==='obd'||CHANNELS[key] && typeof CHANNELS[key].pid === 'number') && reads.indexOf(key) === -1) reads.push(key);
      }
    }
    // Pair fresh MAP and BARO first. Revisit MAP midway through long sweeps.
    const boost=requested.indexOf('boost')>=0;
    if(boost&&requested[0]==='boost'){
      const rest=reads.filter(k=>k!=='map'&&k!=='baro');
      reads.length=0;
      reads.push('map','baro',...rest);
      if(rest.length>=4)reads.splice(4,0,'map');
    }
    for (const key of reads) {
      const wait=client.nextRead-Date.now();
      if(wait>0)await new Promise(r=>setTimeout(r,wait));
      if (cancel && cancel.stopped) break;
      // Recheck the session guard before every read, not just at connection start.
      if (cancel && cancel.guard && !cancel.guard()) throw Error('Monitor paused');
      reading=key;
      client.nextRead=Date.now()+40;
      result[key] = await client.read(key,mode);
      reading=null;
      if(cancel&&cancel.onSample&&!cancel.stopped)cancel.onSample(key,result[key]);
      if(key==='baro')client.baroAt=Date.now();
      if(boost&&(key==='map'||key==='baro')&&result.map&&result.baro){
        const map=result.map.value,baro=result.baro.value;
        if(Number.isFinite(map)&&Number.isFinite(baro)&&baro>0&&Date.now()-client.baroAt<=1000){
          result.boost={value:(map-baro)*0.1450377377,error:null};
        }else{
          result.boost={value:null,error:'MAP/baro unavailable'};
        }
        if(cancel&&cancel.onSample&&!cancel.stopped)cancel.onSample('boost',result.boost);
      }
    }
  } catch(e) {result.error = e.message;if(reading)result.failedKey=reading;}
  finally {
    if(!link||result.error||cancel.stopped){
      client.close();
      if(link&&link.client===client)link.client=null;
    }
    if(cancel)cancel.close=null;
  }
  return result;
}
module.exports = {CHANNELS, encode, parseFrame, Client, snapshot};
