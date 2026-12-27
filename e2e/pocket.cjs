// Run the client dev server on localhost:3786. All API responses and Telegram are synthetic.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
try{
for(const role of ['seller','brand','empty','admin']){
 const p=await b.newPage({viewport:{width:role==='seller'?320:390,height:820}});
 p.setDefaultTimeout(30000);
 const errors=[]; p.on('pageerror',e=>errors.push(e.message));
 let saved=false,swiped=false;
 await p.route('**/*',r=>{
 const u=new URL(r.request().url());
 if(u.hostname!=='localhost')return r.abort();
 if(!u.pathname.startsWith('/api/'))return r.continue();
 const alerts={connected:true,mode:'instant',off:[],muted:[],groups:[{id:'prices',label:'Цены',actions:[{code:'price_changed',label:'Изменение цены'}]}]};
 if(r.request().method()==='PATCH'&&u.pathname.endsWith('pocket-alerts'))saved=r.request().postDataJSON().mode==='hourly';
 if(u.pathname==='/api/swipe')swiped=true;
 const json={
 '/api/meta':{categories:[],genders:[],sizes:{ALPHA:[],RU:[],SHOE_EU:[],JEANS_W:[]},conditions:[],colors:[],materials:[],styleTags:[],cities:[],brands:[]},
 '/api/swipe':{},
 '/api/swipe/deck':{items:[1,2,3].map(i=>({id:'item-'+i,title:u.searchParams.get('market')+' '+i,price:150,seller:{username:'test'},condition:'GOOD',size:'M'}))},
 '/api/auth/me':{user:{id:role,username:'adam',role:role==='admin'?'ADMIN':'USER',isBrand:role==='brand',brandName:role==='brand'?'Studio Minsk':null,telegram:{linked:true}}},
 '/api/users/me/seller-dashboard':u.searchParams.get('section')==='likes'?{items:[{id:'1',title:'Куртка',count:28}],hasMore:false}:role==='empty'?{chats:0,requests:0,offers:0,likes:0}:{chats:3,requests:1,offers:0,likes:28,latestLike:1700000000000},
 '/api/users/me/pocket':{stock:{PUBLISHED:12,DRAFT:1},weeklyLikes:11,draft:{id:'draft1',title:'Пальто'},followers:32,sales:4,handover:role==='empty'?0:2,favorites:7,following:5,purchases:[{id:'42',number:100,status:'IN_TRANSIT',seller:{username:'sam'}}]},
 '/api/admin/session':{ok:true},'/api/admin/pocket-alerts':alerts,
 '/api/admin/stats':{completedWeek:42,gmvWeek:123,users:321,newUsers:7,publishedWeek:123,openReports:4,listingsByStatus:{},dealsByStatus:{}}
 }[u.pathname];
 return r.fulfill({status:json?200:404,json:json||{}});
 });
 await p.route('https://telegram.org/**',r=>r.fulfill({contentType:'application/javascript',body:"window.Telegram={WebApp:{initData:'fixture',ready(){},expand(){}}}"}));
 await p.goto('http://localhost:3786/telegram'+(role==='admin'?'?next=%2Fadmin':''),{waitUntil:'domcontentloaded',timeout:90000});
 try{
 if(role==='admin'){
 await p.locator('summary').filter({hasText:'Журнал в Telegram'}).click();
 await p.getByText('Раз в час',{exact:true}).click();
 await p.getByText('Сохранить',{exact:true}).first().click();
 await p.getByText('Настройки сохранены').waitFor();
 await p.getByRole('link', {name: 'Споры', exact: true}).waitFor();
 assert(saved);
 }else{
 await p.getByText(role==='brand'?'Новые подписчики':'В резерве',{exact:true}).waitFor();
 assert.equal(await p.getByText('Админка',{exact:true}).count(),0);
 await p.getByText('Понятно',{exact:true}).first().click({timeout:2000}).catch(()=>{});
 if(process.env.PREVIEW) {
   await p.addStyleTag({content:'nextjs-portal{display:none!important}'});
   await p.waitForTimeout(500);
   await p.screenshot({path:process.env.PREVIEW+'/'+role+'-pocket.png'});
 }
 assert.equal(await p.locator('[data-chrome=app-bar]:visible').count(),0);
 assert.equal(await p.getByText('Предложения цены').count(),0);
 assert.equal(await p.getByText('Дела магазина').count(),role==='empty'?0:1);
 assert.equal(await p.getByText('Лайки за 28 дней').count(),role==='empty'?0:1);
 assert.equal(await p.getByText('Продолжить черновик').locator('..').locator('..').getAttribute('href'),'/sell?draft=draft1');
 if(role==='empty'){
 await p.getByText('＋ Выставить вещь',{exact:true}).first().click();
 await p.getByRole('button',{name:'Добавить фото',exact:true}).first().waitFor();
 await p.getByRole('button',{name:'Сделать фото',exact:true}).first().waitFor();
 }else{
 if(role==='seller'){
   await p.getByText('Лайки за 28 дней').click();
   await p.getByText('Куртка',{exact:true}).waitFor();
   await p.getByText('← Мой магазин').click();
   await p.locator('a[href="/telegram/chats"]').waitFor();
   assert.equal(await p.getByText('Лайки за 28 дней').count(),0);
 }
 await p.getByRole('button',{name:'Покупки',exact:true}).click();
 await p.getByText(/№ 100/).waitFor();
 await p.getByText('brands 1',{exact:true}).first().waitFor();
 await p.getByRole('button',{name:'Нравится',exact:true}).click();
 await p.getByText('brands 1',{exact:true}).first().waitFor({state:'hidden'});
 assert(swiped);
 await p.getByRole('button',{name:'Вторичка',exact:true}).click();
 await p.getByText('resale 1',{exact:true}).first().waitFor();
 }
 }
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]); console.log(role,'ok');
 }catch(e){console.log(role,p.url(),(await p.locator('body').innerText()).slice(0,450));throw e}
 await p.close();
}
}finally{await b.close()}
})().catch(e=>{console.log(e.message);process.exitCode=1})