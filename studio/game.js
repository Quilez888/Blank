"use strict";

/* ---------- Звуки (синтезуються, без файлів) ---------- */
const store = {
  get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* приватний режим */ } }
};
const Sound = {
  ctx: null,
  on: store.get('pixora-sound') !== 'off',
  last: {},
  /* [частота від, частота до, тривалість, форма хвилі] */
  FX: {
    coin: [880, 1400, .09, 'square'], jump: [220, 520, .14, 'square'], hit: [200, 60, .22, 'sawtooth'],
    shoot: [700, 240, .07, 'square'], boom: [140, 40, .2, 'sawtooth'], click: [420, 520, .05, 'triangle'],
    item: [520, 1040, .18, 'triangle'], win: [520, 1560, .5, 'square'], lose: [300, 70, .6, 'triangle']
  },
  /* браузери дозволяють звук лише після дотику або клавіші */
  unlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!this.ctx && Context) this.ctx = new Context();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  play(name) {
    const c = this.ctx;
    if (!this.on || !c || c.state !== 'running' || c.currentTime - (this.last[name] || 0) < .05) return;
    this.last[name] = c.currentTime;
    const [from, to, time, type] = this.FX[name], osc = c.createOscillator(), gain = c.createGain(), t = c.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + time);
    gain.gain.setValueAtTime(.07, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + time);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + time);
  }
};

/* ---------- Гра ---------- */
const textCache = new Map();
/* чіткий піксельний текст: прибираємо напівпрозорі краї */
function pixelText(value, size, color) {
  const key = `${value}|${size}|${color}`;
  if (!textCache.has(key)) {
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
    const font = `700 ${size}px monospace`;
    ctx.font = font;
    c.width = Math.max(1, Math.ceil(ctx.measureText(value).width) + 2);
    c.height = Math.ceil(size * 1.4);
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, 1, c.height / 2);
    const image = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 110 ? 255 : 0;
    ctx.putImageData(image, 0, 0);
    if (textCache.size > 300) textCache.clear();
    textCache.set(key, c);
  }
  return textCache.get(key);
}

