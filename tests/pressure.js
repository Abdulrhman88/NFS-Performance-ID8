const assert=require('assert');
const {measuredKpa,turboPsi}=require('../dist/nfs_performance/source/javascript/dme');
for(const bad of [null,[127,1,49],[65,112,1,36,0,0,0],[65,112,3,0,0,0],[65,112,3,0,0,255,255]])
 assert.strictEqual(measuredKpa(bad),null);
assert.strictEqual(measuredKpa([65,112,3,12,128,36,0]),288);
assert.strictEqual(turboPsi(null,94),null);
assert.strictEqual(turboPsi(288,94).toFixed(1),'28.1');
console.log('PASS actual vs commanded, invalid response, high range');
