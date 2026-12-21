const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const base=process.env.BASE || "http://localhost:3786";
(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL});
 try{
 for (const pocket of [true,false]){
  const p=await browser.newPage({viewport:{width:390,height:840}});
  p.setDefaultTimeout(18000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route("**/api/**",r=>r.fulfill({json:{user:null,perByn:{},items:[],categories:[],brands:[],genders:[]}}));
  await p.route("https://telegram.org/**",r=>r.fulfill({contentType:"application/javascript",body:"window.Telegram={WebApp:{initData:'fixture',ready(){},expand(){}}}"}));
  await p.goto(base+(pocket?"/telegram":"/settings"),{waitUntil:"domcontentloaded",timeout:60000});
  const notice=p.locator('[data-chrome=cookie]');
  await notice.getByText("Понятно",{exact:true}).click();
  await notice.waitFor({state:"hidden"});
  if(pocket)await p.getByRole("link",{name:"Настройки",exact:true}).first().click();
  await p.getByRole("heading",{name:"Настройки",exact:true}).first().waitFor();
  const logo=p.locator('header a[aria-label="ichiba — на главную"]').first();
  await logo.waitFor();
  if(pocket){
    await p.reload({waitUntil:"domcontentloaded"});
    await p.locator('header a[href="/telegram"]').first().waitFor();
    assert.equal(await p.locator('footer').count(),0);
  }
  assert.equal(await logo.getAttribute('href'),pocket?'/telegram':'/');
  await logo.click();
  await p.waitForURL(base+(pocket?'/telegram':'/'),{waitUntil:"domcontentloaded"});
  await p.waitForTimeout(1250);
  assert.equal(new URL(p.url()).pathname,pocket?'/telegram':'/');
  assert.deepEqual(errors,[]);
  console.log(pocket?'Pocket':'Website','ok');
  await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
