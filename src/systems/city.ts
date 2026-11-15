/** Town runtime: saved economy, visible neighbours and bounded local water/navigation. */
import * as THREE from 'three';
import type { CharacterModel, ItemId } from '../contracts';
import type { Ctx } from '../core/ctx';
import { events } from '../core/events';
import { BUILDINGS } from '../content/buildings';
import { PRODUCTS, RECIPES } from '../content/recipes';
import { ITEMS } from '../content/items';
import { CITY, CITY_KINDS, CITY_PRICES, CITY_GARDEN_PRICE, CITY_START, PRODUCT_PRICES, TRADE_ITEMS, advanceEvent, advanceJob, barter, buyProduct, cancelEvent, cancelJob, finishMeal, isCity, isDish, launchEvent, newCityObject, offerEvent, reserveEvent, reserveMeal, spend, startJob, transfer, upgrade, type CityKind, type CityObject, type Resident } from '../content/city';
import { fillWater, takeWater, waterNetworks, type WaterNode } from '../content/water';
import { CityPlate, type CityChoice, type CityView } from '../ui/city';
import { tappedInBox } from '../ui/worldTap';
import { voice } from '../voice/voice';
import type { LineId } from '../content/lines';
import { sfx } from '../voice/sfx';
import { writeSave } from './save';
import { addToKit, owned, packAway, pushHud, selectedBuilding, standingWhere, working, type Standing } from './kit';
import { playingSpeakers } from './kit';
import { cityPath } from './cityPaths';
import { setCitySafe } from './citySafety';
import { updatePower } from './power';

interface Actor { model:CharacterModel; pos:THREE.Vector3; path:[number,number][]; target:string; action:string }
interface State { plate:CityPlate; tab:number; selected:string|null; actors:Map<number,Actor>; tick:number; nodes:WaterNode[]; nets:number[][]; roads:Standing[]; buildings:Standing[]; pipes:THREE.InstancedMesh; signature:string; ready:Set<string>; prompt:string; shown:number; food:Map<string,{dish:ItemId;root:THREE.Group}> }
const states=new WeakMap<Ctx,State>();
const image=(id:string)=>`${import.meta.env.BASE_URL}hud/${id}.png`;
const say=(id:LineId)=>voice.say(id,{priority:6,interrupt:true});
const door=(s:Standing)=>new THREE.Vector3(s.centre.x,s.rec.y,s.rec.z+s.card.size[1]+.7);
const cityBuildings=()=>standingWhere(c=>isCity(c.id));
const local=(ctx:Ctx,s:Standing)=>!!ctx.house && s.centre.distanceTo(ctx.house.centre)<CITY.radius;

