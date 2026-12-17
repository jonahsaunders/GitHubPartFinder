#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {readFileSync,writeFileSync,mkdirSync,appendFileSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {parseBom} from './bom.js';
import {check,exitCode} from './check.js';
import {save,markdown} from './report.js';
import {sample} from './demo.js';
import {serve} from './mcp.js';
import {workflow} from './workflow.js';

const help = [
  'GitHubPartFinder | Node.js 22+',
  '  partfinder demo [--out DIR]',
  '  partfinder check bom.csv [--boards 10] [--extra 5] [--sources jlcpcb,digikey,mouser]',
  '                   [--json] [--out DIR] [--previous report.json] [--gate never|short|incomplete]',
  '  partfinder lookup MPN [--lcsc C123] [--qty 1] [--json]',
  '  partfinder init [--bom bom.csv] [--boards 10] [--extra 5] [--pages] [--direct]',
  '  partfinder mcp [--report partfinder-report/report.json] [--bom bom.csv] [--offline]',
  'Optional credentials: MOUSER_API_KEY, DIGIKEY_CLIENT_ID + DIGIKEY_CLIENT_SECRET, LCSC_API_KEY + LCSC_API_SECRET.'
].join('\n');

function previous(file,required) {
  try {return JSON.parse(readFileSync(file,'utf8'));}
  catch (error) {
    if (!required && error.code==='ENOENT') return;
    throw Error('Cannot read previous report: '+file);
  }
}
function actionInput(name) {return process.env['INPUT_'+name.toUpperCase()] || undefined;}
function fromAction() {
  return Object.fromEntries(['bom','boards','extra','sources','out','gate'].map(k=>[k,actionInput(k)]));
}

export async function run(argv,action=false) {
  const options = {};
  for (const name of ['lcsc','qty','boards','extra','sources','out','previous','gate','bom','report']) options[name]={type:'string'};
  for (const name of ['help','pages','direct','json','offline']) options[name]={type:'boolean'};
  const {values,positionals:[cmd,arg,...rest]}=action ? {values:fromAction(),positionals:['check']} :
    parseArgs({args:argv,allowPositionals:true,options});
  if (!cmd || values.help || cmd==='help') return console.log(help);
  const sources = values.sources?.split(',').map(v=>v.trim().toLowerCase());
  const out = resolve(values.out || 'partfinder-report');
  const settings={boards:values.boards,extra:values.extra,sources};
  if (cmd==='mcp') return serve({report:values.report||join(out,'report.json'),bom:values.bom,sources,offline:values.offline});
  if (values.offline && cmd!=='demo') throw Error('--offline applies to mcp only. Use demo for synthetic data.');
  if (cmd==='init') {
    const yaml=workflow({...values,sources});
    const dir='.github/workflows';
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'partfinder.yml'),yaml,{flag:'wx'});
    console.log('Created .github/workflows/partfinder.yml for '+(values.bom || 'bom.csv')+'.');
    console.log('Check the main branch name before committing.');
    if(values.pages) console.log('Enable Pages from GitHub Actions. This publishes the full report as the repository site.');
    return;
  }
  if (!['check','lookup','demo'].includes(cmd) || rest.length) throw Error(help);
  const demo=cmd==='demo';
  let input;
  if (demo) {
    const data=sample();
    input=data.parts;
    settings.providers=data.providers;
    settings.demo=true;
    settings.boards??=10;
  } else if (cmd==='lookup') {
    input=[{mpn:arg,lcsc:values.lcsc,qty:values.qty}];
  } else {
    input=parseBom(readFileSync(arg || values.bom || 'bom.csv','utf8'));
  }
  if (cmd!=='lookup') settings.previous=previous(values.previous||join(out,'report.json'),!!values.previous);
  const r=await check(input,settings);
  const status=exitCode(r,values.gate || 'never');
  if (cmd!=='lookup' || values.out) save(r,out);
  if (action) {
    const outputs={...r.summary,changes:r.changes.length,supplier_changes:r.supplierChanges.length,boards:r.boards};
    appendFileSync(process.env.GITHUB_OUTPUT,Object.entries(outputs).map(([k,v])=>k+'='+v+'\n').join(''));
    const md=markdown(r);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,Buffer.byteLength(md)>950000 ?
      md.slice(0,2000)+'\n\nSee report.json for the full table.' : md);
    console.log(r.summary.ready+'/'+r.lines.length+' lines ready. '+r.summary.errors+' provider errors.');
  } else console.log(values.json ? JSON.stringify(r,null,2) : markdown(r));
  process.exitCode=status;
}

if (process.argv[1] && fileURLToPath(import.meta.url)===realpathSync(process.argv[1])) run(process.argv.slice(2)).catch(error=>{
  console.error('PartFinder: '+error.message);
  process.exitCode=2;
});
