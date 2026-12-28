"use strict";

/* ---------- Світ: пісочниця з блоків ----------
   Карта генерується з seed, а зберігаються лише зміни гравця. */

/* назва, колір, цятки, твердість (секунди копання), твердий */
const BLOCKS = [
  null,
  ['Трава', '#8a5a34', '#6fbf4a', .35, true],
  ['Земля', '#8a5a34', '#6e4527', .35, true],
  ['Камінь', '#85849c', '#6a6980', .9, true],
  ['Пісок', '#e6cc82', '#d0b265', .3, true],
  ['Вода', '#4a86c8', '#7ab0e0', 0, false],
  ['Колода', '#7c4a2a', '#5d3520', .7, true],
  ['Листя', '#4f9a3d', '#3a7a30', .2, true],
  ['Дошки', '#c99155', '#a56f3a', .6, true],
  ['Вугілля', '#85849c', '#2b2430', 1.1, true],
  ['Залізо', '#85849c', '#e8b595', 1.4, true],
  ['Основа', '#33303c', '#1d1b20', 0, true]
];
const B = { AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, WATER: 5, LOG: 6, LEAVES: 7, PLANKS: 8, COAL: 9, IRON: 10, BEDROCK: 11 };

/* повторюваний генератор випадкових чисел */
const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* плавний шум: випадкові опорні точки та згладжування між ними */
function noise(seed) {
  const value = (x, y) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = t => t * t * (3 - 2 * t);
  return (x, y = 0) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), tx = smooth(x - x0), ty = smooth(y - y0);
    const top = value(x0, y0) + (value(x0 + 1, y0) - value(x0, y0)) * tx;
    const bottom = value(x0, y0 + 1) + (value(x0 + 1, y0 + 1) - value(x0, y0 + 1)) * tx;
    return top + (bottom - top) * ty;
  };
}

function generate(view, seed) {
  const side = view === 'side';
  const W = side ? 400 : 200, H = side ? 120 : 200;
  const map = new Uint8Array(W * H), random = seeded(seed % 2147483646 + 1);
  const n = noise(seed), n2 = noise(seed + 1), n3 = noise(seed + 2);
  const set = (x, y, b) => { if (x >= 0 && y >= 0 && x < W && y < H) map[y * W + x] = b; };
  const ore = depth => {
    const r = random();
    return r < .035 ? B.COAL : r < .05 && depth > .3 ? B.IRON : B.STONE;
  };
  if (side) {
    const sea = 52;
    for (let x = 0; x < W; x++) {
      const ground = Math.round(40 + n(x / 38) * 24 + n2(x / 9) * 5);
      const desert = n3(x / 60) > .62;
      for (let y = ground; y < H; y++) {
        const depth = y - ground;
        let b = depth === 0 ? (desert || ground >= sea ? B.SAND : B.GRASS) : depth < 5 ? (desert ? B.SAND : B.DIRT) : ore(y / H);
        if (depth > 7 && n2(x / 11, y / 7) > .68) b = B.AIR;
        if (y >= H - 2) b = B.BEDROCK;
        set(x, y, b);
      }
      for (let y = sea; y < ground; y++) set(x, y, B.WATER);
      if (!desert && ground < sea && x > 2 && x < W - 3 && x % 6 === 0 && random() < .6) {
        const height = 4 + Math.floor(random() * 3);
        for (let i = 1; i <= height; i++) set(x, ground - i, B.LOG);
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 1; dy++) {
          if (Math.abs(dx) + Math.abs(dy) < 4 && (dx || dy <= 0)) set(x + dx, ground - height - 1 + dy, B.LEAVES);
        }
      }
    }
  } else {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const height = n(x / 28, y / 28) * .75 + n2(x / 8, y / 8) * .25;
      let b = B.AIR;
      if (height < .32) b = B.WATER;
      else if (height < .37) b = B.SAND;
      else if (height > .67) b = ore((height - .6) * 3);
      else if (n3(x / 14, y / 14) > .55 && random() < .22) b = B.LOG;
      if (!x || !y || x === W - 1 || y === H - 1) b = B.BEDROCK;
      set(x, y, b);
    }
  }
  return { W, H, map };
}

