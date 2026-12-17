import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {sample} from '../src/demo.js';
import {check} from '../src/check.js';
import {server} from '../src/mcp.js';
import {badge,csv,html,markdown,save} from '../src/report.js';
import {workflow} from '../src/workflow.js';

const cli=resolve('src/cli.js');
test('offline MCP explicitly disables all catalog calls',async()=>{
  const answer=server({offline:true,bom:'a.csv'});
  const names=(await answer({jsonrpc:'2.0',id:1,method:'tools/list'})).result.tools.map(t=>t.name);
  assert.deepEqual(names,['read_report']);
  const res=await answer({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'check_parts',arguments:{parts:[{mpn:'abc'}]}}});
  assert.equal(res.error.code,-32602);
});
const call=(args,cwd,opts={})=>execFileSync(process.execPath,[cli,...args],{encoding:'utf8',cwd,...opts});
function temp(t) {
  const dir=mkdtempSync(join(tmpdir(),'partfinder-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('demo and MCP stdio round trip without credentials or network',t=>{
  const cwd=temp(t);
  const r=JSON.parse(call(['demo','--json'],cwd));
  assert.equal(r.summary.ready,6);
  for(const file of ['report.json','index.html','badge.svg','report.md','parts.csv',r.lines[0].badge])
    assert.ok(existsSync(join(cwd,'partfinder-report',file)));
  const messages=[
    {id:0,method:'initialize',params:{protocolVersion:'2025-06-18'}},
    {method:'notifications/initialized'},
    {id:1,method:'tools/list'},
    {id:2,method:'tools/call',params:{name:'read_report',arguments:{status:'attention'}}},
    {id:3,method:'tools/call',params:{name:'read_report',arguments:{path:'secret.txt'}}},
    {id:4,method:'ping'}
  ].map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n');
  const [hello,list,read,injection,ping]=call(['mcp'],cwd,{input:messages+'\n'}).trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(hello.result.protocolVersion,'2025-06-18');
  assert.deepEqual(list.result.tools.map(t=>t.name),['read_report','check_parts']);
  assert.equal(read.result.structuredContent.lines.length,2);
  assert.equal(injection.error.code,-32602);
  assert.equal(ping.id,4);
});
test('MCP can analyze one part or recheck the configured BOM without writing',async t=>{
  const cwd=temp(t),bom=join(cwd,'a.csv'),report=join(cwd,'report.json');
  const {providers,parts}=sample();
  writeFileSync(bom,'MPN,Qty\nNE555DR,1');
  const answer=server({bom,report,providers});
  const call=(name,args)=>answer({id:'a',jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args}});
  assert.equal((await call('check_project',{boards:10})).result.structuredContent.summary.short,1);
  assert.equal((await call('check_parts',{parts:[parts[0]]})).result.structuredContent.summary.ready,1);
  assert.equal((await call('check_parts',{parts:[]})).result.isError,true);
  assert.equal(existsSync(report),false);
});
test('hostile fields cannot inject HTML, SVG, spreadsheet formulas or Markdown rows',async t=>{
  const {providers,parts}=sample();
  const r=await check(parts,{providers});
  const row=r.lines[0];
  row.mpn='=1+2</script><script>alert(1)</script>|';
  row.refs=['<img onerror="alert(1)">'];
  assert.ok(!html(r).includes('<img onerror'));
  assert.equal(html(r).match(/<script>/g).length,1);
  assert.ok(!badge(r,row).includes('<script>'));
  assert.ok(csv(r).includes('"\x27=1+2'));
  assert.ok(markdown(r).includes('\\|'));
  const out=temp(t);
  save(r,out);
  assert.match(row.badge,/^parts\/[0-9a-f]{20}\.svg$/);
});
test('workflow templates stay synchronized and init refuses to overwrite files',t=>{
  const cwd=temp(t);
  for(const pages of [false,true]) {
    const example=readFileSync(pages ? 'examples/pages.yml' : 'examples/partfinder.yml','utf8');
    assert.equal(example.replaceAll('\r\n','\n'),workflow({pages,boards:10,extra:5}));
    assert.equal(example.includes('pages: write'),pages);
    assert.ok(!example.includes('secrets.'));
  }
  assert.throws(()=>workflow({bom:'a"\nextra.yml'}));
  call(['init','--direct','--pages','--bom','boards/main.csv'],cwd);
  const path=join(cwd,'.github/workflows/partfinder.yml');
  assert.match(readFileSync(path,'utf8'),/secrets\.DIGIKEY_CLIENT_SECRET/);
  const retry=spawnSync(process.execPath,[cli,'init'],{cwd});
  assert.equal(retry.status,2);
  assert.match(readFileSync(path,'utf8'),/boards\/main.csv/);
});
test('the Action entry point writes numeric outputs, honors selected suppliers and fails the requested gate',t=>{
  const cwd=temp(t);
  const summary=join(cwd,'summary'),out=join(cwd,'output');
  writeFileSync(join(cwd,'bom.csv'),'MPN,Qty\nTEST-1,3');
  writeFileSync(join(cwd,'mock.mjs'),"globalThis.fetch=async()=>Response.json({components:[{mfr:'TEST-1',lcsc:1,stock:2}]})");
  const r=spawnSync(process.execPath,['--import','./mock.mjs',resolve('src/action.js')],{cwd,encoding:'utf8',
    env:{...process.env,INPUT_BOM:'bom.csv',INPUT_SOURCES:'jlcpcb',INPUT_GATE:'short',INPUT_BOARDS:'2',
      GITHUB_OUTPUT:out,GITHUB_STEP_SUMMARY:summary}});
  assert.equal(r.status,1,r.stderr);
  assert.match(readFileSync(out,'utf8'),/status=short/);
  assert.match(readFileSync(summary,'utf8'),/TEST-1 \| 6 \| 2 \| Short/);
});
