import type { HeroId, ItemId, MonsterKind } from '../contracts';
import type { Host } from '../content/babusia';

/**
 * What happened in the game. Systems announce facts here; voice, album,
 * quests and the HUD listen. A new quest is a new listener — the systems
 * that raise these events never learn about it.
 */
export interface GameEvents {
  'hero:switch': { hero: HeroId };
  'hero:hurt': { hero: HeroId; hearts: number };
  'hero:sleep': { hero: HeroId };
  'hero:wake': { hero: HeroId };
  'hero:home': { inside: boolean };
  'attack:arrow': { hero: HeroId };
  'attack:bolt': { hero: HeroId; hits: number };
  'monster:spawn': { kind: MonsterKind };
  'monster:spot': { kind: MonsterKind; first: boolean };
  'monster:defeated': { kind: MonsterKind; first: boolean; by: HeroId };
  'item:picked': { item: ItemId; first: boolean; total: number };
  'cook:done': { recipe: string; first: boolean };
  /** A garden bed was watered / its harvest picked (the town's deeds count them). */
  'garden:water': Record<string, never>;
  'garden:harvest': { crop: string };
  'coins:changed': { coins: number };
  'block:placed': { x: number; y: number; z: number; id: number };
  'block:broken': { x: number; y: number; z: number; id: number };
  /** Natural ground changed by itself (the boss's wasteland, its bites, the land growing back); one per chunk. */
  'ground:changed': { x: number; z: number };
  'time:phase': { phase: 'morning' | 'evening' | 'night' };
  /** The weather changed, by itself in the morning or at the kit's weather pad (content/weather.ts). */
  'weather:change': { weather: number };
  /** Бабуся's house landed somewhere new (systems/babusia.ts); the tales re-lay their things around it. Feet-level x/z centres of the old and the new house. */
  'babusia:moved': { from: [number, number] | null; to: [number, number]; host: Host };
  'album:open': Record<string, never>;
  /** A building from the kit went up / was packed back into the box. */
  'building:placed': { id: string };
  /** `x`, `z`: its footprint corner, as `save.placed` kept it (a garden bed gives back what grows). */
  'building:folded': { id: string; x: number; z: number };
  /** The kit box gave its reward for a task done (content/progress.ts). */
  'kit:reward': { id: string };
  'lighthouse:lit': { id: string };
  /** Every off → on transition, including a previously discovered lighthouse. */
  'lighthouse:powered': { id: string };
  'music:song': { song: number };
  /** The party was carried somewhere at once (a portal): the camera jumps after them. */
  'hero:teleport': Record<string, never>;
  'hero:jump': Record<string, never>;
  /** The party slept the night through, at home or in a tent. */
  'sleep:done': { where: 'home' | 'tent' | 'guest' | 'babusia' };
  'village:task': { race: string; kind: string; friends: boolean };
  'castle:freed': { race: string };
  /** A tale began / was done (content/tales.ts). */
  'tale:start': { id: string };
  'tale:done': { id: string };
  /** An effect began (content/effects.ts): an item used, or the debug hook. */
  'effect:start': { kind: string };
  /** A carried item was used up (a tap in the kit plate, or a key by its lock). */
  'item:used': { item: ItemId };
  /** An artifact was found (content/artifacts.ts); its lasting power is on from now. */
  'artifact:found': { id: string };
  /** A companion joined the party (content/companions.ts). */
  'companion:joined': { id: string };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set!.delete(fn as Handler<never>);
  }

  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of set) {
      try {
        (fn as Handler<GameEvents[K]>)(payload);
      } catch (e) {
        // One broken listener must not stop the game loop.
        console.error(`[events] ${String(type)}`, e);
      }
    }
  }
}

export const events = new EventBus();
