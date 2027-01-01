// Run after both --preview-only builds. No car, SDK or network needed.
'use strict';
const assert = require('assert'), path = require('path'), fs = require('fs'), os = require('os');
const {headUnit} = require('../kit/tools/hu-stub');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const log = [];
function setup(id) {
    const hu = headUnit(path.resolve('dist',id), {fresh:true, dataDir:fs.mkdtempSync(path.join(os.tmpdir(),'mgu-test-')),
        sets:{source:'dme',boostSource:'dme',demo:'off',welcome:false},image:async()=>{}});
    let visible=false, focus=true, vis, foc, panic=[], reply;
    const c=hu.ctx, s=c.signals, fields={};
    c.app={on(){}};
    Object.assign(c.ui,{isVisible:()=>visible,hasFocus:()=>focus,onVisible:f=>vis=f,onFocus:f=>foc=f});
    c.onPanic=f=>panic.push(f);
    s.watch=async(iface,i,h)=>{
        Object.assign(fields,h);
        return {iface,available:true,shutdown(){}};
    };
    s.proxy=async()=>({});
    s.on=async(p,n,f)=>reply=f;
    s.onAvailable=async(p,f)=>f(true);
    s.call=async(p,n,r)=>{
        assert([1,6,9,34].includes(r.serviceID));
        log.push(id);
        setTimeout(()=>reply({udsResponse:[0,0,0,0,0,0,r.targetAddress,0,0,127,r.serviceID,49]}),5);
        return 'NO_ERROR';
    };
    hu.start();
    return {
        show(on){visible=on;vis('MAIN',on);},
        focus(on){focus=on;foc('MAIN',on);},
        power(n){fields.powerStateDetailed(n);},
        ignition(n){fields.VehicleCondition({statusConditionVehicle:n});},
        panic(on){panic.forEach(f=>f(on));},
        async run(){
            await hu.loopFn();
            await sleep(15);
            if(fields.statusCarSpeed2) fields.statusCarSpeed2({speedVehicleCentreOfGravity:640});
            fields.statusEngineSpeed2({actualValueRPMEngineCrankshaft:6000});
            await hu.loopFn();
            await sleep(220);
        }
    };
}
(async()=>{
    const top=setup('top_performance'), nfs=setup('nfs_performance');
    await sleep(50);
    for(const a of [top,nfs]) {a.ignition(10);a.power(99);}
    const idle=async()=>{const n=log.length;await sleep(650);assert.equal(log.length,n,'unexpected background request');};
    await idle();
    for(const [app,id] of [[top,'top_performance'],[nfs,'nfs_performance']]){
        app.show(true);
        const start=log.length;
        await app.run();
        assert(log.length>start && log.slice(start).every(x=>x===id),id+' must be the sole reader');
        app.focus(false);await idle();
        app.focus(true);
        const resume=log.length;
        await app.run();assert(log.length>resume,id+' did not resume');
        app.power(0);await idle();
        app.power(99);app.ignition(2);await idle();
        app.ignition(10);app.panic(true);await idle();
        app.show(false);app.panic(false);await idle();
    }
    console.log('PASS two dashboards: preload, foreground, focus loss, resume, sleep, parking, Stop all, hidden');
    process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
