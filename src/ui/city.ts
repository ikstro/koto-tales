import './city.css';
import { sfx } from '../voice/sfx';
import { Piece, TOP, ninePlate } from './hud';
import type { SpriteName } from './hudSprites';

/** Design px, as the pantry at the grandmothers' (ui/cooking.ts). */
const CELL = 132;
const PAD = 56;
const HEAD = 112;
const GAP = 26;
const FOOT = 128;
const SIZE = 1.4;
const HOP = 'translateY(-12px) scale(1.1)';
const WIGGLE = 'translateX(-6px) rotate(-8deg)';

/** One picture tile: a building as its model's sprite, or a thing as its portrait on a sticker tile. */
export interface TownTile {
  key: string;
  sprite?: SpriteName;
  img?: string;
  /** How many, on a number tile at the lower right. */
  count?: number;
  /** Coins it costs: a coin and a number tile under it. */
  price?: number;
  /** Faded: not to be had now (a tap still answers by voice). */
  off?: boolean;
  /** Lifted: the tick buys this one. */
  chosen?: boolean;
  /** Not opened yet: the building as a dark silhouette, its deed's picture on a ring of eight studs (`studs` lit). */
  locked?: { img: string; studs: number };
  /** A small round picture at the tile's upper right (what a townsperson wishes for, what they do). */
  badge?: string;
  /** True: it hops; false: it shakes its head. */
  tap(): boolean;
}

export interface TownView {
  /** The plate's own picture, top left. */
  head: SpriteName;
  /** Round picture tabs next to it. */
  tabs?: { sprite?: SpriteName; img?: string; on: boolean; tap(): void }[];
  /** The party's coins, shown on top when the plate spends them. */
  coins?: number;
  /** Rows of tiles, top to bottom; an empty row is skipped. */
  rows: TownTile[][];
  /** The tick under the rows (a building is bought only by it); null: no tick. */
  ok?: (() => boolean) | null;
}

function number(parent: HTMLElement, n: number, x: number, y: number, scale = 0.5): void {
  const holder = document.createElement('div');
  holder.className = 'kc';
  holder.style.cssText = `left:${x}px;top:${y}px;transform:scale(${scale})`;
  parent.appendChild(holder);
  const tile = new Piece(holder, 'numtile', 0, 0, null);
  const win = document.createElement('div');
  win.className = 'numwin';
  win.dataset.d = String(Math.min(String(n).length, 4));
  win.style.cssText = 'left:-36px;top:-31px';
  const num = document.createElement('span');
  num.textContent = String(n);
  win.appendChild(num);
  tile.pr.appendChild(win);
}

function picture(src: string, top: number): HTMLImageElement {
  const img = document.createElement('img');
  img.className = 'stk-img';
  img.src = src;
  img.alt = '';
  img.draggable = false;
  img.style.top = `${top}px`;
  return img;
}

/**
 * The town's plates (DESIGN.md «Town»): the restaurant's basket and the hall's book. A studded plate
 * of picture tiles, like the pantry: no words, one tap does one thing, and the plate shows the new
 * counts at once. What a tap means is the caller's; the plate only draws and answers with a hop or a shake.
 */
export class TownPlate {
  private root = document.createElement('div');
  private view: (() => TownView) | null = null;
  private pieces = new Map<string, Piece>();
  onClose: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.root.className = 'album town-plate hidden';
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    parent.appendChild(this.root);
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(view: () => TownView): void {
    this.view = view;
    this.root.classList.remove('hidden');
    this.draw(true);
    sfx.play('sticker');
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.classList.add('hidden');
    this.view = null;
    sfx.play('click');
    this.onClose?.();
  }

  /** Draws the plate again from what the game has now (after a tap, or when a dish got ready behind it). */
  refresh(): void {
    if (this.isOpen) this.draw(false);
  }

