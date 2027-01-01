'use strict';
// Exercise the actual software frame writer in isolation without BMW SDK.
const assert = require('assert'), path = require('path'), fs = require('fs');
const code = fs.readFileSync(require.resolve('../kit/runtime/mgu'), 'utf8');
const section = code.slice(code.indexOf('let lastRamFailure'),code.indexOf('// The SDK can swallow'));
const image = code.slice(code.indexOf('    _image(name, img, cell) {'),code.indexOf('\n}',code.indexOf('    _image(name, img, cell) {')));
let time = 90000, ram = true, writes = 0, persistent = 0, logs = 0;
const fake = {
    readdirSync:()=>[], mkdirSync(){},chmodSync(){},renameSync(){},existsSync:()=>false,
    appendFileSync(){logs++;},
    writeFileSync(file){
        if (file.startsWith('/ram/') && !ram) throw Error('RAM unavailable');
        if (file.startsWith('/disk/')) persistent++;
        writes++;
    }
};
class Clock extends Date {static now(){return time;}}
const ui = new Function('fs','path','Date','log',
    "const RUN_TAG='test',LOG_FILE='log',FRAME_DIR='/ram',RHMI_RES='/disk';"+section+";return {fileLog,"+image+"};"
)(fake,path,Clock,{info(){},warn(e){throw Error(e);}});
const rb={async createResourceHandles(){},getResourceHandle:f=>f,async destroyResourceHandles(){}};
Object.assign(ui,{_img:{},timing:{png:0,push:0},rhmi:{getResourceBundle:()=>rb},comp:()=>({async setValue(){}})});
const draw = n => ui._image('main',{d:Buffer.from([n]),png:()=>Buffer.from([n])});
(async()=>{
    await draw(0);
    const buf = ui._img.main.lastPx;
    await draw(0);assert.equal(writes,1);
    await draw(1);assert.strictEqual(buf,ui._img.main.lastPx);
    ram=false;
    for(let i=0;i<20;i++){await draw(i);time+=50;}
    assert.equal(persistent,4);
    ram=true;time+=60000;await draw(55);
    assert.equal(persistent,4);assert.equal(writes,7);
    const before=logs;
    for(let i=0;i<500;i++)ui.fileLog('INFO','example');
    ui.fileLog('FATAL','example');
    assert(logs-before<=121 && logs-before>=120);
    console.log('PASS: frame deduplication, buffer reuse, fallback write cap, RAM recovery, log budget');
})().catch(e=>{console.error(e);process.exit(1);});
