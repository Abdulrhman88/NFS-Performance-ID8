'use strict';
const assert = require('assert');
const { smooth } = require('../kit/runtime/gauges');
const original = Date.now;
let time = 0;
Date.now = () => time;
try {
    for (const fps of [10, 20, 30, 60]) {
        for (const [a,b] of [[0,7000],[25,0],[1,0.8],[-1,1],[90,110],[100,0]]) {
            const k = [fps,a,b].join('/');
            let x = smooth(k,a);
            const start = time;
            let reached = 0;
            for(let i=1;i<=fps;i++){
                time = start + Math.round(i*1000/fps);
                const y = smooth(k,b);
                assert((y-x)*(b-y) >= -1e-10);
                const fraction = (y-a)/(b-a);
                if(i===1) assert(fraction>0 && fraction<0.55);
                if(!reached && fraction>=0.9) reached = time-start;
                x = y;
            }
            assert(reached>0 && reached<=200);
            if(a===0) console.log(fps+' fps, 90% at '+reached+' ms');
            time+=17;
            const midway=smooth(k,a);
            time+=17;
            const reversed=smooth(k,b);
            assert(Math.abs(reversed-b)<Math.abs(midway-b));
            assert.strictEqual(smooth(k,null),null);
            assert.strictEqual(smooth(k,a),a);
            time+=600;
            assert.strictEqual(smooth(k,b),b);
        }
    }
} finally { Date.now = original; }