/* текстури 16×16 */
const textures = [];
function texture(id) {
  if (!textures[id]) {
    const c = textures[id] = document.createElement('canvas'), random = seeded(id * 977 + 13);
    c.width = c.height = 16;
    const ctx = c.getContext('2d');
    const [, base, dots] = BLOCKS[id];
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = dots;
    if (id === B.PLANKS) for (let y = 3; y < 16; y += 4) { ctx.fillRect(0, y, 16, 1); ctx.fillRect((y * 5) % 16, y - 3, 1, 3); }
    else if (id === B.LOG) for (let x = 2; x < 16; x += 4) ctx.fillRect(x, 0, 2, 16);
    else if (id === B.WATER) for (let i = 0; i < 6; i++) ctx.fillRect(Math.floor(random() * 12), Math.floor(random() * 16), 4, 1);
    else {
      const count = id === B.COAL || id === B.IRON ? 9 : 34;
      const size = id === B.COAL || id === B.IRON ? 3 : 1;
      for (let i = 0; i < count; i++) ctx.fillRect(Math.floor(random() * (17 - size)), Math.floor(random() * (17 - size)), size, size);
    }
    if (id === B.GRASS) {
      ctx.fillStyle = '#6fbf4a';
      ctx.fillRect(0, 0, 16, 4);
      for (let x = 0; x < 16; x += 3) ctx.fillRect(x, 4, 2, 2);
    }
  }
  return textures[id];
}

