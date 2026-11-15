/** Individual moulded town toys. All windows, water and indicators are plastic; no extra lights. */
import * as THREE from 'three';
import type { Skin } from '../contracts';
import type { BuildingModel } from './buildings';
import { Kit } from './parts/kit';
const TEAL='#2f918b', CREAM='#ffe3a3', CORAL='#e0583f', BLUE='#2f7fd6', GOLD='#ffd23a';
function toy(skin: Skin, name: string, draw: (p: ReturnType<Kit['part']>)=>void): BuildingModel {
  const root=new THREE.Group(); root.name=name; const k=new Kit(name,skin); const p=k.part('body',root); draw(p); p.done();
  const studs:THREE.Group[]=[];
  for(let i=0;i<2;i++){const g=new THREE.Group();const part=k.part(`level-${i}`,g);part.box([.18,.12,.18],[-.18+i*.36,.17,.9],GOLD).done();root.add(g);studs.push(g);g.visible=false;}
  const gauge:THREE.Group[]=[];
  if(name==='city_tower')for(let i=0;i<4;i++){const g=new THREE.Group();k.part(`water-${i}`,g).box([.4,.13,.09],[0,1.95+i*.27,.88],TEAL).done();root.add(g);gauge.push(g);}
  const windows=new THREE.Group();root.add(windows);
  if(name==='city_house')for(const x of [-1,1])k.part(`window-${x}`,windows).box([.5,.5,.04],[x,1.25,.88],{c:CREAM,glow:true}).done();
  const chairs:THREE.Group[]=[];
  if(name==='city_dining')for(let i=0;i<2;i++){const g=new THREE.Group();k.part(`chair-${i}`,g).box([.55,.12,.4],[i?-1:1,.5,-1],GOLD).done();root.add(g);chairs.push(g);g.visible=false;}
  const porch=new THREE.Group(),awning=new THREE.Group();root.add(porch,awning);
  if(name==='city_house'){
    const p=k.part('porch',porch);p.box([3.5,.12,.5],[0,.25,1.1],CREAM);for(const x of [-1.25,1.25]){p.box([.65,.12,.35],[x,.55,1.1],TEAL);p.box([.35,.35,.35],[x,.35,1.1],CORAL);}p.done();
    const a=k.part('awning',awning);a.box([3.6,.14,.5],[0,2.1,1.1],CORAL);for(const x of [-1.6,1.6])a.box([.12,1.8,.12],[x,1.2,1.2],CREAM);a.done();
  }
  let time=0;
  return {root,update(dt,tick){time+=dt;studs.forEach((s,i)=>s.visible=i<(tick.level??0));chairs.forEach((s,i)=>s.visible=i<(tick.level??0));porch.visible=(tick.level??0)>0;awning.visible=(tick.level??0)>1;gauge.forEach((s,i)=>s.visible=i<Math.ceil((tick.waterFill??.5)*4));windows.visible=tick.night>.3&&!!tick.power?.on;if(name==='city_well'&&tick.power?.on)root.rotation.z=Math.sin(time*5)*.006;}};
}
export const createCityHall=(skin:Skin)=>toy(skin,'city_hall',p=>{
  p.box([2.8,.2,2.8],[0,.1,0],TEAL);p.box([2,1.5,1.5],[0,.95,-.3],CREAM);p.box([2.6,.22,2],[0,1.8,-.3],CORAL);
  p.box([.6,1,.1],[0,.7,.5],TEAL);p.box([.12,1.1,.12],[.8,2.25,-.3],GOLD);p.box([.7,.4,.08],[1.1,2.5,-.3],BLUE);
  p.box([.6,.6,.12],[-.65,1.15,.5],BLUE);p.box([1.4,.15,.6],[0,.3,1],CREAM);
});
export const createCityHouse=(skin:Skin)=>toy(skin,'city_house',p=>{
  p.box([3.7,.2,2.7],[0,.1,0],TEAL);p.box([3.1,1.7,1.9],[0,1.05,-.2],CREAM);
  for(let i=0;i<4;i++)p.box([3.7-i*.45,.24,2.5-i*.35],[0,2+i*.22,-.2],CORAL);
  p.box([.65,1.3,.1],[0,.85,.8],TEAL);for(const x of [-1,1]){p.box([.6,.6,.12],[x,1.25,.8],BLUE);p.box([.7,.15,.25],[x,.9,.9],GOLD);}
  p.box([.4,.7,.4],[1.1,2.5,-.5],CREAM);p.box([1,.12,.5],[0,.3,1.1],CREAM);
});
export const createCityDining=(skin:Skin)=>toy(skin,'city_dining',p=>{
  p.box([3.8,.12,2.8],[0,.06,0],TEAL);
  for(const x of [-1,1]){p.box([1.2,.15,.8],[x,.9,0],CREAM);p.box([.2,.8,.2],[x,.45,0],CORAL);p.box([.55,.12,.4],[x,.5,1],GOLD);p.box([.3,.06,.3],[x,1,0],BLUE);}
  for(const x of [-1.7,1.7])p.box([.12,2,.12],[x,1,-1],CORAL);
  for(let x=0;x<8;x++)p.box([.48,.14,1.2],[-1.68+x*.48,2.1,-.8],x%2?CREAM:CORAL);
});
export const createCityKitchen=(skin:Skin)=>toy(skin,'city_kitchen',p=>{
  p.box([2.8,.18,1.8],[0,.09,0],TEAL);p.box([2.5,.9,1.3],[0,.65,0],CREAM);p.box([2.7,.15,1.5],[0,1.2,0],CORAL);
  p.box([.8,.65,.1],[-.65,.7,.7],TEAL);p.box([.7,.08,.7],[.65,1.3,0],BLUE);p.box([.65,.45,.65],[.65,1.55,0],GOLD);p.box([.8,.08,.8],[.65,1.82,0],TEAL);
  p.box([.25,1.4,.25],[-1,1.8,-.5],BLUE);p.box([.45,.14,.45],[-1,2.5,-.5],CREAM);
});
export const createCityWell=(skin:Skin)=>toy(skin,'city_well',p=>{
  p.box([1.8,.2,1.8],[0,.1,0],TEAL);for(const x of [-.6,.6])p.box([.2,1.7,.2],[x,1,0],CORAL);
  p.box([1.6,.18,.7],[0,1.9,0],CREAM);p.box([1.2,.7,1.2],[0,.55,0],BLUE);p.box([.6,.45,.6],[0,1,0],GOLD);p.box([.18,.5,.18],[.8,.8,0],TEAL);p.box([.5,.15,.15],[.6,1.1,0],TEAL);
});
export const createCityTower=(skin:Skin)=>toy(skin,'city_tower',p=>{
  p.box([1.8,.2,1.8],[0,.1,0],TEAL);for(const x of [-.6,.6])for(const z of [-.6,.6])p.box([.2,1.8,.2],[x,1,z],CREAM);
  p.box([1.6,1.3,1.6],[0,2.4,0],BLUE);p.box([1.8,.2,1.8],[0,3.15,0],CORAL);p.box([.2,1.7,.2],[.8,1.5,0],BLUE);
  for(let i=0;i<4;i++)p.box([.45,.17,.08],[0,1.95+i*.27,.82],CREAM);
});
export const createCityPipe=(skin:Skin)=>toy(skin,'city_pipe',p=>{
  p.box([.8,.18,.8],[0,.09,0],TEAL);p.box([.3,.7,.3],[0,.5,0],BLUE);p.box([.75,.25,.25],[0,.8,0],BLUE);p.box([.45,.12,.45],[0,1,0],GOLD);
});
export const createCityRoad=(skin:Skin)=>toy(skin,'city_road',p=>{
  p.box([1.9,.08,1.9],[0,.04,0],TEAL);for(const x of [-.5,.5])for(const z of [-.5,.5])p.box([.85,.06,.85],[x,.1,z],CREAM);
});
