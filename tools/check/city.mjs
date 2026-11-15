import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { findShell } from '../lib/shell.mjs';
import fs from 'node:fs/promises';
await fs.mkdir('design-lab/city',{recursive:true});
await fs.writeFile('design-lab/city/blank.html','<!doctype html><title>City fixture</title>');
const server=await createServer({server:{host:'127.0.0.1',port:5297,hmr:false,watch:null},logLevel:'error'});await server.listen();
const base=server.resolvedUrls.local[0];
const browser=await chromium.launch({executablePath:findShell(),headless:true,args:[`--use-angle=${process.platform==='win32'?'d3d11':'swiftshader'}`,'--enable-unsafe-swiftshader','--mute-audio']});
const page=await browser.newPage({viewport:{width:1280,height:800}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
try{
 await page.goto(base+'design-lab/city/blank.html');
 await page.evaluate(async()=>{const {freshSave}=await import('/src/systems/save.ts');const s=freshSave();s.tales.done=['fish'];s.kit.windmill=1;s.coins=200;s.inv={apple:20,cherry:20,potato:20,carrot:20};localStorage.setItem('koto-tales-save',JSON.stringify(s));});
 await page.goto(base+'?autostart=1&mute=1&tier=0');
 await page.waitForFunction(()=>window.__koto?.state.playing,{},{timeout:120000});
 await page.waitForFunction(()=>window.__koto.city.save.unlocked);
 for(const id of ['city_hall','city_house','city_dining','city_kitchen','city_well','city_tower','windmill']){
  await page.evaluate(id=>{window.__kotoKit.give(id);window.__kotoKit.pick(id);},id);await page.waitForTimeout(300);await page.evaluate(()=>window.__kotoKit.place());await page.waitForTimeout(800);await page.evaluate(id=>window.__kotoKit.to(id),id);await page.waitForTimeout(300);
 }
 await page.evaluate(()=>window.__kotoKit.to('city_kitchen'));await page.waitForTimeout(300);await page.evaluate(()=>window.__kotoKit.give('generator'));await page.evaluate(()=>window.__kotoKit.pick('generator'));await page.waitForTimeout(300);await page.evaluate(()=>window.__kotoKit.place());await page.waitForTimeout(1500);
 await page.evaluate(()=>window.__kotoKit.to('city_house'));await page.waitForTimeout(300);await page.evaluate(()=>window.__kotoKit.give('generator'));await page.evaluate(()=>window.__kotoKit.pick('generator'));await page.waitForTimeout(300);await page.evaluate(()=>window.__kotoKit.place());await page.waitForTimeout(800);
 await page.evaluate(()=>window.__koto.city.step(20));
 const home=await page.evaluate(()=>window.__koto.city.buildings.find(b=>b.id==='city_house').uid);
 await page.evaluate(uid=>window.__koto.city.open(uid),home);
 const act=async(label)=>{await page.getByRole('button',{name:label,exact:true}).first().click();await page.getByRole('button',{name:'Підтвердити',exact:true}).click();};
 await act('Запросити сусіда');await page.getByRole('button',{name:'Закрити',exact:true}).click();if(await page.evaluate(()=>window.__koto.city.save.residents.length)!==1)throw Error('Resident could not move in');
 await page.evaluate(()=>window.__koto.city.step(20));
 const kitchen=await page.evaluate(()=>window.__koto.city.buildings.find(b=>b.id==='city_kitchen').uid);
 await page.evaluate(uid=>window.__koto.city.open(uid),kitchen);
 await act('Передати: Вишні');await act('Передати: Вишні');
 // Cooking choices are on later pages, with explicit recipe ingredients in the confirmation row.
 while(!(await page.getByRole('button',{name:'Вареники з вишнями',exact:true}).count()))await page.getByRole('button',{name:'Наступні',exact:true}).click();
 await act('Вареники з вишнями');await page.getByRole('button',{name:'Закрити',exact:true}).click();await page.evaluate(()=>window.__koto.city.step(15));
 await page.evaluate(uid=>window.__koto.city.open(uid),kitchen);
 for(let i=0;i<3;i++)await act('Забрати: Вареники з вишнями');await page.getByRole('button',{name:'Закрити',exact:true}).click();
 const dining=await page.evaluate(()=>window.__koto.city.buildings.find(b=>b.id==='city_dining').uid);
 await page.evaluate(uid=>window.__koto.city.open(uid),dining);for(let i=0;i<3;i++)await act('Передати: Вареники з вишнями');await page.getByRole('button',{name:'Закрити',exact:true}).click();
 await page.evaluate(()=>window.__koto.city.step(40));
 const earned=await page.evaluate(()=>window.__koto.city.save.earned);if(earned<1)throw Error('Resident did not finish real meal');
 await page.evaluate(uid=>window.__koto.city.open(uid),kitchen);await act('Передати: Вишні');await act('Передати: Вишні');
 while(!(await page.getByRole('button',{name:'Вареники з вишнями',exact:true}).count()))await page.getByRole('button',{name:'Наступні',exact:true}).click();
 await act('Вареники з вишнями');await page.getByRole('button',{name:'Закрити',exact:true}).click();await page.evaluate(()=>window.__koto.city.step(15));
 await page.evaluate(uid=>window.__koto.city.open(uid),kitchen);for(let i=0;i<3;i++)await act('Забрати: Вареники з вишнями');await page.getByRole('button',{name:'Закрити',exact:true}).click();
 await page.evaluate(()=>window.__koto.city.open());await page.getByRole('button',{name:'Події',exact:true}).click();await act('Обід для гостей');await act('Передати страви для свята');await act('Почати');await page.getByRole('button',{name:'Закрити',exact:true}).click();
 await page.evaluate(()=>window.__koto.city.step(20));await page.screenshot({path:'design-lab/city/event.png'});await page.evaluate(()=>window.__koto.city.step(20));
 if(await page.evaluate(()=>window.__koto.city.save.eventsDone)!==1)throw Error('event did not finish');
 await page.evaluate(()=>dispatchEvent(new Event('pagehide')));await page.reload();await page.waitForFunction(()=>window.__koto?.state.playing,{},{timeout:120000});
 if(await page.evaluate(()=>window.__koto.city.save.eventsDone)!==1)throw Error('event lost on reload');
 await page.evaluate(()=>window.__koto.city.step(2));
 for(let n=0;n<2;n++){
  await page.evaluate(()=>{window.__kotoKit.to('city_house');window.__kotoKit.give('city_house');window.__kotoKit.pick('city_house');});await page.waitForTimeout(300);await page.evaluate(()=>window.__kotoKit.place());await page.waitForTimeout(700);
 }
 await page.evaluate(()=>window.__koto.city.step(20));
 const houses=await page.evaluate(()=>window.__koto.city.buildings.filter(b=>b.id==='city_house').map(b=>b.uid));
 for(const uid of houses){
  await page.evaluate(uid=>window.__koto.city.open(uid),uid);
  const n=await page.evaluate(uid=>window.__koto.city.save.residents.filter(r=>r.home===uid).length,uid);
  for(let i=n;i<2;i++)await act('Запросити сусіда');await page.getByRole('button',{name:'Закрити',exact:true}).click();
 }
 if(await page.evaluate(()=>window.__koto.city.save.residents.length)!==6)throw Error('Full three-house town did not accept six neighbours');
 const tank=await page.evaluate(()=>window.__koto.city.buildings.find(b=>b.id==='city_tower').uid);
 await page.evaluate(()=>window.__kotoKit.to('city_tower'));await page.waitForTimeout(300);await page.evaluate(uid=>window.__koto.city.open(uid),tank);await act('У набір');await page.waitForTimeout(700);
 if(!(await page.evaluate(uid=>window.__koto.city.save.packed.includes(uid),tank)))throw Error('Tank instance lost on packing');
 if((await page.evaluate(uid=>window.__koto.city.save.objects[uid].water,tank))<50)throw Error('Tank water lost on packing');
 await page.evaluate(()=>window.__kotoKit.pick('city_tower'));await page.waitForTimeout(300);await page.evaluate(()=>window.__kotoKit.place());await page.waitForTimeout(700);await page.evaluate(()=>window.__koto.city.step(2));
 if(!(await page.evaluate(uid=>window.__kotoKit.state.placed.some(b=>b.uid===uid),tank)))throw Error('Placing tank created a different instance');
 await page.evaluate(()=>window.__koto.city.open());await page.getByRole('button',{name:'Наступні',exact:true}).click();
 const gardensBefore=await page.evaluate(()=>window.__kotoKit.state.kit.garden??0);await act('Грядка');
 if((await page.evaluate(()=>window.__kotoKit.state.kit.garden??0))!==gardensBefore+1)throw Error('Garden purchase did not reach the existing kit');
 await page.getByRole('button',{name:'Закрити',exact:true}).click();
 const frameSample=await page.evaluate(()=>new Promise(resolve=>{const gaps=[];let last=performance.now();const programs=window.__koto.perf.programs;const frame=now=>{gaps.push(now-last);last=now;if(gaps.length<120)requestAnimationFrame(frame);else{gaps.sort((a,b)=>a-b);resolve({frames:gaps.length,median:gaps[60],worst:gaps.at(-1),newPrograms:window.__koto.perf.programs-programs});}};requestAnimationFrame(frame);}));
 const result=await page.evaluate(()=>({residents:window.__koto.city.save.residents.length,earned:window.__koto.city.save.earned,events:window.__koto.city.save.eventsDone,water:window.__koto.city.water,perf:window.__koto.perf}));
 await fs.writeFile('design-lab/city/results.json',JSON.stringify({...result,frameSample},null,2));console.log('CITY',JSON.stringify({...result,frameSample}));
 await page.screenshot({path:'design-lab/city/world.png'});
 await page.evaluate(()=>window.__koto.city.open());
 for(const [w,h] of [[1280,800],[1024,600],[844,390],[390,844]]){
  await page.setViewportSize({width:w,height:h});await page.waitForTimeout(250);await page.screenshot({path:`design-lab/city/ui-${w}.png`});
  const outside=await page.locator('.city-plate').evaluate(el=>{const b=el.getBoundingClientRect();return b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight;});if(outside)throw Error('city plate outside '+w);
 }
 console.log('ERRORS',errors);if(errors.length)throw Error(errors.join('\n'));
}finally{await browser.close();await server.close();}