const World = {
  canvas: $('#worldCanvas'),
  ctx: $('#worldCanvas').getContext('2d'),
  T: 16, ZOOM: 2,
  data: null,      // project.world
  keys: new Set(),
  pointer: null,
  frame: 0,
  saveTimer: 0,

  create(view) {
    return { view: view === 'top' ? 'top' : 'side', seed: 1 + Math.floor(Math.random() * 1e9), changes: {}, inventory: {}, player: null };
  },

  /* перевірка імпортованого світу */
  clean(src) {
    const world = this.create(src.view);
    if (Number.isInteger(src.seed) && src.seed > 0) world.seed = src.seed;
    for (const [k, v] of Object.entries(src.changes || {})) {
      if (/^\d{1,6}$/.test(k) && Number.isInteger(v) && v >= 0 && v < BLOCKS.length) world.changes[k] = v;
    }
    for (const [k, v] of Object.entries(src.inventory || {})) {
      if (BLOCKS[k] && Number.isInteger(v) && v > 0) world.inventory[k] = Math.min(v, 99999);
    }
    const p = src.player;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) world.player = { x: p.x, y: p.y };
    return world;
  },

  open(p) {
    project = p;
    dirty = false;
    this.data = p.world;
    const { W, H, map } = generate(this.data.view, this.data.seed);
    for (const [i, b] of Object.entries(this.data.changes)) if (i < map.length) map[i] = b;
    Object.assign(this, { W, H, map, side: this.data.view === 'side', first: false, mode: 'mine', selected: 0, mining: null, flow: new Set(), clock: 0, angle: -Math.PI / 2 });
    this.spawn();
    $('#worldTitle').textContent = p.name;
    $('#viewBtn').hidden = this.side;
    this.keys.clear();
    $('#worldDialog').showModal();
    this.layout();
    this.resize();
    let last = performance.now(), rest = 0;
    const loop = now => {
      rest += Math.min(.1, (now - last) / 1000);
      last = now;
      while (rest >= 1 / 60) { this.update(1 / 60); rest -= 1 / 60; }
      this.draw();
      this.frame = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(loop);
  },

  close() {
    cancelAnimationFrame(this.frame);
    this.persist();
    this.data = null;
    this.pointer = null;
    this.keys.clear();
    project = null;
    renderHome();
  },

  persist() {
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    if (!this.data) return;
    this.data.player = { x: this.body.x, y: this.body.y };
    save();
  },
  /* зберігаємо не частіше ніж раз на секунду */
  queueSave() { if (!this.saveTimer) this.saveTimer = setTimeout(() => this.persist(), 1000); },

  get(x, y) { return x < 0 || y < 0 || x >= this.W || y >= this.H ? B.BEDROCK : this.map[y * this.W + x]; },
  solid(x, y) {
    const b = this.get(x, y);
    // зверху пісок — це підлога, по ньому ходять
    return b !== B.AIR && BLOCKS[b][4] && !(!this.side && b === B.SAND);
  },
  set(x, y, b) {
    const i = y * this.W + x;
    this.map[i] = b;
    this.data.changes[i] = b;
    if (this.side) for (const j of [i, i - this.W, i - 1, i + 1, i + this.W]) this.flow.add(j);
    this.queueSave();
  },

  spawn() {
    const w = this.side ? .7 : .6, h = this.side ? 1.6 : .6;
    let spot = this.data.player;
    if (!spot) {
      const cx = this.W >> 1;
      if (this.side) {
        // найближча до центру суша: не вода і не крона дерева
        for (let r = 0; !spot && r < this.W / 2; r++) {
          for (const x of [cx + r, cx - r]) {
            let y = 0;
            while (y < this.H - 1 && this.get(x, y) === B.AIR) y++;
            const top = this.get(x, y);
            if (top === B.GRASS || top === B.SAND) { spot = { x: x + .15, y: y - h - .01 }; break; }
          }
        }
        spot = spot || { x: cx + .15, y: 1 };
      } else {
        // найближча до центру вільна клітинка
        for (let r = 0; !spot && r < this.W / 2; r++) {
          for (let dy = -r; dy <= r && !spot; dy++) for (let dx = -r; dx <= r; dx++) {
            if (this.get(cx + dx, (this.H >> 1) + dy) === B.AIR) { spot = { x: cx + dx + .2, y: (this.H >> 1) + dy + .2 }; break; }
          }
        }
      }
    }
    this.body = { x: spot.x, y: spot.y, w, h, vy: 0, ground: false, face: { x: 1, y: 0 } };
  },

  hits(x, y, w, h) {
    for (let j = Math.floor(y); j <= Math.floor(y + h - 1e-6); j++) {
      for (let i = Math.floor(x); i <= Math.floor(x + w - 1e-6); i++) if (this.solid(i, j)) return true;
    }
    return false;
  },
  move(axis, delta) {
    const p = this.body, step = Math.sign(delta) * .05;
    for (let left = Math.abs(delta); left > 1e-6; left -= .05) {
      const d = left < .05 ? Math.sign(delta) * left : step;
      p[axis] += d;
      if (this.hits(p.x, p.y, p.w, p.h)) { p[axis] -= d; return true; }
    }
    return false;
  },

  update(dt) {
    const p = this.body, k = this.keys;
    const dx = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0);
    const dy = (k.has('down') ? 1 : 0) - (k.has('up') ? 1 : 0);
    const wet = this.get(Math.floor(p.x + p.w / 2), Math.floor(p.y + p.h / 2)) === B.WATER;
    const speed = wet ? 2.8 : 5;
    if (this.first) {
      this.angle += dx * 2.4 * dt;
      this.move('x', Math.cos(this.angle) * -dy * speed * .8 * dt);
      this.move('y', Math.sin(this.angle) * -dy * speed * .8 * dt);
      p.face = Math.abs(Math.cos(this.angle)) > Math.abs(Math.sin(this.angle))
        ? { x: Math.sign(Math.cos(this.angle)), y: 0 } : { x: 0, y: Math.sign(Math.sin(this.angle)) };
    } else if (this.side) {
      if (dx) p.face = { x: dx, y: 0 };
      this.move('x', dx * speed * dt);
      const jump = k.has('jump') || k.has('up');
      if (wet) p.vy = jump ? -4 : Math.min(2.5, p.vy + 9 * dt);
      else {
        if (jump && p.ground) p.vy = -10.5;
        p.vy = Math.min(18, p.vy + 28 * dt);
      }
      const falling = p.vy > 0;
      const blocked = this.move('y', p.vy * dt);
      p.ground = blocked && falling;
      if (blocked) p.vy = 0;
    } else {
      if (dx || dy) p.face = dx ? { x: dx, y: 0 } : { x: 0, y: dy };
      const length = Math.hypot(dx, dy) || 1;
      this.move('x', dx / length * speed * dt);
      this.move('y', dy / length * speed * dt);
    }
    this.clock += dt;
    if (this.clock >= .12) { this.clock = 0; this.physics(); }
    this.work(dt);
  },

  /* пісок падає, вода тече (тільки у світі «збоку») */
  physics() {
    if (!this.flow.size) return;
    const cells = [...this.flow].sort((a, b) => b - a).slice(0, 400);
    for (const i of cells) {
      this.flow.delete(i);
      if (i < 0 || i >= this.map.length) continue;
      const x = i % this.W, y = Math.floor(i / this.W), b = this.map[i];
      if (b !== B.SAND && b !== B.WATER) continue;
      const below = this.get(x, y + 1);
      let to = null;
      if (below === B.AIR || (b === B.SAND && below === B.WATER)) to = [x, y + 1];
      else if (b === B.WATER) {
        // убік вода рухається лише туди, звідки зможе впасти
        const side = [-1, 1].find(d => this.get(x + d, y) === B.AIR && this.get(x + d, y + 1) === B.AIR);
        if (side) to = [x + side, y];
      }
      if (!to) continue;
      const other = this.get(to[0], to[1]);
      this.set(to[0], to[1], b);
      this.set(x, y, other);
    }
  },

  /* клітинка, на яку зараз спрямована дія */
  aim() {
    const p = this.body, cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    if (this.first) {
      let before = null;
      for (let d = 0; d < 4; d += .05) {
        const x = Math.floor(cx + Math.cos(this.angle) * d), y = Math.floor(cy + Math.sin(this.angle) * d);
        if (this.solid(x, y)) return this.mode === 'mine' ? { x, y } : before;
        if (d > .9) before = { x, y };
      }
      return this.mode === 'mine' ? null : before;
    }
    const f = p.face;
    if (this.side) {
      // спершу блок перед обличчям, потім біля ніг і під ногами
      const x = Math.floor(cx + f.x * .9);
      const list = [[x, Math.floor(p.y + .3)], [x, Math.floor(p.y + 1.3)], [x, Math.floor(p.y + p.h + .1)], [Math.floor(cx), Math.floor(p.y + p.h + .1)]];
      const found = list.find(([i, j]) => this.mode === 'mine' ? this.solid(i, j) : [B.AIR, B.WATER].includes(this.get(i, j)) && !this.occupied(i, j));
      return found ? { x: found[0], y: found[1] } : null;
    }
    return { x: Math.floor(cx + f.x), y: Math.floor(cy + f.y) };
  },

  occupied(x, y) {
    const p = this.body;
    return x + 1 > p.x && x < p.x + p.w && y + 1 > p.y && y < p.y + p.h;
  },

  reachable(c) {
    const p = this.body;
    return Math.hypot(c.x + .5 - p.x - p.w / 2, c.y + .5 - p.y - p.h / 2) <= 5;
  },

  /* копання триває, поки тримаєш; ставиться по одному блоку */
  work(dt) {
    const touching = this.pointer, button = this.keys.has('act');
    const cell = touching ? this.pointer.cell : button ? this.aim() : null;
    if (!cell || !this.reachable(cell)) { this.mining = null; this.placed = false; return; }
    const b = this.get(cell.x, cell.y);
    const mode = touching && this.pointer.place ? 'place' : this.mode;
    if (mode === 'place') {
      const id = this.items()[this.selected];
      const free = b === B.AIR || b === B.WATER || (!this.side && b === B.SAND);
      if (id && free && !this.occupied(cell.x, cell.y) && !this.placed) {
        this.set(cell.x, cell.y, Number(id));
        if (--this.data.inventory[id] <= 0) delete this.data.inventory[id];
        this.placed = true;
        this.layout();
        Sound.play('click');
      }
      return;
    }
    const hardness = b && BLOCKS[b][3];
    if (!hardness) { this.mining = null; return; }
    if (!this.mining || this.mining.x !== cell.x || this.mining.y !== cell.y) this.mining = { x: cell.x, y: cell.y, time: 0 };
    this.mining.time += dt;
    if (this.mining.time >= hardness) {
      this.set(cell.x, cell.y, B.AIR);
      const drop = b === B.GRASS ? B.DIRT : b;
      this.data.inventory[drop] = (this.data.inventory[drop] || 0) + 1;
      this.mining = null;
      this.layout();
      Sound.play('coin');
    }
  },

  items() { return Object.keys(this.data.inventory); },

  /* інвентар і кнопки під поточний вигляд */
  layout() {
    const items = this.items();
    this.selected = clamp(this.selected, 0, Math.max(0, items.length - 1));
    $('#hotbar').replaceChildren(...(items.length ? items.map((id, i) => {
      const button = el('button'), icon = document.createElement('canvas');
      icon.width = icon.height = 16;
      icon.getContext('2d').drawImage(texture(Number(id)), 0, 0);
      button.title = BLOCKS[id][0];
      button.setAttribute('aria-label', `${BLOCKS[id][0]}: ${this.data.inventory[id]}`);
      button.setAttribute('aria-pressed', i === this.selected);
      button.append(icon, el('small', this.data.inventory[id]));
      button.onclick = () => { this.selected = i; this.setMode('place'); this.layout(); };
      return button;
    }) : [el('span', 'Інвентар порожній: затисни палець на блоці, щоб викопати')]));
    $('[data-w=jump]').hidden = !this.side;
    $('[data-w=up]').style.visibility = $('[data-w=down]').style.visibility = this.side ? 'hidden' : '';
    $('#worldHelp').textContent = this.first ? '▲▼ іти, ◀▶ повертатись' : this.side ? 'Копай, будуй, досліджуй' : 'Копай і будуй';
    $('#viewBtn').textContent = this.first ? '🗺 Зверху' : '👁 Від 1-ї особи';
    this.setMode(this.mode);
  },

  setMode(mode) {
    this.mode = mode;
    $('#modeBtn').textContent = mode === 'mine' ? '⛏ Копати' : '🧱 Ставити';
  },

  toggleView() {
    if (this.side) return;
    this.first = !this.first;
    if (this.first) this.angle = Math.atan2(this.body.face.y, this.body.face.x);
    this.layout();
    this.resize();
  },

  resize() {
    if (!this.data) return;
    const area = this.canvas.parentElement;
    // на великому екрані блоки крупніші
    const zoom = this.first || (area.clientWidth > 900 && area.clientHeight > 450) ? 3 : this.ZOOM;
    this.canvas.width = Math.max(64, Math.round(area.clientWidth / zoom));
    this.canvas.height = Math.max(64, Math.round(area.clientHeight / zoom));
  },

  camera() {
    const T = this.T, p = this.body, { width: w, height: h } = this.canvas;
    const fit = (center, view, size) => Math.round(size <= view ? (size - view) / 2 : clamp(center - view / 2, 0, size - view));
    return { x: fit((p.x + p.w / 2) * T, w, this.W * T), y: fit((p.y + p.h / 2) * T, h, this.H * T) };
  },

  draw() {
    if (!this.data) return;
    this.ctx.imageSmoothingEnabled = false;
    if (this.first) return this.draw3d();
    const ctx = this.ctx, T = this.T, cam = this.camera(), p = this.body;
    const { width: w, height: h } = this.canvas;
    ctx.fillStyle = this.side ? '#93d0ea' : '#7fbb55';
    ctx.fillRect(0, 0, w, h);
    for (let y = Math.floor(cam.y / T); y <= (cam.y + h) / T; y++) {
      for (let x = Math.floor(cam.x / T); x <= (cam.x + w) / T; x++) {
        if (x < 0 || y < 0 || x >= this.W || y >= this.H) continue;
        const b = this.get(x, y), sx = x * T - cam.x, sy = y * T - cam.y;
        if (this.side && y > 56) { ctx.fillStyle = '#3b2a2a'; ctx.fillRect(sx, sy, T, T); }
        if (b) ctx.drawImage(texture(b), sx, sy);
        else if (!this.side && (x * 7 + y * 13) % 5 === 0) { ctx.fillStyle = '#6aa646'; ctx.fillRect(sx + 4, sy + 6, 2, 3); }
        // тінь під стіною дає обʼєм у вигляді зверху
        if (!this.side && !this.solid(x, y) && this.solid(x, y - 1)) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(sx, sy, T, 5); }
      }
    }
    ctx.drawImage(sprite('player'), Math.round((p.x + p.w / 2) * T - cam.x - 8),
      Math.round((p.y + p.h) * T - cam.y - (this.side ? 26 : 14)), 16, this.side ? 26 : 16);
    const target = this.pointer ? this.pointer.cell : this.aim();
    if (target && this.reachable(target)) {
      ctx.strokeStyle = '#fff6dd';
      ctx.lineWidth = 1;
      ctx.strokeRect(target.x * T - cam.x + .5, target.y * T - cam.y + .5, T - 1, T - 1);
    }
    if (this.mining) {
      const m = this.mining, done = m.time / (BLOCKS[this.get(m.x, m.y)]?.[3] || 1);
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fillRect(m.x * T - cam.x, m.y * T - cam.y, T, Math.min(T, Math.round(done * T)));
    }
  },

  /* псевдо-3D: промінь на кожен стовпчик екрана */
  draw3d() {
    const ctx = this.ctx, p = this.body, { width: w, height: h } = this.canvas;
    const px = p.x + p.w / 2, py = p.y + p.h / 2;
    ctx.fillStyle = '#93d0ea';
    ctx.fillRect(0, 0, w, h / 2);
    ctx.fillStyle = '#6fa84a';
    ctx.fillRect(0, h / 2, w, h / 2);
    const plane = .66, dirX = Math.cos(this.angle), dirY = Math.sin(this.angle);
    for (let column = 0; column < w; column++) {
      const c = 2 * column / w - 1;
      const rx = dirX - dirY * plane * c, ry = dirY + dirX * plane * c;
      let mx = Math.floor(px), my = Math.floor(py);
      const ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry), sx = Math.sign(rx), sy = Math.sign(ry);
      let tx = (rx < 0 ? px - mx : mx + 1 - px) * ddx, ty = (ry < 0 ? py - my : my + 1 - py) * ddy;
      let vertical = true;
      for (let i = 0; i < 40; i++) {
        if (tx < ty) { tx += ddx; mx += sx; vertical = true; }
        else { ty += ddy; my += sy; vertical = false; }
        if (this.solid(mx, my)) break;
      }
      if (!this.solid(mx, my)) continue;
      const distance = Math.max(.05, vertical ? tx - ddx : ty - ddy);
      const height = h / distance, top = (h - height) / 2;
      const hit = vertical ? py + distance * ry : px + distance * rx;
      ctx.drawImage(texture(this.get(mx, my)), Math.floor((hit % 1) * 16), 0, 1, 16, column, top, 1, height);
      const shade = Math.min(.7, distance / 30 + (vertical ? 0 : .18));
      ctx.fillStyle = `rgba(20,16,35,${shade})`;
      ctx.fillRect(column, top, 1, height + 1);
    }
    ctx.fillStyle = '#fff6dd';
    ctx.fillRect(w / 2 - 3, h / 2, 7, 1);
    ctx.fillRect(w / 2, h / 2 - 3, 1, 7);
    if (this.mining) {
      ctx.fillRect(w / 2 - 15, h / 2 + 8, 30 * this.mining.time / (BLOCKS[this.get(this.mining.x, this.mining.y)]?.[3] || 1), 3);
    }
  },

  cellAt(e) {
    const point = canvasPoint(this.canvas, e), cam = this.camera();
    return { x: Math.floor((point.x + cam.x) / this.T), y: Math.floor((point.y + cam.y) / this.T) };
  },

  bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      if (!this.data || this.first || this.pointer) return;
      c.setPointerCapture(e.pointerId);
      this.placed = false;
      this.pointer = { id: e.pointerId, place: e.button === 2, cell: this.cellAt(e) };
    });
    c.addEventListener('pointermove', e => { if (this.pointer && e.pointerId === this.pointer.id) this.pointer.cell = this.cellAt(e); });
    const release = e => {
      if (!this.pointer || e.pointerId !== this.pointer.id) return;
      // короткий дотик у режимі «ставити» не має загубитись між кадрами
      if (e.type === 'pointerup') this.work(0);
      this.pointer = null;
      this.mining = null;
      this.placed = false;
    };
    c.addEventListener('pointerup', release);
    c.addEventListener('pointercancel', release);
    c.addEventListener('contextmenu', e => e.preventDefault());

    for (const button of $$('[data-w]')) {
      const key = button.dataset.w;
      button.addEventListener('pointerdown', e => {
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        this.placed = false;
        this.keys.add(key);
        if (key === 'act') this.work(0);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, () => this.keys.delete(key));
      button.addEventListener('contextmenu', e => e.preventDefault());
    }
    $('#modeBtn').onclick = () => this.setMode(this.mode === 'mine' ? 'place' : 'mine');
    $('#viewBtn').onclick = () => this.toggleView();
    $('#worldDialog').addEventListener('close', () => this.close());

    const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'jump', KeyF: 'act' };
    document.addEventListener('keydown', e => {
      if (!this.data) return;
      if (e.code === 'KeyV') this.toggleView();
      else if (e.code === 'KeyE') this.setMode(this.mode === 'mine' ? 'place' : 'mine');
      else if (/^Digit[1-9]$/.test(e.code)) { this.selected = Number(e.code.slice(5)) - 1; this.setMode('place'); this.layout(); }
      else if (MAP[e.code]) { e.preventDefault(); if (!e.repeat) this.placed = false; this.keys.add(MAP[e.code]); }
    });
    document.addEventListener('keyup', e => { if (MAP[e.code]) this.keys.delete(MAP[e.code]); });
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('pagehide', () => { if (this.data) this.persist(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.data) this.persist(); });
    new ResizeObserver(() => this.resize()).observe(c.parentElement);
  }
};
