import { ARTIFACTS, ARTIFACT_ORDER } from '../content/artifacts';
import { ITEMS, ITEM_ORDER, type ItemCard } from '../content/items';
import { MONSTERS, MONSTER_ORDER } from '../content/monsters';
import { DISHES, OWN_PAGE, RECIPES, RECIPE_ORDER, type RecipeCard } from '../content/recipes';
import { CASTLE_CARDS } from '../content/castles';
import { FIGURES, learnedPieces, pieceLine } from '../content/chess';
import { CITY, flagOf } from '../content/city';
import { TALES, type TaleCard } from '../content/tales';
import { RACE_CARDS } from '../content/villages';
import { RACES } from '../world/villages';
import type { SaveData } from '../systems/save';
import { sfx } from '../voice/sfx';
import { voice } from '../voice/voice';
import { Piece, TOP, ninePlate } from './hud';
import type { Portraits } from './portraits';
import type { SpriteName } from './hudSprites';

const CELL = 120;
const PAD = 44;
const HEAD = 104;

/**
 * The album of finds: a studded plate with one sticker tile per kind of thing.
 * Found stickers are bright printed tiles that speak their name when tapped (with
 * «×N» when there are several); missing ones are dark tiles with a silhouette that
 * make the empty spots tempting. Numbers only, no words. The book of tales follows on a row of
 * its own: a page per tale, its picture once the tale is done; a tap retells it. Then the treasures
 * («скарби»), the artifacts, on a row of their own, each with a gold rim. A card Льоша made up
 * (`lyosha: true`) has the gold rim wherever it is.
 */
export class Album {
  private root = document.createElement('div');
  onClose: (() => void) | null = null;
  onReplay: ((id: string) => boolean) | null = null;
  private dismissPage: (() => void) | null = null;
  private currentSave: SaveData | null = null;
  private currentPage: TaleCard | null = null;

