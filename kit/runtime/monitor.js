'use strict';
const {watchCondition,watchPower} = require('./condition');

// One per app instance. Keep passive state notifications so a stopped app can
// resume without polling the car. The preview stub has no native app object.
module.exports = function monitor(ctx) {
    const ui = ctx.ui;
    let shown = !ctx.app || ui.isVisible('MAIN');
    let focused = !ui.hasFocus || ui.hasFocus('MAIN');
    let power = true, vehicle = true, panic = false, state;
    let enabled = shown && focused, generation = 0;
    const listeners = [];
    function update() {
        const next = shown && focused && vehicle && power && !panic;
        if (enabled === next) return;
        enabled = next;
        generation++;
        listeners.forEach(fn => fn(enabled));
    }
    ui.onVisible((name, on) => {
        if (name !== 'MAIN') return;
        shown = on;
        if (on) focused = !ui.hasFocus || ui.hasFocus('MAIN');
        update();
    });
    if (ui.onFocus) ui.onFocus((name,on) => {
        if (name === 'MAIN') { focused = on; update(); }
    });
    if (ctx.onPanic) ctx.onPanic(on => { panic = on; update(); });
    watchCondition(ctx.signals, ctx.log, n => {
        state = n;
        vehicle = n === 7 || n === 8 || n === 10;
        update();
    }, {strict:true});
    watchPower(ctx.signals, ctx.log, on => { power = on; update(); }, {distinguishSleep:true});
    if (ctx.signals && ctx.signals.holdPolls) ctx.signals.holdPolls(() => !enabled);
    return {
        get active() { return enabled; },
        get state() { return state; },
        get generation() { return generation; },
        onChange(fn) { listeners.push(fn); }
    };
};
