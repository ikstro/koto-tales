import './city.css';
/** A small picture plate: paginated actions, explicit confirmation, no reading required. */
export interface CityChoice { key:string; image:string; count?:number; needs?:{image:string;count:number}[]; title:string; line?:()=>void; disabled?:boolean; run:()=>boolean|void }
export interface CityView { tabs:{image:string;title:string}[]; choices:CityChoice[]; status:{image:string;count:number}[] }
export class CityPlate {
  private root=document.createElement('div');private page=0;private tab=0;private selected:CityChoice|null=null;
  private refresh:()=>CityView=()=>({tabs:[],choices:[],status:[]});
  constructor(private pause:(on:boolean)=>void,private changeTab:(tab:number)=>void,private changed:()=>void) {
    this.root.className='city-overlay';this.root.hidden=true;document.body.append(this.root);
    this.root.addEventListener('pointerdown',e=>e.stopPropagation());
    window.addEventListener('keydown',e=>{if(e.key==='Escape')this.close();});
  }
  get isOpen(){return !this.root.hidden;}
  open(refresh:()=>CityView){this.refresh=refresh;this.tab=0;this.page=0;this.selected=null;this.root.hidden=false;this.pause(true);this.draw();}
  close(){if(!this.isOpen)return;this.root.hidden=true;this.selected=null;this.pause(false);}
  private button(image:string,title:string,run:()=>void,count?:number):HTMLButtonElement {
    const b=document.createElement('button');b.className='city-piece';b.ariaLabel=title;b.title=title;
    const i=document.createElement('img');i.src=image;i.alt='';b.append(i);
    if(count!==undefined){const n=document.createElement('span');n.textContent=String(count);b.append(n);}
    b.onclick=run;return b;
  }
  draw(){
    const v=this.refresh();this.root.replaceChildren();const plate=document.createElement('div');plate.className='city-plate';plate.role='dialog';plate.ariaLabel='Містечко';plate.setAttribute('aria-modal','true');this.root.append(plate);
    const sprite=(s:string)=>`${import.meta.env.BASE_URL}hud/${s}.png`;
    const top=document.createElement('div');top.className='city-row';plate.append(top);
    v.tabs.forEach((t,i)=>{const b=this.button(t.image,t.title,()=>{this.tab=i;this.page=0;this.selected=null;this.changeTab(i);this.draw();});b.classList.toggle('active',i===this.tab);top.append(b);});
    top.append(this.button(sprite('close'),'Закрити',()=>this.close()));
    const stat=document.createElement('div');stat.className='city-row';for(const s of v.status)stat.append(this.button(s.image,'Запас',()=>{},s.count));plate.append(stat);
    const cells=document.createElement('div');cells.className='city-cells';plate.append(cells);
    const pages=Math.max(1,Math.ceil(v.choices.length/6));this.page=Math.min(this.page,pages-1);
    for(const c of v.choices.slice(this.page*6,this.page*6+6)){const b=this.button(c.image,c.title,()=>{this.selected=c;c.line?.();this.draw();},c.count);b.classList.toggle('active',c.key===this.selected?.key);b.classList.toggle('unavailable',!!c.disabled);cells.append(b);}
    const bottom=document.createElement('div');bottom.className='city-row';plate.append(bottom);
    if(pages>1){bottom.append(this.button(sprite('fold'),'Попередні',()=>{this.page=(this.page+pages-1)%pages;this.selected=null;this.draw();}));const n=document.createElement('span');n.textContent=`${this.page+1}/${pages}`;bottom.append(n);bottom.append(this.button(sprite('jump'),'Наступні',()=>{this.page=(this.page+1)%pages;this.selected=null;this.draw();}));}
    if(this.selected){const c=this.selected;for(const n of c.needs??[])bottom.append(this.button(n.image,'Потрібно',()=>c.line?.(),n.count));bottom.append(this.button(c.image,c.title,()=>c.line?.(),c.count));const confirm=this.button(sprite('ok'),'Підтвердити',()=>{c.run();this.changed();this.selected=null;this.draw();});confirm.disabled=!!c.disabled;bottom.append(confirm);}
  }
}