  constructor(
    parent: HTMLElement,
    private portraits: Portraits,
  ) {
    this.root.className = 'album hidden';
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    parent.appendChild(this.root);
    window.addEventListener('resize', () => {
      if (!this.isOpen || !this.currentSave) return;
      const page = this.currentPage;
      this.open(this.currentSave, false);
      if (page) this.openPage(page, false);
    });
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(save: SaveData, animate = true): void {
    this.dismissPage?.();
    this.currentSave = save;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const k = Number(getComputedStyle(document.documentElement).getPropertyValue('--hud-k')) || 0.85;
    const found = new Set(save.found);
    const entries: { img: string; got: boolean; line: string; count: number; gold?: boolean; tale?: TaleCard }[] = [];
    for (const id of ITEM_ORDER) {
      if (DISHES.has(id)) continue;
      const count = id === 'coin' ? save.coins : (save.inv[id] ?? 0);
      entries.push({ img: this.portraits.items[id], got: found.has(id), line: ITEMS[id].line, count, gold: (ITEMS[id] as ItemCard).lyosha });
    }
    for (const kind of MONSTER_ORDER) {
      const m: { spotLine: string; lyosha?: true } = MONSTERS[kind];
      entries.push({ img: this.portraits.monsters[kind], got: found.has(`m:${kind}`), line: m.spotLine, count: save.defeated?.[kind] ?? 0, gold: m.lyosha });
    }
    // places: a lighthouse the child lit (×N lit)
    entries.push({ img: `${import.meta.env.BASE_URL}hud/map-lighthouse-lit.png`, got: found.has('lighthouse'), line: 'lighthouse_lit', count: save.lit.length });
    // the villages: the race's sticker after the first night in its guest house (×N nights)
    for (const race of RACES) {
      const card = RACE_CARDS[race];
      entries.push({ img: `${import.meta.env.BASE_URL}hud/${card.sticker}.png`, got: found.has(`v:${race}`), line: card.hello, count: save.villages[race]?.nights ?? 0 });
    }
    // the castles: the castle's sticker once its chest is opened
    for (const race of RACES) {
      const card = CASTLE_CARDS[race];
      entries.push({ img: `${import.meta.env.BASE_URL}hud/${card.sticker}.png`, got: found.has(`c:${race}`), line: card.hello, count: 0 });
    }
    // and the chess kingdom's tower, once its chest is opened
    entries.push({ img: `${import.meta.env.BASE_URL}hud/castle-chess.png`, got: found.has('c:chess'), line: 'chess_hello', count: 0 });

    // the book of tales: a page per tale, from a new row
    const book = entries.length;
    for (const t of TALES) {
      entries.push({ img: `${import.meta.env.BASE_URL}hud/${t.sticker}.png`, got: save.tales.done.includes(t.id), line: t.retell, count: 0, gold: t.lyosha, tale: t });
    }

    // the book of recipes: a page per dish, once it has been cooked; a tap tells the recipe
    const recipes = entries.length;
    for (const id of RECIPE_ORDER) {
      const r: RecipeCard = RECIPES[id];
      entries.push({ img: this.portraits.items[r.dish as keyof typeof ITEMS], got: found.has(`r:${id}`), line: r.line, count: 0 });
    }
    // and one page for every own dish the children mixed (×N different ones)
    const own = save.kitchen?.own.length ?? 0;
    entries.push({ img: this.portraits.items[OWN_PAGE.dish], got: own > 0, line: OWN_PAGE.line, count: own });

    // the chess pieces («Фігури»): a piece once its lesson in the kingdom is done; a tap says how it walks
    const figures = entries.length;
    const learned = save.chess ? learnedPieces(save.chess) : [];
    for (const kind of FIGURES) {
      entries.push({ img: `${import.meta.env.BASE_URL}hud/piece-${kind}.png`, got: learned.includes(kind), line: pieceLine(kind), count: 0 });
    }

    // the towns («Міста»): each of the three once its hall has been put up (×N townsfolk); a row of their own
    const towns = entries.length;
    for (let flag = 0; flag < CITY.towns; flag++) {
      const t = save.city.towns.find((x) => flagOf(x) === flag && x.hall !== null);
      entries.push({ img: `${import.meta.env.BASE_URL}hud/map-town-${flag}.png`, got: !!t, line: 'album_town', count: t?.residents.length ?? 0 });
    }

    // the treasures: the artifacts, from a row of their own, always with the gold rim
    const treasures = entries.length;
    for (const id of ARTIFACT_ORDER()) {
      entries.push({ img: this.portraits.artifacts[id], got: found.has(`a:${id}`), line: ARTIFACTS[id].line, count: 0, gold: true });
    }

    // each part starts a row of its own: finds, the book of tales, the recipes, the chess pieces, the towns, the treasures
    const parts = [0, book, recipes, figures, towns, treasures, entries.length].filter((v, i, a) => i === 0 || v > a[i - 1] || i === a.length - 1);
    const rowsOf = (cols: number) => parts.slice(1).reduce((n, end, i) => n + Math.ceil((end - parts[i]) / cols), 0);
    // as many columns as keep the stickers biggest on this screen
    const size = (cols: number) => {
      const rows = rowsOf(cols);
      const pw = PAD * 2 + cols * CELL;
      const ph = HEAD + rows * CELL + 36;
      return { pw, ph, s: Math.min(k * 1.1, (W - 20) / (pw + 16), (H - 20) / (ph + 20)) };
    };
    let cols = W >= H ? 6 : 4;
    for (let c = cols + 1; c <= (W >= H ? 10 : 5); c++) if (size(c).s > size(cols).s + 1e-3) cols = c;
    const { pw, ph, s } = size(cols);
    const slot = (i: number) => {
      let row = 0;
      for (let p = 1; p < parts.length; p++) {
        if (i < parts[p]) return row * cols + (i - parts[p - 1]);
        row += Math.ceil((parts[p] - parts[p - 1]) / cols);
      }
      return row * cols;
    };

    const panel = document.createElement('div');
    panel.className = 'alb-panel';
    panel.style.transform = `translate(${Math.round((W - pw * s) / 2)}px, ${Math.round((H - ph * s) / 2)}px) scale(${s.toFixed(4)})`;
    const plate = ninePlate(panel, pw, ph);
    (plate.previousElementSibling as HTMLElement).style.cssText += ';left:14px;top:18px';

    // Header: the book piece, «found / total», and the close tile.
    new Piece(panel, 'album', 82, 78);
    const n = entries.filter((e) => e.got).length;
    const score = document.createElement('div');
    score.className = 'alb-score';
    score.textContent = `${n}/${entries.length}`;
    panel.appendChild(score);
    const close = new Piece(panel, 'close', pw - 70, 74, 'tile6-sh');
    const closeHit = close.target(104);
    closeHit.setAttribute('aria-label', 'Закрити альбом');
    closeHit.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      close.el.classList.add('down');
      this.close();
    });

