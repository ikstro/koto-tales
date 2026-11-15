/** Local bounded A*: routes use dry free ground and prefer toy road pieces. */
export interface PathGround { groundHeight(x:number,z:number):number; isWater(x:number,y:number,z:number):boolean; isSolid(x:number,y:number,z:number):boolean }
export function cityPath(world:PathGround, from:{x:number;z:number}, to:{x:number;z:number}, centre:{x:number;z:number}, road:(x:number,z:number)=>boolean, radius=64): [number,number][] | null {
  const sx=Math.floor(from.x),sz=Math.floor(from.z),tx=Math.floor(to.x),tz=Math.floor(to.z);
  const key=(x:number,z:number)=>`${x},${z}`;
  const open=[{x:sx,z:sz,g:0,f:0}];const scores=new Map([[key(sx,sz),0]]);const prev=new Map<string,string>();
  for(let probes=0;open.length && probes<1800;probes++) {
    let best=0;for(let i=1;i<open.length;i++)if(open[i].f<open[best].f)best=i;
    const p=open.splice(best,1)[0];const pk=key(p.x,p.z);
    if(p.x===tx && p.z===tz){const path:[number,number][]=[];let k:string|undefined=pk;while(k){const [x,z]=k.split(',').map(Number);path.push([x+.5,z+.5]);k=prev.get(k);}return path.reverse();}
    const y=world.groundHeight(p.x,p.z);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x=p.x+dx,z=p.z+dz;if(Math.hypot(x-centre.x,z-centre.z)>radius)continue;
      const h=world.groundHeight(x,z);
      if(Math.abs(h-y)>1 || world.isWater(x,h,z) || world.isSolid(x,h,z) || world.isSolid(x,h+1,z))continue;
      const g=p.g+(road(x,z)?.7:1),k=key(x,z);if(g>=(scores.get(k)??Infinity))continue;
      scores.set(k,g);prev.set(k,pk);open.push({x,z,g,f:g+.7*(Math.abs(x-tx)+Math.abs(z-tz))});
    }
  }
  return null;
}