export function initCity(ctx:Ctx):void {
  const placedIds=new Set(ctx.save.placed.flatMap(p=>p.uid?[p.uid]:[]));
  ctx.save.city.packed=ctx.save.city.packed.filter(uid=>!placedIds.has(uid));
  for(const o of Object.values(ctx.save.city.objects))if(!placedIds.has(o.uid)&&!ctx.save.city.packed.includes(o.uid))ctx.save.city.packed.push(o.uid);
  for(const kind of CITY_KINDS)ctx.save.kit[kind]=Math.max(ctx.save.kit[kind]??0,ctx.save.city.packed.filter(uid=>ctx.save.city.objects[uid]?.kind===kind).length);
  const pipes=new THREE.InstancedMesh(new THREE.CylinderGeometry(.065,.065,1,5),new THREE.MeshBasicMaterial({color:0x2f7fd6}),256);
  pipes.count=0;pipes.frustumCulled=false;ctx.scene.add(pipes);
  const state:State={plate:null!,tab:0,selected:null,actors:new Map(),tick:0,nodes:[],nets:[],roads:[],buildings:[],pipes,signature:'',ready:new Set(),prompt:'city_confirm',shown:0,food:new Map()};
  state.plate=new CityPlate(on=>ctx.hud.onPause?.(on),tab=>{state.tab=tab;},()=>{events.emit('coins:changed',{coins:ctx.save.coins});pushHud(ctx);writeSave(ctx.save);sfx.play('click');});states.set(ctx,state);
  // Put the neighbour models into the scene under the title so their shared shaders are prepared.
  for(let i=0;i<CITY.residents+2;i++){
    const race=(['elf','gnome','robot'] as const)[i%3];const model=ctx.models.character({kind:'parts',id:`${race}_1`});
    model.root.visible=false;ctx.scene.add(model.root);state.actors.set(i+1,{model,pos:new THREE.Vector3(),path:[],target:'',action:''});
  }
}
function object(ctx:Ctx,s:Standing):CityObject {
  if(!s.rec.uid || !ctx.save.city.objects[s.rec.uid])s.rec.uid=newCityObject(ctx.save.city,s.card.id as CityKind).uid;
  return ctx.save.city.objects[s.rec.uid];
}
function buyBuilding(ctx:Ctx,id:CityKind):boolean {
  const city=ctx.save.city;
  if(id==='city_hall' || Object.values(city.objects).length+CITY_KINDS.reduce((n,k)=>n+(ctx.save.kit[k]??0),0)>=128)return false;
  if(id==='city_house' && owned(ctx,id)>=3)return false;
  if(!spend(ctx.save,CITY_PRICES[id]))return false;
  addToKit(ctx,id);return true;
}
function invite(ctx:Ctx,s:State,o:CityObject):boolean {
  const home=s.buildings.find(b=>b.rec.uid===o.uid);
  if(!home || !s.ready.has(o.uid) || !working(home) || ctx.save.city.residents.length>=CITY.residents || ctx.save.city.residents.filter(r=>r.home===o.uid).length>=2+o.level)return false;
  const net=s.nets.find(net=>net.some(i=>s.nodes[i].uid===o.uid));
  if(!net||!net.some(i=>s.nodes[i].water>0)){say('city_need_water');return false;}
  const id=ctx.save.city.residents.length+1;ctx.save.city.residents.push({id,home:o.uid,race:(['elf','gnome','robot'] as const)[(id-1)%3],hunger:CITY.mealSeconds,meal:null});
  const a=s.actors.get(id)!;a.pos.copy(door(home));a.target='';a.model.root.position.copy(a.pos);say('city_invite');return true;
}
function choices(ctx:Ctx,s:State):CityView {
  const inv=ctx.save.inv,city=ctx.save.city;const building=s.buildings.find(b=>b.rec.uid===s.selected);const o=building&&object(ctx,building);
  const rows:CityChoice[]=[];
  const add=(key:string,img:string,count:number,title:string,run:()=>boolean|void,disabled=false,line:LineId='city_confirm')=>rows.push({key,image:img,count,title,run:()=>{const result=run();if(result===false){const net=o&&s.nets.find(net=>net.some(i=>s.nodes[i].uid===o.uid));say(o&&!s.ready.has(o.uid)?'city_need_path':building&&!working(building)?'city_need_power':o&&net&&!net.some(i=>s.nodes[i].water>0)?'city_need_water':'city_no');}return result;},disabled,line:()=>say(line)});
  const itemImg=(id:ItemId)=>ctx.portraits.items[id]||image(`item-${id}`);
  if(s.tab===0){
    if(o && o.kind!=='city_hall'){
      if(o.kind==='city_house')add('invite',image('b-city_house'),city.residents.filter(r=>r.home===o.uid).length,'Запросити сусіда',()=>invite(ctx,s,o),false,'first_city_house');
      if(['city_house','city_dining','city_kitchen','city_tower'].includes(o.kind))add('upgrade',image('coin'),30*(o.level+1),'Покращити',()=>upgrade(ctx.save,o),o.level>=2 || ctx.save.coins<30*(o.level+1));
      if(o.kind==='city_kitchen' || o.kind==='city_dining'){
        const accepted=o.kind==='city_kitchen'?PRODUCTS:(Object.keys(inv) as ItemId[]).filter(isDish);
        for(const id of accepted)if((inv[id]??0)>0)add(`in-${id}`,itemImg(id),inv[id]??0,`Передати: ${ITEMS[id].name}`,()=>transfer(inv,o.stock,id,1,CITY.capacity+o.level*12-(o.job?3:0)),false,o.kind==='city_kitchen'?'city_confirm':'city_need_food');
        for(const id of Object.keys(o.stock) as ItemId[])if((o.stock[id]??0)>0)add(`out-${id}`,itemImg(id),o.stock[id]??0,`Забрати: ${ITEMS[id].name}`,()=>transfer(o.stock,inv,id,1,1000000));
        if(o.kind==='city_kitchen'){
          for(const r of Object.values(RECIPES)){
            add(`cook-${r.id}`,itemImg(r.dish),3,ITEMS[r.dish].name,()=>startJob(o,r),!!o.job || r.needs.some(id=>(o.stock[id]??0)<r.needs.filter(x=>x===id).length),r.line);
            rows[rows.length-1].needs=[...new Set(r.needs)].map(id=>({image:itemImg(id),count:r.needs.filter(x=>x===id).length}));
          }
          if(o.job)add('cancel-job',image('close'),Math.ceil(o.job.left),'Скасувати приготування',()=>cancelJob(o));
        }
      }
      add('hall',image('b-city_hall'),0,'Каталог містечка',()=>{s.selected=null;});
      add('pack',image('fold'),1,'У набір',()=>{packAway(ctx,building!);s.plate.close();return true;},false,o.kind==='city_tower'?'first_city_tower':'city_confirm');
    }else {
      for(const id of CITY_KINDS.filter(id=>id!=='city_hall')){add(id,image(`b-${id}`),owned(ctx,id),BUILDINGS[id].name,()=>buyBuilding(ctx,id),ctx.save.coins<CITY_PRICES[id]);rows[rows.length-1].needs=[{image:image('coin'),count:CITY_PRICES[id]}];}
      add('garden',image('b-garden'),owned(ctx,'garden'),'Грядка',()=>{if(owned(ctx,'garden')>=12||!spend(ctx.save,CITY_GARDEN_PRICE))return false;addToKit(ctx,'garden');return true;},owned(ctx,'garden')>=12||ctx.save.coins<CITY_GARDEN_PRICE,'first_garden');
      rows[rows.length-1].needs=[{image:image('coin'),count:CITY_GARDEN_PRICE}];
    }
  }else if(s.tab===1){for(const id of PRODUCTS){add(id,itemImg(id),1,`Купити: ${ITEMS[id].name}`,()=>buyProduct(ctx.save,id),ctx.save.coins<PRODUCT_PRICES[id]);rows[rows.length-1].needs=[{image:image('coin'),count:PRODUCT_PRICES[id]}];}}
  else if(s.tab===2){for(const id of TRADE_ITEMS)if((inv[id]??0)>0)for(const product of PRODUCTS){add(`${id}-${product}`,itemImg(product),1,`${ITEMS[id].name} → ${ITEMS[product].name}`,()=>barter(ctx.save,id,product));rows[rows.length-1].needs=[{image:itemImg(id),count:1}];}}
  else if(s.tab===3){
    const e=city.event;
    if(e){
      add('reserve',itemImg(e.dish),e.need-e.reserved,'Передати страви для свята',()=>reserveEvent(ctx.save),e.phase!=='prepare','city_need_food');
      add('start',image('ok'),e.kind==='music'?12:0,'Почати',()=>launchEvent(ctx.save,eventReady(s,e.kind)),e.phase!=='prepare' || e.reserved<e.need,'city_confirm');
      if(e.phase==='prepare')add('cancel-event',image('close'),e.reserved,'Повернути страви',()=>cancelEvent(ctx.save));
    }else{
      const dishes=new Set<ItemId>();for(const id of Object.keys(inv) as ItemId[])if(isDish(id)&&(inv[id]??0)>0)dishes.add(id);
      for(const r of Object.values(RECIPES))if(ctx.save.recipes.includes(r.id))dishes.add(r.dish);
      for(const dish of dishes)for(const kind of ['lunch','music'] as const){const n=3+(city.eventsDone%4)*3;add(`${kind}-${dish}`,image(kind==='music'?'b-djconsole':'b-city_dining'),n,kind==='lunch'?'Обід для гостей':'Музичне свято',()=>offerEvent(city,kind,dish),false,kind==='music'?'city_done':'city_meal');rows[rows.length-1].needs=[{image:itemImg(dish),count:n},...(kind==='music'?[{image:image('coin'),count:12}]:[])];}
    }
  }else{
    for(const b of s.buildings.filter(b=>['city_house','city_dining','city_kitchen','city_well','city_tower'].includes(b.card.id)))add(b.rec.uid!,image(b.card.sprite),Math.floor(object(ctx,b).water),b.card.name,()=>{s.selected=b.rec.uid!;s.tab=0;},false,b.card.firstLine);
  }
  return {tabs:[{image:image('b-city_hall'),title:'Будівлі'},{image:itemImg('carrot'),title:'Продукти'},{image:itemImg('crystal_blue'),title:'Обмін'},{image:image('b-djconsole'),title:'Події'},{image:image('b-city_tower'),title:'Місто'}],choices:rows,status:[{image:image('coin'),count:ctx.save.coins},{image:image('b-city_house'),count:city.residents.length},{image:image('b-city_tower'),count:Math.floor(s.nodes.reduce((n,x)=>n+x.water,0))},...(city.event?[{image:itemImg(city.event.dish),count:city.event.phase==='running'?Math.ceil(city.event.left):city.event.need-city.event.reserved}]:[])]};
}
function eventReady(s:State,kind:'lunch'|'music'):boolean {
  const dining=s.buildings.find(b=>b.card.id==='city_dining'&&s.ready.has(b.rec.uid!));
  return !!dining && (kind==='lunch'||playingSpeakers().some(sp=>sp.centre.distanceTo(dining.centre)<sp.dance));
}
function rebuild(ctx:Ctx,s:State):void {
  s.buildings=cityBuildings().filter(b=>local(ctx,b));s.roads=s.buildings.filter(b=>b.card.id==='city_road');
  for(const b of s.buildings)object(ctx,b);
  const sig=ctx.save.placed.map(b=>`${b.uid??b.id}:${b.x},${b.z}`).join('|');
  if(sig!==s.signature){s.signature=sig;s.ready.clear();for(const a of s.actors.values()){a.path=[];a.target='';}}
  const hall=s.buildings.find(b=>b.card.id==='city_hall');
  if(hall){
    // One bounded route search per second; placement changes invalidate the previous routes.
    const candidates=s.buildings.filter(b=>b.card.id!=='city_road'&&!s.ready.has(b.rec.uid!));
    const pending=candidates[s.shown++%Math.max(1,candidates.length)];
    if(pending && cityPath(ctx.world,door(hall),door(pending),ctx.house!.centre,(x,z)=>s.roads.some(r=>x>=r.rec.x&&x<r.rec.x+2&&z>=r.rec.z&&z<r.rec.z+2)))s.ready.add(pending.rec.uid!);
  }
  setCitySafe(s.buildings.filter(b=>['city_hall','city_house','city_dining'].includes(b.card.id)).map(b=>b.centre));
  s.nodes=s.buildings.filter(b=>!['city_hall','city_road'].includes(b.card.id)).map(b=>{const o=object(ctx,b);return {uid:o.uid,x:b.centre.x,z:b.centre.z,source:o.kind==='city_well',powered:working(b),capacity:o.kind==='city_tower'?60+30*o.level:0,water:o.water};});
  s.nets=waterNetworks(s.nodes);
  for(const net of s.nets)fillWater(s.nodes,net,1);
  for(const b of s.buildings){
    const o=object(ctx,b),net=s.nets.find(net=>net.some(i=>s.nodes[i].uid===o.uid));
    if(net && o.kind==='city_house')takeWater(s.nodes,net,.04*ctx.save.city.residents.filter(r=>r.home===o.uid).length);
    if(o.kind==='city_kitchen'&&net&&advanceJob(o,1,working(b),()=>takeWater(s.nodes,net,3))){say('city_cooked');for(const r of Object.values(RECIPES))if((o.stock[r.dish]??0)>0&&!ctx.save.recipes.includes(r.id))ctx.save.recipes.push(r.id);}
    b.extra.level=o.level;b.extra.waterFill=o.water/(60+o.level*30);
  }
  for(const n of s.nodes){ctx.save.city.objects[n.uid].water=n.water;const b=s.buildings.find(b=>b.rec.uid===n.uid);if(b)b.extra.waterFill=n.capacity?n.water/n.capacity:0;}
  const mat=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);let count=0;
  for(const net of s.nets)for(let k=1;k<net.length && count<256;k++){
    const a=s.nodes[net[k]];let best=net[0],dist=Infinity;
    for(let j=0;j<k;j++){const b=s.nodes[net[j]],d=Math.hypot(a.x-b.x,a.z-b.z);if(d<dist&&d<=CITY.reach){dist=d;best=net[j];}}
    if(!Number.isFinite(dist))continue;const b=s.nodes[best];const start=new THREE.Vector3(a.x,ctx.world.groundHeight(Math.floor(a.x),Math.floor(a.z))+.25,a.z),end=new THREE.Vector3(b.x,ctx.world.groundHeight(Math.floor(b.x),Math.floor(b.z))+.25,b.z);const delta=end.clone().sub(start);q.setFromUnitVectors(up,delta.clone().normalize());mat.compose(start.add(end).multiplyScalar(.5),q,new THREE.Vector3(1,delta.length(),1));s.pipes.setMatrixAt(count++,mat);
  }
  s.pipes.count=count;s.pipes.instanceMatrix.needsUpdate=true;
  for(const [uid,food] of s.food)if(!s.buildings.some(b=>b.rec.uid===uid)){food.root.removeFromParent();s.food.delete(uid);}
  for(const b of s.buildings.filter(b=>b.card.id==='city_dining')){
    const o=object(ctx,b);const meal=ctx.save.city.residents.find(r=>r.meal?.dining===o.uid)?.meal;
    const dish=meal?.dish??(Object.keys(o.stock) as ItemId[]).find(id=>isDish(id)&&(o.stock[id]??0)>0)??(ctx.save.city.event?.phase==='running'?ctx.save.city.event.dish:undefined);
    let food=s.food.get(o.uid);
    if(food?.dish!==dish){food?.root.removeFromParent();s.food.delete(o.uid);if(dish){const root=new THREE.Group();for(const x of [-1,1]){const item=ctx.models.item(dish);item.position.set(x,1.05,0);root.add(item);}root.position.copy(b.centre);ctx.scene.add(root);food={dish,root};s.food.set(o.uid,food);}}
    if(food)food.root.visible=!!dish;
  }
}
function residents(ctx:Ctx,s:State,dt:number):void {
  let planned=false;
  const event=ctx.save.city.event,venue=event?.phase==='running'?s.buildings.find(b=>b.card.id==='city_dining'):null;
  const visitors:Resident[]=venue&&event?[7,8].map(id=>({id,home:'',race:'gnome',hunger:0,meal:{dining:venue.rec.uid!,dish:event.dish,left:30}})):[];
  for(const r of [...ctx.save.city.residents,...visitors]){
    const a=s.actors.get(r.id);if(!a)continue;
    const home=s.buildings.find(b=>b.rec.uid===r.home),dining=r.meal?s.buildings.find(b=>b.rec.uid===r.meal!.dining):null;
    a.model.root.visible=true;
    if(!a.pos.lengthSq())a.pos.copy(home?door(home):ctx.house!.centre.clone().add(new THREE.Vector3(0,0,8)));
    const seat=r.id>6?r.id-7:r.meal?.seat??0;
    const destination=dining?dining.centre.clone().add(new THREE.Vector3(seat%2===0?-1:1,0,seat<2?1:-1)):home?door(home):ctx.house!.centre.clone().add(new THREE.Vector3(0,0,8));
    const target=`${destination.x},${destination.z}`;
    if(a.target!==target){if(planned)continue;planned=true;a.target=target;a.path=cityPath(ctx.world,a.pos,destination,ctx.house!.centre,(x,z)=>s.roads.some(r=>x>=r.rec.x&&x<r.rec.x+2&&z>=r.rec.z&&z<r.rec.z+2))??[];}
    let speed=0;const next=a.path[0];
    if(next){const dx=next[0]-a.pos.x,dz=next[1]-a.pos.z,d=Math.hypot(dx,dz);if(d<.12)a.path.shift();else{const step=Math.min(d,dt*1.7);a.pos.x+=dx/d*step;a.pos.z+=dz/d*step;a.pos.y=ctx.world.groundHeight(Math.floor(a.pos.x),Math.floor(a.pos.z));a.model.root.rotation.y=Math.atan2(dx,dz);speed=1.7;}}
    const arrived=Math.hypot(a.pos.x-destination.x,a.pos.z-destination.z)<1.2;
    const action=ctx.save.city.event?.phase==='running'&&arrived?'dance':r.meal&&arrived?'eat':'idle';
    if(action!==a.action){a.model.play(action);a.action=action;}
    a.model.root.position.copy(a.pos);if(action==='eat')a.model.root.position.y+=.5;a.model.update(dt,speed);
    if(r.id<=6 && r.meal && dining && arrived){r.meal.left=Math.max(0,r.meal.left-dt);if(!r.meal.left){const n=finishMeal(ctx.save,r);if(n){events.emit('coins:changed',{coins:ctx.save.coins});ctx.effects.coinBurst(a.pos,Math.min(n,5));}a.target='';}}
  }
}
export function updateCity(ctx:Ctx,dt:number):void {
  const s=states.get(ctx);if(!s||!ctx.playing||!ctx.player||ctx.sleeping||ctx.napping||document.hidden)return;
  if(!ctx.save.city.unlocked && ctx.save.tales.done.includes('fish') && owned(ctx,'windmill')>0){
    ctx.save.city.unlocked=true;for(const [id,n] of Object.entries(CITY_START))addToKit(ctx,id as CityKind,n);
    for(const id of ['carrot','potato','apple'] as const)ctx.save.inv[id]=(ctx.save.inv[id]??0)+4;
    say('city_ready');writeSave(ctx.save);
  }
  if(!ctx.save.city.unlocked)return;
  const near=ctx.player.pos.distanceTo(ctx.house!.centre)<CITY.radius+10;
  s.pipes.visible=near;for(const f of s.food.values())f.root.visible=near;for(const [id,a] of s.actors)a.model.root.visible=near&&(ctx.save.city.residents.some(r=>r.id===id)||id>6&&ctx.save.city.event?.phase==='running');
  if(!near)return;
  s.tick+=dt;
  if(s.tick>=1){s.tick-=1;rebuild(ctx,s);
    for(const r of ctx.save.city.residents){r.hunger=Math.min(CITY.mealSeconds,r.hunger+1);if(!r.meal){const d=s.buildings.find(b=>b.card.id==='city_dining'&&s.ready.has(b.rec.uid!));if(d)reserveMeal(ctx.save.city,r,object(ctx,d));}}
    const e=ctx.save.city.event;if(e&&advanceEvent(ctx.save,1,eventReady(s,e.kind))){events.emit('coins:changed',{coins:ctx.save.coins});say('city_done');ctx.effects.coinBurst(ctx.player.pos,8);}
  }
  residents(ctx,s,dt);
  if(ctx.input.taps.length&&!selectedBuilding()&&!s.plate.isOpen)for(const b of s.buildings){if(b.model&&b.centre.distanceTo(ctx.player.pos)<12&&tappedInBox(ctx,new THREE.Box3().setFromObject(b.model.root))){
    s.selected=b.rec.uid??null;s.tab=0;s.plate.open(()=>choices(ctx,s));say(b.card.firstLine??'city_confirm');break;
  }}
}
export function cityDebug(ctx:Ctx){const s=states.get(ctx);return {save:ctx.save.city,ready:[...(s?.ready??[])],open:(uid:string|null=null)=>{if(s){s.selected=uid;s.tab=0;s.plate.open(()=>choices(ctx,s));}},step:import.meta.env.DEV?(seconds:number)=>{for(let t=0;t<Math.min(300,seconds);t+=.05){updatePower(ctx,.05);updateCity(ctx,.05);}}:undefined,buildings:s?.buildings.map(b=>({id:b.card.id,uid:b.rec.uid,pos:b.centre.toArray(),powered:working(b)})),water:s?.nodes};}
