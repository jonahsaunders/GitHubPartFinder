// Optional isolated regression test for the generated page. No running server needed.
// Install Playwright for development only. Pass a PNG path to capture a documentation preview.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {sample}=require('../src/demo.js');
const {check}=require('../src/check.js');
const {html}=require('../src/report.js');

async function run() {
  const {parts,providers}=sample();
  const report=await check(parts,{providers,boards:10,demo:true});
  report.checkedAt='2026-12-17T09:00:00.000Z';
  const browser=await chromium.launch({headless:true,executablePath:process.env.TEST_CHROMIUM || undefined});
  try {
    const tab=await browser.newPage({viewport:{width:1240,height:1040},offline:true});
    const errors=[];
    tab.on('pageerror',e=>errors.push(e.message));
    await tab.setContent(html(report));
    assert.equal(await tab.locator('tbody:visible').count(),8);
    if (process.argv[2]) await tab.screenshot({path:process.argv[2],fullPage:true});
    await tab.locator('[data-filter="short"]').click();
    assert.equal(await tab.locator('tbody:visible').count(),1);
    await tab.locator('tbody:visible button').click();
    assert.equal(await tab.locator('.inside:visible a').count(),3);
    await tab.locator('input').fill('missing-part');
    assert.ok(await tab.locator('#empty').isVisible());
    await tab.locator('[data-filter="all"]').click();
    await tab.locator('input').fill('U1');
    assert.equal(await tab.locator('tbody:visible').count(),1);
    await tab.setViewportSize({width:390,height:840});
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
    assert.deepEqual(errors,[]);
    console.log('Dashboard tests passed.');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1});
