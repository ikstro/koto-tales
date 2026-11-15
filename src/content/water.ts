/** Bounded water network. Storage belongs to tanks, including after a network splits. */
export interface WaterNode { uid: string; x: number; z: number; source: boolean; powered: boolean; capacity: number; water: number }
export function waterNetworks(nodes: readonly WaterNode[], reach = 7): number[][] {
  const seen = new Set<number>(); const nets: number[][] = [];
  for (let i=0;i<nodes.length;i++) {
    if (seen.has(i)) continue;
    const net = [i]; seen.add(i);
    for (let p=0;p<net.length;p++) for (let j=0;j<nodes.length;j++) {
      if (!seen.has(j) && Math.hypot(nodes[net[p]].x-nodes[j].x,nodes[net[p]].z-nodes[j].z)<=reach) { seen.add(j); net.push(j); }
    }
    nets.push(net);
  }
  return nets;
}
export function fillWater(nodes: WaterNode[], net: readonly number[], dt: number): void {
  let supply = net.filter(i=>nodes[i].source && nodes[i].powered).length * 3 * dt;
  for (const i of net) { const n=nodes[i]; const put=Math.max(0,Math.min(n.capacity-n.water,supply)); n.water+=put;supply-=put; }
}
export function takeWater(nodes: WaterNode[], net: readonly number[], amount: number): boolean {
  if (amount < 0 || net.reduce((v,i)=>v+nodes[i].water,0) < amount) return false;
  for (const i of net) { const take=Math.min(amount,nodes[i].water); nodes[i].water-=take;amount-=take; }
  return true;
}
