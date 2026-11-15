import { describe, expect, it } from 'vitest';
import { cityPath, type PathGround } from './cityPaths';
const ground=(blocked:(x:number,z:number)=>boolean):PathGround=>({groundHeight:()=>13,isWater:()=>false,isSolid:(x,y,z)=>y>=13&&blocked(x,z)});
describe('local town navigation',()=>{
  it('walks around a one-block-high kitchen instead of through its invisible barriers',()=>{
    const path=cityPath(ground((x,z)=>x===2&&z===0),{x:0,z:0},{x:4,z:0},{x:0,z:0},()=>false,10);
    expect(path).not.toBeNull();expect(path!.some(([x,z])=>Math.floor(x)===2&&Math.floor(z)===0)).toBe(false);
  });
  it('waits rather than teleporting across an impassable enclosure',()=>{
    const path=cityPath(ground((x,z)=>Math.abs(x)===2||Math.abs(z)===2),{x:0,z:0},{x:4,z:0},{x:0,z:0},()=>false,8);
    expect(path).toBeNull();
  });
});
