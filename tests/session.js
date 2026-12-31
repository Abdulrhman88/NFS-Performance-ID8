'use strict';
const fs=require('fs'),assert=require('assert');
const root='../dist/nfs_performance/source/javascript/';
const src=fs.readFileSync(require.resolve(root+'kit/mgu'),'utf8');
const spec=require('../apps/nfs_performance/app.json');
const bind=new Function('listSheet','SPEC','settingsRows','qrLogSheet','LOG_FILE',
 src.match(/function wireSettings[\s\S]*?\n}\n/)[0]+'\nreturn wireSettings;')(
 require(root+'kit/sheet').listSheet,spec,[],require(root+'kit/qrlog').qrLogSheet,'test.log');
const handlers={};let sheet;
const ctx={ui:{id8:true,comp:()=>true,onClick:(k,f)=>handlers[k]=f,cells:()=>{}},
 settings:{schema:[spec.settings[0]],display:()=>'BMW',onChange(){},shown:()=>true},
 display:{openSheet(s){sheet=s;return true;}}};
(async()=>{
 await bind(ctx);
 ctx.sessionReport=require(root+'telemetry').session();
 ctx.sessionReport.note('rail','no reply',351);
 handlers.BTN_SETTINGS();
 const names=sheet.rows().map(x=>x.label);
 assert.deepStrictEqual(names.slice(-3),['App log','Clear QR log','QR log']);
 sheet.focus=names.length-1;sheet.choose();
 assert.strictEqual(sheet.child.contents().length,1);
 assert(ctx.sessionReport.text().includes('rail'));
 sheet.child=null;sheet.focus--;sheet.choose();
 assert(!ctx.sessionReport.text().includes('rail'));
 assert.strictEqual(sheet.child.contents().length,1);
 console.log('PASS: settings QR report and clear, one page before and after reset');
})().catch(e=>{console.error(e);process.exit(1)});
