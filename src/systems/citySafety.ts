/** Shared by spawning, chasing and winds. Rebuilt by the active town, bounded to its home. */
let zones: {x:number;z:number}[]=[];
export function setCitySafe(points:{x:number;z:number}[]):void{zones=points;}
export function inCitySafe(x:number,z:number,extra=0):boolean{return zones.some(p=>Math.hypot(x-p.x,z-p.z)<8+extra);}
