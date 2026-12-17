import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBom,group} from '../src/bom.js';
import {check,exitCode} from '../src/check.js';
import {providers,publicData,digiData,mouserData,retailData} from '../src/providers.js';

const part = {mpn:'A-101',qty:2};
const item = (stock,fields={})=>({mpn:part.mpn,stock,sku:'C42',...fields});
const source = (...offers)=>({via:'mock',async lookup(){return {offers};}});
const run = (jlc,dk,opts={})=>check([part],{providers:{jlcpcb:source(...jlc),digikey:source(...dk)},...opts});
const json = value=>new Response(JSON.stringify(value));

test('KiCad and JLCPCB designators, duplicate demand, BOM marker, quotes, multiline cells and DNP',()=>{
  const csv='\ufeffDesignator,MPN,LCSC Part #,DNP,Comment\r\n"R1,R2",a-101,C42,,"two ""quoted""\nlines"\r\nR3,A-101,,,x\r\nR4,,,yes,x';
  assert.deepEqual(parseBom(csv),[{...part,lcsc:'C42',qty:3,refs:['R1','R2','R3']}]);
  assert.equal(parseBom('Comment,Designator,Footprint,LCSC Part #\n10k,"R1,R2",0603,C25804')[0].qty,2);
});
test('TSV, semicolon, aliases and explicit quantity',()=>{
  assert.equal(parseBom('Manufacturer Part Number\tQuantity\nA-101\t12')[0].qty,12);
  assert.equal(parseBom('MPN;Qty\nabc;0\nxyz;2')[0].mpn,'XYZ');
});
test('no silent missing demand, malformed CSV or identifier conflicts',()=>{
  for(const text of ['','Value,Qty\n10k,2','MPN,Qty\nABC,2.3','MPN,Qty\nABC,-1',
    'MPN,Qty\n"x,1','MPN,Qty\n,2','MPN,Refs\nA,R1-R3','MPN,LCSC\nA,C1\nB,C1',
    'MPN,LCSC\nA,C1\nA,C2','MPN,Qty\nx,1,2']) assert.throws(()=>parseBom(text),text);
  assert.throws(()=>group([{mpn:{}}]));
});
test('handles larger than 40-line projects',async()=>{
  const parts=Array.from({length:148},(_,i)=>({mpn:'P-'+i}));
  const r=await check(parts,{providers:{mouser:{via:'mock',lookup:mpn=>({offers:[{mpn,stock:1}]})}}});
  assert.equal(r.summary.ready,148);
});
test('resolve C-codes before grouping and never double count stock',async()=>{
  let calls=0;
  const r=await check([{lcsc:'C42'},part],{providers:{jlcpcb:{via:'test',lookup(q){
    assert.equal(q,'C42');calls++;return {offers:[item(2)]};
  }},digikey:source(item(1))}});
  assert.equal(calls,1);
  assert.equal(r.lines[0].need,3);
  assert.equal(r.summary.short,1);
});
test('no pooling across suppliers or package variants',async()=>{
  const r=await run([item(1),item(1)],[item(1)]);
  assert.equal(r.summary.short,1);
  assert.equal(exitCode(r,'short'),1);
  assert.equal(exitCode(r,'never'),0);
});
test('an MPN suffix is a different part, unknown data cannot mean zero',async()=>{
  const r=await run([item(500,{mpn:'A-101TR'})],[item(0)]);
  assert.equal(r.summary.unknown,1);
  assert.equal(exitCode(r,'incomplete'),2);
  assert.equal(exitCode(r,'short'),0);
  assert.equal((await run([item(5,{stale:true})],[item(null)])).summary.unknown,1);
  assert.equal((await run([item(0)],[item(0)])).summary.short,1);
});
test('code and MPN must agree',async()=>{
  const r=await check([{...part,lcsc:'C42'}],{providers:{jlcpcb:source(item(20,{mpn:'B'}))}});
  assert.equal(r.lines[0].offers[0].reason,'MPN mismatch');
});
test('quantity breaks, MOQ and order multiples change the cheapest valid source',async()=>{
  const r=await run([item(50,{min:50,breaks:[[1,1],[50,0.5]]})],
    [item(24,{step:4,breaks:[[1,1.50],[20,0.75],[100,0.50]]})],{boards:10,extra:5});
  assert.equal(r.lines[0].need,21);
  assert.equal(r.lines[0].offers[1].order,24);
  assert.equal(r.lines[0].pick,'digikey');
  assert.equal(r.summary.subtotal,18);
});
test('sufficient stock without pricing remains available, excluded from price coverage',async()=>{
  const r=await run([item(3)],[]);
  assert.equal(r.summary.ready,1);
  assert.equal(r.summary.priced,0);
  assert.equal(r.lines[0].cost,null);
});
test('assembly only excludes independent retailers',async()=>{
  assert.equal((await run([item(1)],[item(100)],{sources:['jlcpcb']})).summary.short,1);
  await assert.rejects(run([],[],{sources:['lcsc']}));
  await assert.rejects(run([],[],{boards:0}));
});
test('supplier transitions remain visible when a second supplier covers demand',async()=>{
  const previous=await run([item(5)],[item(5)]);
  const r=await run([item(0)],[item(8,{sku:'different'})],{previous});
  assert.equal(r.summary.ready,1);
  assert.equal(r.changes.length,0);
  assert.equal(r.supplierChanges[0].id,'jlcpcb');
  assert.equal(r.lines[0].offers[0].stockDelta,-5);
  assert.equal(r.lines[0].offers[1].stockDelta,undefined);
});
test('history, transitions, scope, retention and escaping demo mode',async()=>{
  const initial=await run([item(3)],[]);
  const next=await run([item(0)],[item(0)],{previous:initial});
  assert.deepEqual(next.changes,[{part:part.mpn,from:'ready',to:'short'}]);
  assert.equal(next.history.length,2);
  next.history=Array(100).fill(next.history[0]);
  assert.equal((await run([],[],{previous:next})).history.length,90);
  assert.equal((await run([],[],{previous:next,boards:2})).history.length,1);
  assert.equal((await run([],[],{previous:next,demo:true})).history.length,1);
});
test('public response formats, stale marker and blanks',()=>{
  const jlc=publicData('jlcpcb',{components:[{mfr:part.mpn,lcsc:42,price:0.12,stock:0,is_basic:true}]})[0];
  assert.deepEqual([jlc.sku,jlc.stock,jlc.library],['C42',0,'Basic']);
  const dk=publicData('digikey',{stale:true,components:[{mfr:'ABC',supplier_part_number:'DK',stock:''}]})[0];
  assert.equal(dk.stale,true); assert.equal(dk.stock,null);
  assert.throws(()=>publicData('digikey',{}));
});
test('DigiKey stock counts belong to packages',()=>{
  const offers=digiData({Product:{ManufacturerProductNumber:'ABC',QuantityAvailable:1000,
    ProductVariations:[{DigiKeyProductNumber:'CUT',QuantityAvailableforPackageType:5},
      {DigiKeyProductNumber:'REEL',MinimumOrderQuantity:1000}]}});
  assert.equal(offers[0].stock,5);
  assert.equal(offers[1].stock,null);
});
test('C-code with a price and no stock stays unknown and retains the catalog timestamp',async()=>{
  const offers=publicData('jlcpcb',{components:[{mfr:'0603WAF1002T5E',lcsc:25804,stock:null,
    price:0.0052,stock_checked_at:'2026-12-14T01:44:14.000Z'}]});
  const r=await check([{lcsc:'C25804'}],{providers:{jlcpcb:source(...offers)}});
  assert.equal(r.lines[0].status,'unknown');
  assert.equal(r.lines[0].offers[0].stockCheckedAt,'2026-12-14T01:44:14.000Z');
  assert.equal(r.summary.priced,0);
});
test('Mouser rejects errors and non-USD prices without dropping stock',()=>{
  assert.throws(()=>mouserData({Errors:[{Code:1}]}));
  const [o]=mouserData({SearchResults:{Parts:[{ManufacturerPartNumber:'A',Availability:'2,333 In Stock',
    PriceBreaks:[{Currency:'EUR',Quantity:1,Price:'€3.50'},{Currency:'USD',Quantity:10,Price:'$0.32'}]}]}});
  assert.deepEqual(o.breaks,[[10,0.32]]);
  assert.equal(o.stock,2333);
});
test('LCSC retail validates signed response and package details',()=>{
  const [o]=retailData({code:200,result:{products:[{lcscProductNumber:'C1',manufacturerProductNumber:'PART',
    minimumOrderQuantity:5,incrementQuantity:5,productPrice:{quantityAvailable:32,currency:'USD',
    standardPricing:[{breakQuantity:5,unitPrice:0.05}]}}]}},false);
  assert.deepEqual([o.sku,o.stock,o.min,o.step],['C1',32,5,5]);
  assert.throws(()=>retailData({code:4003},true));
});
test('public adapters query JSON and encode reserved MPN characters',async()=>{
  const urls=[];
  const p=providers({},async (url,options)=>{
    urls.push(new URL(url));assert.equal(options.headers.Accept,'application/json');
    return json({components:[{mfr:'A/B+3',stock:12,lcsc:105,price:0.2,supplier_part_number:'P3'}]});
  });
  const r=await check([{mpn:'A/B+3'}],{providers:p});
  assert.equal(urls.length,3);assert.ok(urls.every(url=>url.searchParams.get('q')==='A/B+3'));
  assert.ok(r.lines[0].offers.every(o=>o.status==='ready'));
});
test('official APIs use isolated credentials, retail distinct from JLCPCB',async()=>{
  const calls=[];
  const p=providers({DIGIKEY_CLIENT_ID:'id',DIGIKEY_CLIENT_SECRET:'secret',MOUSER_API_KEY:'key',
    LCSC_API_KEY:'user',LCSC_API_SECRET:'hidden'},async (url,options)=>{
    calls.push([url,options]);
    if (url.includes('token')) return json({access_token:'bearer',expires_in:300});
    if (url.includes('digikey')) return json({Product:{ManufacturerProductNumber:part.mpn,QuantityAvailable:5}});
    if (url.includes('mouser')) return json({SearchResults:{Parts:[]}});
    if (url.includes('api.lcsc')) return json({code:200,result:{lcscProductNumber:'C42',
      manufacturerProductNumber:part.mpn,productPrice:{quantityAvailable:1}}});
    return json({components:[]});
  });
  const r=await check([{...part,lcsc:'C42'}],{providers:p});
  assert.equal(r.lines[0].pick,'digikey');
  assert.equal(r.lines[0].offers[3].status,'short');
  const lcsc=calls.find(([u])=>u.includes('api.lcsc'));
  assert.match(lcsc[1].headers.signature,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(lcsc).includes('hidden'));
  assert.equal(calls.find(([u])=>u.includes('productdetails')&&u.includes('digikey'))[1].headers.Authorization,'Bearer bearer');
  assert.ok(!JSON.stringify(r).includes('secret'));
});
test('fail closed on provider failure and redact tokens',async()=>{
  const r=await check([part],{providers:providers({MOUSER_API_KEY:'PRIVATE'},async()=>new Response('PRIVATE',{status:403}))});
  assert.equal(r.summary.errors,3);
  assert.equal(exitCode(r,'never'),2);
  assert.ok(!JSON.stringify(r).includes('PRIVATE'));
});