    const pieces: Piece[] = [close];
    entries.forEach((en, i) => {
      const at = slot(i);
      const x = PAD + CELL * ((at % cols) + 0.5);
      const y = HEAD + CELL * Math.floor(at / cols) + CELL * 0.56;
      const p = new Piece(panel, en.got ? 'sticker-on' : 'sticker-off', x, y, en.got ? 'sticker-sh' : null);
      p.el.classList.add(en.got ? 'got' : 'missing');
      if (en.gold) p.el.classList.add('gold');
      if (en.got) p.lf.style.transform = `rotate(${((i * 37) % 9) - 4}deg)`;
      const img = document.createElement('img');
      img.className = 'stk-img';
      img.src = en.img;
      img.alt = '';
      img.draggable = false;
      img.style.top = `${-TOP - 46}px`;
      p.pr.appendChild(img);
      if (en.got && en.count > 1) {
        const c = document.createElement('span');
        c.className = 'stk-count';
        c.textContent = `×${en.count}`;
        p.pr.appendChild(c);
      }
      const hit = p.target(CELL - 6, CELL - 6, 8);
      if (en.tale) hit.dataset.tale = en.tale.id;
      hit.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (en.got) {
          voice.say(en.line, { interrupt: true, priority: 5 });
          p.bump('translateY(-10px) scale(1.08)');
          if (en.tale && this.onReplay) this.openPage(en.tale);
        } else sfx.play('click');
      });
      pieces.push(p);
    });

    this.root.replaceChildren(panel);
    this.root.classList.remove('hidden');
    if (animate) {
      pieces.forEach((p, i) => p.drop(i * 22, 40));
      sfx.play('sticker');
    }
  }

  /** An enlarged page keeps the replay target large even in a very full album. */
  private openPage(tale: TaleCard, animate = true): void {
    this.dismissPage?.();
    this.currentPage = tale;
    const shade = document.createElement('div');
    shade.className = 'alb-page';
    this.root.appendChild(shade);
    const panel = document.createElement('div');
    panel.className = 'alb-panel alb-page-panel';
    shade.appendChild(panel);
    const layout = () => {
      const s = Math.min(1.2, (innerWidth - 24) / 440, (innerHeight - 24) / 390);
      panel.style.transform = `translate(${(innerWidth - 420 * s) / 2}px, ${(innerHeight - 370 * s) / 2}px) scale(${s})`;
    };
    layout();
    ninePlate(panel, 420, 370);
    const close = new Piece(panel, 'close', 355, 68, 'tile6-sh');
    const back = close.target(100);
    back.setAttribute('aria-label', 'Назад до альбому');
    const page = new Piece(panel, 'sticker-on', 210, 127, 'sticker-sh');
    if (tale.lyosha) page.el.classList.add('gold');
    const img = document.createElement('img');
    img.className = 'stk-img';
    img.src = `${import.meta.env.BASE_URL}hud/${tale.sticker}.png`;
    img.alt = '';
    img.style.top = `${-TOP - 46}px`;
    page.pr.appendChild(img);
    page.target(114).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      voice.say(tale.retell, { interrupt: true, priority: 5 });
      page.bump('scale(1.08)');
    });
    const ring = new Piece(panel, 'ring', 210, 275 + TOP);
    const studs = Array.from({ length: 8 }, (_, i) => ring.layer(`ring-lit-${i}` as SpriteName, 'sp lit'));
    const replay = new Piece(panel, 'tale-replay', 210, 275, 'tile6-sh');
    const hit = replay.target(130);
    hit.setAttribute('aria-label', 'Пройти казку знову');
    let timer = 0;
    let pointer: number | null = null;
    let n = 0;
    let began = 0;
    const light = () => studs.forEach((s, i) => { s.style.visibility = i < n ? '' : 'hidden'; });
    const cancel = () => {
      clearInterval(timer);
      timer = 0;
      pointer = null;
      n = 0;
      replay.el.classList.remove('down');
      light();
    };
    light();
    const dismiss = () => {
      cancel();
      shade.remove();
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
      this.currentPage = null;
      this.dismissPage = null;
    };
    this.dismissPage = dismiss;
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    back.addEventListener('pointerdown', (e) => { e.preventDefault(); dismiss(); sfx.play('click'); });
    shade.addEventListener('pointerdown', (e) => { if (e.target === shade) dismiss(); });
    hit.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (pointer !== null) return;
      pointer = e.pointerId;
      hit.setPointerCapture(pointer);
      began = performance.now();
      replay.el.classList.add('down');
      timer = window.setInterval(() => {
        n++;
        light();
        sfx.play('click', { pitch: 1 + n * 0.09 });
        if (n === 8) {
          cancel();
          if (this.onReplay?.(tale.id)) this.close();
        }
      }, 250);
    });
    hit.addEventListener('pointerup', (e) => {
      if (pointer !== e.pointerId) return;
      const short = performance.now() - began < 400;
      cancel();
      if (short) voice.say('tale_replay_hold', { interrupt: true, priority: 7 });
    });
    hit.addEventListener('pointermove', (e) => {
      if (pointer !== e.pointerId) return;
      const r = hit.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cancel();
    });
    hit.addEventListener('pointercancel', cancel);
    hit.addEventListener('lostpointercapture', cancel);
    if (animate) {
      close.drop(0, 30);
      page.drop(0, 30);
      replay.drop(40, 30);
    }
  }

  close(): void {
    if (!this.isOpen) return;
    this.dismissPage?.();
    this.currentSave = null;
    this.root.classList.add('hidden');
    sfx.play('click');
    this.onClose?.();
  }
}
