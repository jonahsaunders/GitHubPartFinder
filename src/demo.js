// Synthetic inventory exercises transitions without any network traffic.
export function sample() {
  const rows = [
    ['STM32F103C8T6','C8734',1,['U1'],[145,820,42], [1.53,8.1,8.6]],
    ['0603WAF1002T5E','C25804',2,['R1','R2'],[36000,3200,7400],[0.002,0.01,0.01]],
    ['CC0603KRX7R9BB104','C14663',3,['C1','C2','C3'],[5600,815,130],[0.005,0.04,0.05]],
    ['NE555DR','C7593',1,['U2'],[2,0,4],[0.13,0.35,0.39]],
    ['USB4105-GF-A','',1,['J1'],[null,120,32],[null,0.68,0.89]],
    ['BME280','',1,['U3'],[null,null,0],[null,null,4.57]],
    ['SS14','',1,['D1'],[4800,500,790],[0.04,0.2,0.21]],
    ['LM1117MPX-3.3','',1,['U4'],[65,420,0],[0.55,0.72,0.9]]
  ];
  const providers = {};
  for (const [i,id] of ['jlcpcb','digikey','mouser'].entries()) {
    providers[id] = {via:'sample',async lookup(query) {
      const [mpn,code,,,stocks,prices] = rows.find(r=>r[0]===query || r[1]===query);
      if (stocks[i] === null) return {offers:[]};
      return {offers:[{mpn,sku:i===0 && code ? code : 'DEMO-'+mpn,stock:stocks[i],
        breaks:[[1,prices[i]]],step:1,min:1,estimate:true}]};
    }};
  }
  return {providers,parts:rows.map(([mpn,lcsc,qty,refs])=>({mpn,lcsc,qty,refs}))};
}
