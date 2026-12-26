const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});try{
 const page=await browser.newPage({viewport:{width:1280,height:850}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto('http://127.0.0.1:4173');
 await page.getByRole('button',{name:'Новая заявка'}).click();
 await page.locator('[name=name]').fill('Smoke Test');await page.locator('[name=phone]').fill('901234567');await page.locator('[name=destination]').fill('Dubai');await page.locator('[name=amount]').fill('888');await page.getByRole('button',{name:'Сохранить'}).click();
 await page.getByText('Smoke Test',{exact:true}).waitFor();await page.getByRole('button',{name:'AI помощник'}).click();await page.getByText('Smoke Test',{exact:false}).waitFor();await page.locator('[data-propose]').last().click();await page.getByText('Задача создана',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Задачи',exact:false}).first().click();await page.getByRole('button',{name:'Завершить'}).click();await page.getByText('Выполнено',{exact:true}).waitFor();
 await page.reload();await page.getByText('Smoke Test',{exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Клиенты'}).click();await page.getByText('Smoke Test',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'mobile overflow');
 assert.deepEqual(errors,[]);console.log('PASS: desktop create, proposal approval, task complete, persistence, mobile contact list, no uncaught errors');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