  private draw(drop: boolean): void {
    if (!this.view) return;
    const v = this.view();
    const rows = v.rows.filter((r) => r.length);
    const W = window.innerWidth;
    const H = window.innerHeight;
    const k = Number(getComputedStyle(document.documentElement).getPropertyValue('--hud-k')) || 0.85;
    const max = W >= H ? 7 : 4;
    // long rows wrap
    const lines: TownTile[][] = [];
    const breaks: number[] = [];
    for (const r of rows) {
      breaks.push(lines.length);
      for (let i = 0; i < r.length; i += max) lines.push(r.slice(i, i + max));
    }
    // the head must fit: the hall, the tabs, the coins and the cross
    const tabs = v.tabs?.length ?? 0;
    const cols = Math.max(3, Math.ceil((210 + Math.max(0, tabs - 1) * 112 + 60 + (v.coins !== undefined ? 300 : 130) - PAD * 2) / CELL), ...lines.map((l) => l.length));
    const priced = lines.map((l) => l.some((t) => t.price !== undefined));
    const lineH = (i: number) => CELL + (priced[i] ? 34 : 0);
    const pw = PAD * 2 + cols * CELL;
    const body = lines.reduce((h, _, i) => h + lineH(i) + (i && breaks.includes(i) ? GAP : 0), 0);
    const ph = HEAD + Math.max(body, CELL) + (v.ok !== undefined ? FOOT : 0) + 30;
    const s = Math.min(k * SIZE, (W - 20) / (pw + 16), (H - 20) / (ph + 20));

    const panel = document.createElement('div');
    panel.className = 'alb-panel';
    panel.style.transform = `translate(${Math.round((W - pw * s) / 2)}px, ${Math.round((H - ph * s) / 2)}px) scale(${s.toFixed(4)})`;
    const plate = ninePlate(panel, pw, ph);
    (plate.previousElementSibling as HTMLElement).style.cssText += ';left:14px;top:18px';

    const fresh: Piece[] = [];
    const press = (p: Piece, w: number, h: number, dy: number, run: () => void) =>
      p.target(w, h, dy).addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        run();
      });

    const head = new Piece(panel, v.head, 92, 96);
    head.el.classList.add('town-head');
    fresh.push(head);
    const close = new Piece(panel, 'close', pw - 70, 74, 'tile6-sh');
    press(close, 104, 104, 10, () => {
      close.el.classList.add('down');
      this.close();
    });
    fresh.push(close);

    (v.tabs ?? []).forEach((t, i) => {
      const x = 210 + i * 112;
      const p = new Piece(panel, t.on ? 'sticker-on' : 'sticker-off', x, 84, t.on ? 'sticker-sh' : null);
      p.el.classList.add('town-tab');
      if (t.on) p.el.classList.add('on');
      if (t.sprite) {
        const inner = new Piece(p.pr, t.sprite, 0, -TOP - 4, null);
        inner.el.classList.add('town-mini');
      } else if (t.img) p.pr.appendChild(picture(t.img, -TOP - 46));
      press(p, 104, 104, 8, () => {
        if (t.on) return;
        sfx.play('click');
        t.tap();
        this.draw(false);
      });
      fresh.push(p);
    });

    if (v.coins !== undefined) {
      const coin = new Piece(panel, 'coin', pw - 250, 78);
      number(coin.pr, v.coins, 62, -2, 0.62);
      fresh.push(coin);
    }

    this.pieces.clear();
    let y = HEAD;
    lines.forEach((line, li) => {
      if (li && breaks.includes(li)) y += GAP;
      line.forEach((t, i) => {
        const x = pw / 2 + (i - (line.length - 1) / 2) * CELL;
        const cy = y + CELL * 0.52;
        let p: Piece;
        if (t.sprite) {
          p = new Piece(panel, t.sprite, x, cy + 22);
          p.el.classList.add('town-building');
        } else {
          p = new Piece(panel, t.off ? 'sticker-off' : 'sticker-on', x, cy, t.off ? null : 'sticker-sh');
          if (t.img) p.pr.appendChild(picture(t.img, -TOP - 46));
        }
        if (t.off) p.el.classList.add('town-off');
        if (t.chosen) p.el.classList.add('town-chosen');
        if (t.locked) {
          p.el.classList.add('town-locked');
          const deed = document.createElement('div');
          deed.className = 'kc town-deed';
          p.el.appendChild(deed);
          const ring = new Piece(deed, 'ring', 0, 0, null);
          for (let n = 0; n < 8; n++) ring.layer(`ring-lit-${n}` as SpriteName, 'sp lit').style.visibility = n < t.locked.studs ? '' : 'hidden';
          const pic = new Piece(deed, 'sticker-on', 0, -TOP, null);
          pic.pr.appendChild(picture(t.locked.img, -TOP - 46));
        }
        if (t.badge) {
          const badge = document.createElement('img');
          badge.className = 'town-badge';
          badge.src = t.badge;
          badge.alt = '';
          badge.draggable = false;
          p.pr.appendChild(badge);
        }
        if (t.count !== undefined) number(p.pr, t.count, 40, t.sprite ? -16 : 6);
        if (t.price !== undefined) {
          const tag = document.createElement('div');
          tag.className = 'town-price';
          tag.style.top = `${t.sprite ? 30 : 52}px`;
          p.el.appendChild(tag);
          const coin = new Piece(tag, 'coin', -24, 0, null);
          coin.el.classList.add('town-coin');
          number(tag, t.price, 22, 4, 0.46);
        }
        press(p, CELL - 8, lineH(li) - 8, t.sprite ? 30 : 8 - (priced[li] ? 14 : 0), () => {
          const ok = t.tap();
          if (!ok) sfx.play('click');
          this.draw(false);
          this.pieces.get(t.key)?.bump(ok ? HOP : WIGGLE);
        });
        this.pieces.set(t.key, p);
        fresh.push(p);
      });
      y += lineH(li);
    });

    if (v.ok) {
      const run = v.ok;
      const ok = new Piece(panel, 'ok', pw / 2, HEAD + Math.max(body, CELL) + FOOT * 0.56, 'tile6-sh');
      ok.el.classList.add('town-ok');
      press(ok, 120, 120, 10, () => {
        const done = run();
        if (!done) sfx.play('click');
        this.draw(false);
      });
      fresh.push(ok);
    }

    this.root.replaceChildren(panel);
    if (drop) fresh.forEach((p, i) => p.drop(i * 22, 40));
  }
}
