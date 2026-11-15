import { describe, expect, it } from 'vitest';
import { RECIPES } from './recipes';
import { advanceEvent, advanceJob, barter, buyProduct, cancelEvent, cancelJob, finishMeal, freshCity, launchEvent, mealPrice, newCityObject, normalCity, offerEvent, reserveEvent, reserveMeal, startJob, stockCount, transfer, upgrade, type Wallet, type Resident } from './city';
import { fillWater, takeWater, waterNetworks, type WaterNode } from './water';
import { freshSave, migrate } from '../systems/save';
const wallet=():Wallet=>({coins:100,inv:{},city:freshCity()});
describe('town transactions and repeated economy',()=>{
  it('runs ten complete bought-ingredient cycles without consuming reserves or duplicating payment',()=>{
    const w=wallet(),k=newCityObject(w.city,'city_kitchen'),d=newCityObject(w.city,'city_dining'),h=newCityObject(w.city,'city_house');
    const recipe=Object.values(RECIPES)[0];
    const resident:Resident={id:1,home:h.uid,race:'gnome',hunger:60,meal:null};w.city.residents.push(resident);
    for(let cycle=0;cycle<10;cycle++){
      for(const id of recipe.needs){expect(buyProduct(w,id)).toBe(true);expect(transfer(w.inv,k.stock,id,1)).toBe(true);}
      expect(startJob(k,recipe)).toBe(true);expect(startJob(k,recipe)).toBe(false);
      expect(advanceJob(k,8,true,()=>true)).toBe(true);expect(advanceJob(k,8,true,()=>true)).toBe(false);
      for(let n=0;n<3;n++){
        expect(transfer(k.stock,d.stock,recipe.dish,1)).toBe(true);resident.hunger=60;
        expect(reserveMeal(w.city,resident,d)).toBe(true);expect(reserveMeal(w.city,resident,d)).toBe(false);
        resident.meal!.left=0;expect(finishMeal(w,resident)).toBe(mealPrice(recipe.dish));expect(finishMeal(w,resident)).toBe(0);
      }
      expect(stockCount(k.stock)+stockCount(d.stock)).toBe(0);
    }
    expect(w.coins).toBeGreaterThan(100);
  });
  it('holds products through power/water loss and refunds only once before completion',()=>{
    const w=wallet(),k=newCityObject(w.city,'city_kitchen'),r=Object.values(RECIPES)[0];
    for(const id of r.needs)k.stock[id]=(k.stock[id]??0)+1;
    expect(startJob(k,r)).toBe(true);expect(advanceJob(k,100,false,()=>true)).toBe(false);expect(advanceJob(k,100,true,()=>false)).toBe(false);
    cancelJob(k);cancelJob(k);expect(stockCount(k.stock)).toBe(r.needs.length);
  });
  it('refuses overdraw and keeps album/quest inventory outside trades',()=>{
    const w=wallet();w.inv={key_gold:1,flower_blue:1};
    expect(barter(w,'key_gold','apple')).toBe(false);expect(barter(w,'flower_blue','apple')).toBe(true);expect(barter(w,'flower_blue','apple')).toBe(false);
    expect(transfer(w.inv,{},'apple',-1)).toBe(false);
    const house=newCityObject(w.city,'city_house');w.coins=0;expect(upgrade(w,house)).toBe(false);expect(house.level).toBe(0);
  });
  it('resumes jobs, water and meals in the same instances across serialization',()=>{
    const w=wallet(),k=newCityObject(w.city,'city_kitchen'),h=newCityObject(w.city,'city_house');
    const r=Object.values(RECIPES)[0];for(const id of r.needs)k.stock[id]=(k.stock[id]??0)+1;startJob(k,r);k.level=2;
    w.city.packed.push(k.uid);const t=newCityObject(w.city,'city_tower');t.water=42;
    const restored=normalCity(JSON.parse(JSON.stringify(w.city)));
    expect(restored.objects[k.uid]).toEqual(k);expect(restored.packed).toEqual([k.uid]);expect(restored.objects[t.uid].water).toBe(42);expect(newCityObject(restored,'city_house').uid).not.toBe(h.uid);
  });
  it('repeats events indefinitely and never pays on replay, while cancellation refunds preparation once',()=>{
    const w=wallet(),r=Object.values(RECIPES)[0];w.inv[r.dish]=100;
    offerEvent(w.city,'lunch',r.dish);reserveEvent(w);cancelEvent(w);cancelEvent(w);expect(w.inv[r.dish]).toBe(100);
    for(let n=0;n<10;n++){
      expect(offerEvent(w.city,'lunch',r.dish)).toBe(true);reserveEvent(w);
      expect(launchEvent(w,false)).toBe(false);expect(launchEvent(w,true)).toBe(true);expect(cancelEvent(w)).toBe(false);
      expect(advanceEvent(w,30,false)).toBe(false);expect(advanceEvent(w,30,true)).toBe(true);expect(advanceEvent(w,30,true)).toBe(false);
    }
    expect(w.city.eventsDone).toBe(10);
  });
  it('migrates an old rich game without changing its progress or inventory',()=>{
    const old={...freshSave(),v:28,city:undefined,coins:9999,inv:{apple:32},artifacts:['golden_poles']};
    const next=migrate(old);expect(next.city).toEqual(freshCity());expect(next.coins).toBe(9999);expect(next.inv).toEqual({apple:32});expect(next.artifacts).toEqual(old.artifacts);
  });
  it('preserves fractional water and a full upgraded kitchen on loading',()=>{
    const s=freshCity(),tank=newCityObject(s,'city_tower'),k=newCityObject(s,'city_kitchen');tank.water=59.96;k.level=2;k.stock.apple=60;
    const loaded=normalCity(JSON.parse(JSON.stringify(s)));expect(loaded.objects[tank.uid].water).toBe(59.96);expect(loaded.objects[k.uid].stock.apple).toBe(60);
  });
});
describe('water conservation',()=>{
  const node=(uid:string,x:number,capacity=0,water=0,source=false):WaterNode=>({uid,x,z:0,capacity,water,source,powered:true});
  it('fills only actual storage and cannot allocate the same water twice',()=>{
    const nodes=[node('pump',0,0,0,true),node('tank',5,10),node('kitchen',10)];const nets=waterNetworks(nodes);
    expect(nets).toEqual([[0,1,2]]);fillWater(nodes,nets[0],100);expect(nodes[1].water).toBe(10);
    expect(takeWater(nodes,nets[0],6)).toBe(true);expect(takeWater(nodes,nets[0],6)).toBe(false);expect(nodes[1].water).toBe(4);
  });
  it('keeps remaining water with a tank after disconnect and stops generation without power',()=>{
    const nodes=[node('pump',0,0,0,true),node('tank',5,10,4)];nodes[0].powered=false;fillWater(nodes,[0,1],30);expect(nodes[1].water).toBe(4);
    nodes[1].x=30;expect(waterNetworks(nodes)).toEqual([[0],[1]]);expect(takeWater(nodes,[0],1)).toBe(false);expect(takeWater(nodes,[1],4)).toBe(true);
  });
});