const Game = {
  PX: 2, /* один піксель гри = 2 одиниці сцени */
  canvas: $('#gameCanvas'),
  keys: new Set(),
  state: null,
  frame: 0,
  project: null,

  /* іскри та тремтіння екрана */
  burst(o, color, amount = 8) {
    const c = this.center(o), st = this.state;
    for (let i = 0; i < amount && st.sparks.length < 120; i++) {
      const a = Math.PI * 2 * i / amount;
      st.sparks.push({ x: c.x, y: c.y, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110 - 40, life: .4, color });
    }
  },

  open() {
    const world = Scene.size();
    this.canvas.width = world.w / this.PX;
    this.canvas.height = world.h / this.PX;
    this.ctx = this.canvas.getContext('2d');
    const has = (...types) => project.objects.some(o => types.includes(o.type));
    const car = has('car'), ship = has('ship'), walker = has('player');
    const moving = car || ship || walker, side = project.mode === 'Side View';
    const fire = project.objects.some(o => (o.type === 'ship' || o.type === 'player') && o.shoot) || has('sword');
    const jump = side && walker;
    $('#pad').hidden = !moving;
    $('[data-key=jump]').hidden = !jump;
    $('[data-key=fire]').hidden = !fire;
    $('[data-key=up]').style.visibility = $('[data-key=down]').style.visibility = side && !car && !ship ? 'hidden' : '';
    $('#gameTitle').textContent = project.name;
    $('#gameHelp').textContent = !moving ? 'Тисни на обʼєкти' : car ? '▲ газ, ▼ гальмо, ◀▶ кермо' : (side ? '← → і пробіл' : 'Стрілки або WASD') + (fire ? ', F — дія' : '');
    $('#gameDialog').showModal();
    this.start();
    fitCanvas(this.canvas);
  },

  start() {
    cancelAnimationFrame(this.frame);
    this.keys.clear();
    const objects = structuredClone(project.objects).map(o => this.spawnState(o));
    this.state = {
      score: project.startScore, power: 0, auto: 0, over: null, message: '', messageTime: 0, stepTime: 0,
      time: 0, lives: project.lives, safe: 0, limit: project.timeLimit, items: [], bullets: [], laps: 0, rivalLaps: 0,
      next: 0, boost: 0, slip: 0, cooldown: 0, face: { x: 1, y: 0 }, objects, sparks: [], shake: 0,
      total: {
        coins: objects.filter(o => o.type === 'coin').length,
        foes: objects.filter(o => FOES.includes(o.type) || o.type === 'spawner').length,
        plates: objects.filter(o => o.type === 'plate').length
      }
    };
    $('#gameOver').hidden = true;
    for (const o of objects) this.fire(o, 'start');
    let last = performance.now(), rest = 0;
    const loop = now => {
      rest += Math.min(.1, (now - last) / 1000);
      last = now;
      while (rest >= 1 / 60) { this.update(1 / 60); rest -= 1 / 60; }
      this.draw();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  },

  spawnState(o) {
    return Object.assign(o, { x0: o.x, y0: o.y, dir: 1, vx: 0, vy: 0, v: 0, ground: false, health: o.hp, clock: 0, spawned: 0, step: 0 });
  },

  stop() {
    cancelAnimationFrame(this.frame);
    this.state = null;
    this.keys.clear();
  },

  active(o) { return !o.gone && o.visible; },
  hero(o) { return o.type === 'player' || o.type === 'car' || o.type === 'ship'; },
  overlap(a, b, pad = 0) {
    return a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;
  },
  center(o) { return { x: o.x + o.w / 2, y: o.y + o.h / 2 }; },
  distance(a, b) { const p = this.center(a), q = this.center(b); return Math.hypot(p.x - q.x, p.y - q.y); },
  solids(self) { return this.state.objects.filter(o => o !== self && o.solid && this.active(o)); },

  /* рух по одній осі з зупинкою біля твердих обʼєктів і меж сцени */
  push(o, axis, delta) {
    const world = Scene.size(), size = axis === 'x' ? 'w' : 'h';
    const floor = axis === 'x' ? world.w : project.mode === 'Side View' ? world.h - Scene.GRID : world.h;
    const before = o[axis];
    let blocked = false;
    o[axis] += delta;
    for (const s of this.solids(o)) {
      if (!this.overlap(o, s)) continue;
      // гравець штовхає ящик, якщо тому є куди зсунутись
      if (s.type === 'box' && o.type === 'player') {
        const from = s[axis];
        const amount = project.mode === 'Grid View' ? Math.sign(delta) * Scene.GRID : delta;
        if (!this.push(s, axis, amount) && !this.overlap(o, s)) continue;
        if (project.mode === 'Grid View') s[axis] = from;
      }
      // якщо вже були всередині (так розставили в редакторі), не телепортуємо
      if (delta > 0 && before + o[size] <= s[axis] + 1) { o[axis] = s[axis] - o[size]; blocked = true; }
      else if (delta < 0 && before >= s[axis] + s[size] - 1) { o[axis] = s[axis] + s[size]; blocked = true; }
    }
    const limit = Math.max(0, floor - o[size]);
    if (o[axis] > limit) { o[axis] = limit; blocked = true; }
    if (o[axis] < 0) { o[axis] = 0; blocked = true; }
    return blocked;
  },

  moveHero(o, dt, dx, dy, step) {
    const st = this.state, k = this.keys, fast = st.boost > 0 ? 1.6 : 1;
    if (o.type === 'car') {
      const roads = st.objects.filter(r => r.type === 'road' && this.active(r)), c = this.center(o);
      const onRoad = !roads.length || roads.some(r => c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h);
      const top = o.speed * fast * (onRoad ? 1 : .45);
      if (st.slip > 0) o.rotation += 420 * dt;
      else {
        o.rotation += dx * 170 * dt * (o.v < 0 ? -1 : 1);
        o.v += (k.has('up') ? 240 : k.has('down') ? -260 : -o.v * 1.6) * dt;
      }
      o.v = clamp(o.v, -top * .4, top);
      const a = o.rotation * Math.PI / 180;
      const hitX = this.push(o, 'x', Math.sin(a) * o.v * dt), hitY = this.push(o, 'y', -Math.cos(a) * o.v * dt);
      if (hitX || hitY) o.v *= .9;
    } else if (o.type === 'player' && project.mode === 'Side View') {
      this.push(o, 'x', dx * o.speed * fast * dt);
      if ((k.has('jump') || k.has('up')) && o.ground) { o.vy = -o.jump; Sound.play('jump'); }
      o.vy = Math.min(700, o.vy + 1400 * dt);
      const falling = o.vy > 0;
      const hit = this.push(o, 'y', o.vy * dt);
      o.ground = hit && falling;
      if (hit) o.vy = 0;
    } else if (project.mode === 'Grid View' && o.type === 'player') {
      if (!step) return;
      const axis = dx ? 'x' : 'y', from = o[axis];
      if (this.push(o, axis, (dx || dy) * Scene.GRID)) o[axis] = from;
    } else {
      const length = Math.hypot(dx, dy) || 1;
      this.push(o, 'x', dx / length * o.speed * fast * dt);
      this.push(o, 'y', dy / length * o.speed * fast * dt);
    }
  },

  /* йде по точках маршруту; повертає true, коли дійшов до останньої */
  follow(o, points, dt, loop) {
    if (!points.length) return false;
    const target = this.center(points[o.step % points.length]), c = this.center(o);
    const dx = target.x - c.x, dy = target.y - c.y, d = Math.hypot(dx, dy), move = o.speed * dt;
    if (d <= move + 2) {
      o.step++;
      if (o.step >= points.length) {
        if (!loop) return true;
        o.step = 0;
      }
    } else {
      o.x += dx / d * move;
      o.y += dy / d * move;
      if (o.type === 'rival') o.rotation = Math.atan2(dx, -dy) * 180 / Math.PI;
    }
    return false;
  },

  moveFoe(o, dt, hero) {
    const world = Scene.size(), st = this.state;
    if (o.move === 'patrol' && o.range > 0) {
      o.x += o.dir * o.speed * dt;
      if (Math.abs(o.x - o.x0) >= o.range) { o.x = o.x0 + o.dir * o.range; o.dir *= -1; }
    } else if (o.move === 'chase' && hero && this.distance(o, hero) <= o.range) {
      const a = this.center(o), b = this.center(hero), d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      this.push(o, 'x', (b.x - a.x) / d * o.speed * dt);
      this.push(o, 'y', (b.y - a.y) / d * o.speed * dt);
    } else if (o.move === 'down') {
      o.y += o.speed * dt;
      if (o.y > world.h) { o.y = -o.h; o.x = (o.x + 137) % Math.max(1, world.w - o.w); o.touching = false; }
    } else if (o.move === 'path') {
      const points = st.objects.filter(p => p.type === 'waypoint');
      const base = st.objects.find(p => p.type === 'base' && this.active(p));
      if (this.follow(o, base ? [...points, base] : points, dt, false)) {
        o.gone = true;
        this.damage();
      }
    }
  },

  shoot(hero) {
    const st = this.state;
    if (st.cooldown > 0) return;
    if (hero.shoot) {
      const dir = hero.type === 'ship' ? { x: 0, y: -1 } : st.face, c = this.center(hero);
      st.bullets.push({ x: c.x - 3, y: c.y - 3, w: 6, h: 6, vx: dir.x * 340, vy: dir.y * 340 });
      st.cooldown = .28;
      Sound.play('shoot');
    } else if (st.items.includes('Меч')) {
      for (const f of st.objects) if (FOES.includes(f.type) && this.active(f) && this.distance(f, hero) < 56) this.hurtFoe(f, 1);
      st.swing = .15;
      Sound.play('shoot');
      st.cooldown = .35;
    }
  },

  hurtFoe(o, amount) {
    o.health = (o.health || 1) - amount;
    o.flash = .12;
    if (o.health <= 0) {
      this.burst(o, '#ff9a5c', 12);
      Sound.play('boom');
      this.fire(o, 'destroyed');
      o.gone = true;
    }
  },

  damage() {
    const st = this.state;
    if (st.over) return;
    st.lives--;
    st.safe = 1.2;
    st.shake = .3;
    Sound.play('hit');
    if (st.lives <= 0) this.finish('lose');
  },

  respawn(hero) {
    Object.assign(hero, { x: hero.x0, y: hero.y0, vy: 0, v: 0 });
  },

  update(dt) {
    const st = this.state;
    if (!st || st.over) return;
    st.time += dt;
    st.shake -= dt;
    for (const q of st.sparks) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 320 * dt; q.life -= dt; }
    st.sparks = st.sparks.filter(q => q.life > 0);
    for (const o of st.objects) if (this.hero(o)) { o.px = o.x; o.py = o.y; }
    for (const t of ['messageTime', 'safe', 'boost', 'slip', 'cooldown', 'swing']) st[t] = (st[t] || 0) - dt;
    st.score += st.auto * dt;
    const k = this.keys;
    const dx = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0);
    const dy = (k.has('down') ? 1 : 0) - (k.has('up') ? 1 : 0);
    if (dx || dy) st.face = dx ? { x: dx, y: 0 } : project.mode === 'Side View' ? st.face : { x: 0, y: dy };
    const grid = project.mode === 'Grid View';
    st.stepTime -= dt;
    const step = grid && (dx || dy) && st.stepTime <= 0;
    if (step) st.stepTime = .18;
    if (!dx && !dy) st.stepTime = 0;

    let hero = st.objects.find(o => this.hero(o) && this.active(o));
    // спочатку платформи, щоб гравець їхав разом з ними
    for (const o of st.objects) {
      if (o.type !== 'movplat' || !this.active(o)) continue;
      const rider = st.objects.find(p => p.type === 'player' && p.ground && this.overlap(p, o, 1));
      const from = o.x;
      o.x += o.dir * o.speed * dt;
      if (Math.abs(o.x - o.x0) >= o.range) { o.x = o.x0 + o.dir * o.range; o.dir *= -1; }
      if (rider) this.push(rider, 'x', o.x - from);
    }
    for (const o of [...st.objects]) {
      if (!this.active(o)) continue;
      if (this.hero(o)) this.moveHero(o, dt, dx, dy, step);
      else if (FOES.includes(o.type)) { this.moveFoe(o, dt, hero); o.flash -= dt; }
      else if (o.type === 'rival') {
        const points = st.objects.filter(p => p.type === 'waypoint'), before = o.step;
        this.follow(o, points, dt, true);
        if (before && !o.step) {
          st.rivalLaps++;
          if (project.goal.type === 'laps' && st.rivalLaps >= project.goal.value) this.finish('lose');
        }
      } else if (o.type === 'tower') {
        o.clock -= dt;
        const foe = o.clock <= 0 && st.objects.find(f => FOES.includes(f.type) && this.active(f) && this.distance(o, f) <= o.range);
        if (foe) {
          const a = this.center(o), b = this.center(foe), d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          st.bullets.push({ x: a.x - 3, y: a.y - 3, w: 6, h: 6, vx: (b.x - a.x) / d * 340, vy: (b.y - a.y) / d * 340 });
          o.clock = o.interval;
        }
      } else if (o.type === 'spawner' && o.spawned < o.count) {
        o.clock -= dt;
        if (o.clock <= 0) {
          o.clock = Math.max(.2, o.interval);
          o.spawned++;
          const foe = normalize({ id: uid(), type: 'invader', name: 'Загарбник', w: 28, h: 28, x: o.x + o.w / 2 - 14, y: o.y + o.h / 2 - 14, rotation: 0, visible: true, hp: o.hp, speed: o.speed });
          st.objects.push(this.spawnState(foe));
          if (o.spawned >= o.count) o.gone = true;
        }
      }
    }
    // машина має пройти точки маршруту по черзі, інакше коло не рахується
    const car = st.objects.find(o => o.type === 'car' && this.active(o));
    const route = st.objects.filter(p => p.type === 'waypoint');
    if (car && st.next < route.length && this.distance(car, route[st.next]) < 60) st.next++;
    if (car) hero = car;
    if (hero && k.has('fire')) this.shoot(hero);

    for (const b of st.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const foe = st.objects.find(f => FOES.includes(f.type) && this.active(f) && this.overlap(b, f));
      const world = Scene.size();
      if (foe) this.hurtFoe(foe, 1);
      b.gone = !!foe || b.x < 0 || b.y < 0 || b.x > world.w || b.y > world.h || this.solids().some(s => this.overlap(b, s));
    }
    st.bullets = st.bullets.filter(b => !b.gone);

    const heroes = st.objects.filter(o => this.hero(o) && this.active(o));
    for (const o of st.objects) {
      if (!this.active(o) || this.hero(o)) continue;
      const toucher = heroes.find(p => this.overlap(p, o, o.solid ? 1 : 0));
      const touching = !!toucher;
      const harmful = touching && o.rules.some(r => r.when === 'touch' && r.do === 'damage');
      // шкода повторюється, поки торкаєшся, решта спрацьовує в момент дотику
      if (touching && (!o.touching || (harmful && st.safe <= 0))) this.fire(o, 'touch', toucher);
      else if (!touching && o.touching) this.fire(o, 'leave', heroes[0]);
      o.touching = touching;
    }
    for (const o of st.objects) {
      if (o.gone) continue;
      for (const r of o.rules) {
        if (r.when === 'score' && !r.done && st.score >= r.at) { r.done = true; this.run(o, r, hero); }
        else if (r.when === 'after' && !r.done && st.time >= r.at) { r.done = true; this.run(o, r, hero); }
        else if (r.when === 'timer') {
          r.next = r.next ?? Math.max(.2, r.at);
          if (st.time >= r.next) { r.next += Math.max(.2, r.at); this.run(o, r, hero); }
        }
      }
    }
    // хода: лічильник кроків і напрямок погляду
    for (const o of st.objects) {
      if (o.type !== 'player' || !this.active(o)) continue;
      const moved = o.x - o.px;
      if (moved) o.flip = moved < 0;
      o.walk = moved || (project.mode !== 'Side View' && o.y !== o.py) ? (o.walk || 0) + dt : 0;
      // у покроковому режимі рух триває один кадр, тому анімацію тримаємо трохи довше
      if (moved || o.y !== o.py) o.hop = .12; else o.hop -= dt;
    }
    this.checkGoal();
  },

  checkGoal() {
    const st = this.state, { type, value } = project.goal, t = st.total;
    if (st.over) return;
    const alive = o => !o.gone;
    if ((type === 'score' && st.score >= value)
      || (type === 'collect' && t.coins && !st.objects.some(o => o.type === 'coin' && alive(o)))
      || (type === 'enemies' && t.foes && !st.objects.some(o => (FOES.includes(o.type) || o.type === 'spawner') && alive(o)))
      || (type === 'survive' && st.time >= value)
      || (type === 'laps' && st.laps >= value)
      || (type === 'plates' && t.plates && st.objects.filter(o => o.type === 'plate').every(p =>
        st.objects.some(b => b.type === 'box' && this.active(b) && this.distance(p, b) < 16)))) this.finish('win');
    else if (st.limit > 0 && st.time >= st.limit) this.finish('lose');
  },

  /* спершу відбираємо правила, щоб «прибрати себе» не скасувало решту */
  fire(o, when, hero) {
    for (const r of o.rules.filter(r => r.when === when)) this.run(o, r, hero);
  },

  run(o, r, hero) {
    const st = this.state;
    if (st.over || (r.once && r.used)) return;
    if (r.cond === 'item' && !st.items.includes(r.condText)) return;
    if (r.cond === 'noitem' && st.items.includes(r.condText)) return;
    if (r.cond === 'score' && st.score < r.condValue) return;
    r.used = true;
    hero = hero || st.objects.find(h => this.hero(h));
    const targets = r.target === 'self' ? [o]
      : r.target === 'type:door' ? st.objects.filter(t => t.type === 'door')
      : st.objects.filter(t => t.id === r.target);
    const say = (message, seconds) => { st.message = message; st.messageTime = seconds; };
    const pay = () => {
      r.price = r.price ?? Math.max(0, r.cost);
      if (st.score < r.price) { say(`Бракує: ${project.scoreName}`, 1); return false; }
      st.score -= r.price;
      return true;
    };
    switch (r.do) {
      case 'score':
        st.score += r.value + (r.when === 'click' ? st.power : 0);
        if (r.when !== 'timer') { Sound.play(r.when === 'click' ? 'click' : 'coin'); this.burst(o, '#ffd34e', 6); }
        break;
      case 'remove': targets.forEach(t => t.gone = true); break;
      case 'show': targets.forEach(t => t.visible = true); break;
      case 'hide': targets.forEach(t => t.visible = false); break;
      case 'toggle': targets.forEach(t => t.visible = !t.visible); break;
      case 'message': say(r.text, 2.5); break;
      case 'give': if (r.text && !st.items.includes(r.text)) { st.items.push(r.text); say(`Отримано: ${r.text}`, 1.5); Sound.play('item'); this.burst(o, '#fff6dd'); } break;
      case 'take': st.items = st.items.filter(i => i !== r.text); break;
      case 'damage': if (st.safe <= 0) this.damage(); break;
      case 'heal': st.lives++; Sound.play('item'); this.burst(o, '#ef8fa8'); break;
      case 'respawn': if (hero) this.respawn(hero); break;
      case 'checkpoint': if (hero) { hero.x0 = o.x; hero.y0 = o.y + o.h - hero.h; say('Збережено місце', 1); } break;
      case 'teleport': if (hero && targets[0]) {
        const t = targets[0];
        hero.x = t.x + (t.w - hero.w) / 2;
        hero.y = t.y + (t.h - hero.h) / 2;
        hero.vy = 0;
        t.touching = true; // щоб парний портал не кинув одразу назад
      } break;
      case 'bounce': if (hero) { hero.vy = -r.value; hero.ground = false; Sound.play('jump'); } break;
      case 'boost': st.boost = r.value; if (hero && hero.type === 'car') hero.v = hero.speed * 1.6; break;
      case 'slip': st.slip = .7; break;
      case 'lap': {
        const route = st.objects.filter(p => p.type === 'waypoint');
        if (st.next >= route.length && (route.length || st.time - (st.lapTime || 0) > 3)) {
          st.laps++;
          st.next = 0;
          st.lapTime = st.time;
          say(`Коло ${st.laps}`, 1.2);
        }
        break;
      }
      case 'addTime': if (st.limit > 0) st.limit += r.value; break;
      case 'build': if (pay()) Object.assign(o, { type: 'tower', range: 110, interval: .6, clock: 0, rules: [] }); break;
      case 'buyPower':
      case 'buyAuto': if (pay()) {
        st[r.do === 'buyPower' ? 'power' : 'auto'] += r.value;
        r.price = Math.ceil(r.price * 1.5);
      } break;
      case 'win':
      case 'lose': this.finish(r.do);
    }
  },

  finish(result) {
    this.state.over = result;
    this.keys.clear();
    $('#gameOver b').textContent = result === 'win' ? '★ ПЕРЕМОГА ★' : 'ГРУ ЗАКІНЧЕНО';
    $('#gameOver').hidden = false;
    Sound.play(result);
    let message = '';
    if (result === 'win') {
      const key = `pixora-best-${project.id}`, time = Math.round(this.state.time * 10) / 10;
      const best = Number(store.get(key)) || 0;
      // у режимі «протриматися» час завжди однаковий, тож рекорд не рахуємо
      if (project.goal.type !== 'survive') {
        message = !best || time < best ? `Час ${time} с — новий рекорд!` : `Час ${time} с · рекорд ${best} с`;
        if (!best || time < best) store.set(key, time);
      }
    }
    $('#result').textContent = message;
  },

  click(e) {
    const st = this.state;
    if (!st || st.over) return;
    const c = canvasPoint(this.canvas, e), p = { x: c.x * this.PX, y: c.y * this.PX };
    const list = layered(st.objects);
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i];
      if (!this.active(o) || !o.rules.some(r => r.when === 'click')) continue;
      const l = Scene.toLocal(o, p);
      if (Math.abs(l.x) <= o.w / 2 && Math.abs(l.y) <= o.h / 2) {
        o.pressed = performance.now();
        this.fire(o, 'click');
        return;
      }
    }
  },

  draw() {
    const st = this.state;
    if (!st) return;
    const ctx = this.ctx, px = this.PX, world = Scene.size();
    ctx.setTransform(1 / px, 0, 0, 1 / px, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (st.shake > 0 && !st.over) ctx.translate((Math.random() - .5) * 14, (Math.random() - .5) * 14);
    Scene.drawBackground(world, ctx);
    const text = (o, size, color) => {
      let value = o.text;
      const buy = o.rules.find(r => r.do === 'buyPower' || r.do === 'buyAuto');
      if (buy) value += ` (${buy.price ?? buy.cost})`;
      const img = pixelText(value, Math.max(11, Math.round(size / px)), color);
      const w = Math.min(img.width * px, o.w), h = img.height * px * (w / (img.width * px));
      ctx.imageSmoothingEnabled = false;
      if (o.type === 'text') ctx.drawImage(pixelText(value, Math.max(11, Math.round(size / px)), '#3b2230'), -w / 2 + px, -h / 2 + px, w, h);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    };
    const now = performance.now();
    for (const o of layered(st.objects)) {
      if (!this.active(o) || o.type === 'waypoint') continue;
      // після втрати життя гравець блимає
      if (this.hero(o) && st.safe > 0 && Math.floor(st.safe * 10) % 2) continue;
      ctx.save();
      // позиція округлюється до пікселя гри, щоб картинка не «пливла»
      ctx.translate(Math.round((o.x + o.w / 2) / px) * px, Math.round((o.y + o.h / 2) / px) * px);
      ctx.rotate(o.rotation * Math.PI / 180);
      if (now - o.pressed < 100) ctx.scale(.92, .92);
      if (o.flash > 0) ctx.globalAlpha = .4;
      if (o.type === 'player') {
        if (o.hop > 0) ctx.translate(0, Math.floor(st.time * 10) % 2 ? -px : 0);
        if (o.flip) ctx.scale(-1, 1);
        if (project.mode === 'Side View' && !o.ground) ctx.scale(.92, 1.08);
      } else if (o.type === 'coin') ctx.scale(Math.max(.25, Math.abs(Math.cos(st.time * 4 + o.x))), 1);
      else if (o.type === 'enemy' || o.type === 'monster') {
        const squash = Math.sin(st.time * 8 + o.x0) * .08;
        ctx.scale(1 + squash, 1 - squash);
      }
      Scene.paint(ctx, o, text);
      ctx.restore();
    }
    ctx.fillStyle = '#ffd34e';
    for (const b of st.bullets) ctx.fillRect(b.x, b.y, b.w, b.h);
    for (const q of st.sparks) { ctx.fillStyle = q.color; ctx.fillRect(Math.round(q.x / px) * px, Math.round(q.y / px) * px, px * 3, px * 3); }
    const hero = st.objects.find(o => this.hero(o) && this.active(o));
    if (st.swing > 0 && hero) {
      ctx.strokeStyle = '#fff6dd';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(hero.x + hero.w / 2, hero.y + hero.h / 2, 40, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let top = 3;
    const label = value => {
      const img = pixelText(value, 12, '#3b2230');
      const w = Math.min(img.width, this.canvas.width - 16), x = Math.round((this.canvas.width - w) / 2);
      woodPanel(ctx, x - 6, top, w + 12, img.height + 6, '#f6d593', '#ffe9b8', '#d9a05b', 1);
      ctx.drawImage(img, x, top + 3, w, img.height);
      top += img.height + 8;
    };
    const goal = project.goal, line = [];
    if (project.showScore) line.push(`${project.scoreName}: ${Math.floor(st.score)}${goal.type === 'score' ? `/${goal.value}` : ''}${st.auto ? ` +${st.auto}/с` : ''}`);
    if (project.lives > 1 || st.lives > 1) line.push(`♥${Math.max(0, st.lives)}`);
    if (line.length) label(line.join('  '));
    const extra = [];
    if (goal.type === 'laps') extra.push(`Коло ${st.laps}/${goal.value}`);
    if (goal.type === 'survive') extra.push(`Тримайся ${Math.max(0, Math.ceil(goal.value - st.time))}с`);
    else if (st.limit > 0) extra.push(`Час ${Math.max(0, Math.ceil(st.limit - st.time))}с`);
    if (st.items.length) extra.push(st.items.join(', '));
    if (extra.length) label(extra.join('  '));
    if (st.messageTime > 0 && st.message) label(st.message);
  }
};

