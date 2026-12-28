"use strict";

/* ---------- Сцена ---------- */
const Scene = {
  canvas: $('#scene'),
  ctx: $('#scene').getContext('2d'),
  view: { s: 1, ox: 0, oy: 0, w: 0, h: 0 },
  drag: null,
  GRID: 40,

  size() { return project.orientation === 'Portrait' ? { w: 360, h: 640 } : { w: 640, h: 360 }; },

  resize() {
    if (!project) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const world = this.size();
    const s = Math.max(.05, Math.min((rect.width - 24) / world.w, (rect.height - 24) / world.h));
    this.view = { s, ox: (rect.width - world.w * s) / 2, oy: (rect.height - world.h * s) / 2, w: rect.width, h: rect.height, dpr };
    this.draw();
  },

  draw() {
    if (!project) return;
    const { ctx, view } = this;
    const world = this.size();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.save();
    ctx.translate(view.ox, view.oy);
    ctx.scale(view.s, view.s);
    this.drawBackground(world);
    for (const o of layered(project.objects)) this.drawObject(o);
    const sel = this.selected();
    if (sel) this.drawSelection(sel);
    ctx.restore();
  },

  drawBackground({ w, h }, ctx = this.ctx) {
    const g = this.GRID;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(background(project.mode, w, h, project.objects.some(o => o.type === 'ship')), 0, 0, w, h);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    /* допоміжна сітка тільки в редакторі; в ізометрії вона є і в грі */
    if (project.mode === 'Isometric') {
      ctx.strokeStyle = 'rgba(40,80,30,.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = -w; k <= h + w; k += g) {
        ctx.moveTo(0, k); ctx.lineTo(w, k + w / 2);
        ctx.moveTo(0, k); ctx.lineTo(w, k - w / 2);
      }
      ctx.stroke();
    } else if (ctx === this.ctx && project.mode !== 'Side View') {
      ctx.strokeStyle = 'rgba(59,34,48,.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= w; x += g) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      for (let y = 0; y <= h; y += g) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();
    }
    ctx.restore();
  },

  drawObject(o) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    ctx.rotate(o.rotation * Math.PI / 180);
    ctx.globalAlpha = o.visible ? 1 : .2;
    const x = -o.w / 2, y = -o.h / 2;
    this.paint(ctx, o);
    if (!o.visible) {
      ctx.globalAlpha = .7;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#555';
      ctx.strokeRect(x, y, o.w, o.h);
    }
    ctx.restore();
  },

  paint(ctx, o, text) {
    const x = -o.w / 2, y = -o.h / 2;
    const asset = o.asset && project.assets[o.asset];
    if (asset) {
      const img = this.image(o.asset, asset);
      if (img.complete && img.naturalWidth) {
        ctx.imageSmoothingEnabled = !asset.pixel;
        ctx.drawImage(img, x, y, o.w, o.h);
      }
    } else if (['platform', 'rect', 'road', 'finishline', 'movplat'].includes(o.type)) {
      tiles(ctx, o.type, x, y, o.w, o.h);
    } else if (ART[o.type] || SHAPES[o.type]) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite(o.type), x, y, o.w, o.h);
    } else if (o.type === 'button') {
      woodPanel(ctx, x, y, o.w, o.h, '#d4493f', '#f27b5c', '#8f2a33', 3);
    } else if (o.type === 'upgrade') {
      woodPanel(ctx, x, y, o.w, o.h);
    }
    if (o.type === 'text' || o.type === 'button' || o.type === 'upgrade') {
      const color = o.type === 'upgrade' ? '#3b2230' : '#fff6dd';
      const size = o.type === 'text' ? o.h * .75 : Math.min(22, o.h * .4);
      if (text) text(o, size, color);
      else {
        ctx.fillStyle = color;
        ctx.font = `700 ${size}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (o.type === 'text') { ctx.fillStyle = '#3b2230'; ctx.fillText(o.text, 2, 2, o.w); ctx.fillStyle = color; }
        ctx.fillText(o.text, 0, 0, o.w);
      }
    }
  },

  image(id, asset) {
    let img = images.get(id);
    if (!img) {
      img = new Image();
      img.onload = () => this.draw();
      img.src = asset.src;
      images.set(id, img);
    }
    return img;
  },

  corners(o) {
    const a = o.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const lx = sx * o.w / 2, ly = sy * o.h / 2;
      return { sx, sy, x: cx + lx * c - ly * s, y: cy + lx * s + ly * c };
    });
  },

  drawSelection(o) {
    const ctx = this.ctx, px = 1 / this.view.s, pts = this.corners(o);
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = '#d0006f';
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7 * px, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  },

  selected() { return project && project.objects.find(o => o.id === selectedId); },

  point(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.view.ox) / this.view.s, y: (e.clientY - r.top - this.view.oy) / this.view.s };
  },

  toLocal(o, p) {
    const a = -o.rotation * Math.PI / 180, dx = p.x - o.x - o.w / 2, dy = p.y - o.y - o.h / 2;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  },

  hit(p) {
    const pad = 6 / this.view.s;
    const list = layered(project.objects);
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i], l = this.toLocal(o, p);
      if (Math.abs(l.x) <= o.w / 2 + pad && Math.abs(l.y) <= o.h / 2 + pad) return o;
    }
    return null;
  },

  down(e) {
    if (!project || this.drag || !e.isPrimary || e.button > 0) return;
    if (document.activeElement) document.activeElement.blur();
    const p = this.point(e);
    const sel = this.selected();
    const reach = (e.pointerType === 'mouse' ? 10 : 20) / this.view.s;
    // на дрібному обʼєкті зони кутів не повинні перекривати середину, інакше його не перетягнути
    let limit = reach;
    if (sel) {
      const l = this.toLocal(sel, p);
      if (Math.abs(l.x) < sel.w / 2 && Math.abs(l.y) < sel.h / 2) limit = Math.min(reach, Math.min(sel.w, sel.h) / 3);
    }
    const corner = sel && this.corners(sel).find(c => Math.hypot(c.x - p.x, c.y - p.y) <= limit);
    if (corner) {
      const opposite = this.corners(sel).find(c => c.sx === -corner.sx && c.sy === -corner.sy);
      this.drag = { type: 'resize', o: sel, corner, opposite };
    } else {
      const o = this.hit(p);
      selectedId = o ? o.id : null;
      this.drag = { type: o ? 'move' : 'none', o, start: p, x: o && o.x, y: o && o.y };
    }
    this.drag.id = e.pointerId;
    this.drag.from = { x: e.clientX, y: e.clientY };
    this.drag.moved = false;
    this.canvas.setPointerCapture(e.pointerId);
    this.draw();
  },

  move(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id || d.type === 'none') return;
    if (!d.moved && Math.hypot(e.clientX - d.from.x, e.clientY - d.from.y) < 4) return;
    d.moved = true;
    const p = this.point(e), o = d.o;
    if (d.type === 'move') {
      let x = d.x + p.x - d.start.x, y = d.y + p.y - d.start.y;
      if (project.mode === 'Grid View') {
        x = Math.round(x / this.GRID) * this.GRID;
        y = Math.round(y / this.GRID) * this.GRID;
      }
      o.x = round(x);
      o.y = round(y);
    } else {
      this.resizeObject(d, p);
    }
    markDirty();
    syncInspector(false);
    this.draw();
  },

  /* Протилежний кут залишається на місці, навіть якщо обʼєкт повернутий */
  resizeObject({ o, corner, opposite }, p) {
    const a = o.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const dx = p.x - opposite.x, dy = p.y - opposite.y;
    const w = Math.max(8, (dx * c + dy * s) * corner.sx);
    const h = Math.max(8, (-dx * s + dy * c) * corner.sy);
    const hx = corner.sx * w / 2, hy = corner.sy * h / 2;
    const cx = opposite.x + hx * c - hy * s, cy = opposite.y + hx * s + hy * c;
    Object.assign(o, { w: round(w), h: round(h), x: round(cx - w / 2), y: round(cy - h / 2) });
  },

  up(e) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    this.drag = null;
    syncInspector();
    this.draw();
  },

  add(type, extra = {}) {
    const world = this.size();
    const [label, w, h] = TYPES[type];
    const shift = (project.objects.length % 6) * 16;
    const size = { w: extra.w || w, h: extra.h || h };
    const o = normalize({
      id: uid(), type, name: `${label} ${project.objects.filter(i => i.type === type).length + 1}`,
      x: Math.round((world.w - size.w) / 2 + shift), y: Math.round((world.h - size.h) / 2 + shift),
      rotation: 0, visible: true, ...extra, ...size
    });
    History.commit();
    project.objects.push(o);
    selectedId = o.id;
    markDirty();
    History.commit();
    syncInspector();
    this.draw();
  },

  remove() {
    if (!this.selected()) return;
    History.commit();
    project.objects = project.objects.filter(o => o.id !== selectedId);
    // прибираємо картинки, які більше не використовує жоден обʼєкт
    for (const id of Object.keys(project.assets)) {
      if (![...project.objects, ...project.custom].some(o => o.asset === id)) delete project.assets[id];
    }
    selectedId = null;
    markDirty();
    History.commit();
    syncInspector();
    this.draw();
    toast('Обʼєкт видалено');
  }
};

/* ---------- Інспектор ---------- */
function syncInspector(updateVisibility = true) {
  const o = Scene.selected();
  const panel = $('#inspector');
  if (updateVisibility) panel.hidden = !o;
  if (!o) return;
  $('#textField').hidden = !['text', 'button', 'upgrade'].includes(o.type);
  $$('[data-need]').forEach(n => n.hidden = o[n.dataset.need] === undefined);
  $('#behave').value = o.type;
  const skin = $('#skin');
  skin.replaceChildren(new Option('Стандартний', ''),
    ...Object.keys(project.assets).map((id, i) => new Option(`Мій малюнок ${i + 1}`, id)));
  skin.value = o.asset || '';
  skin.parentElement.hidden = o.type === 'image' || !Object.keys(project.assets).length;
  if (updateVisibility) renderRules(o);
  for (const input of $$('[data-prop]')) {
    if (input === document.activeElement) continue;
    const value = o[input.dataset.prop];
    if (input.type === 'checkbox') input.checked = value;
    else input.value = value ?? '';
  }
}

function onInspectorInput(e) {
  const input = e.target, key = input.dataset.prop, o = Scene.selected();
  if (!key || !o) return;
  if (input.type === 'checkbox') o[key] = input.checked;
  else if (input.type === 'number') {
    const v = input.valueAsNumber;
    if (!Number.isFinite(v)) return;
    if ((key === 'w' || key === 'h') && v < 4) return;
    o[key] = clamp(v, -10000, 10000);
  } else o[key] = input.value;
  markDirty();
  Scene.draw();
}

/* Редактор правил «коли → якщо → тоді» */
const NUMBER_LABEL = { score: 'Скільки (можна з мінусом)', bounce: 'Сила', boost: 'Секунд', buyPower: '+ до кліку', buyAuto: '+ за секунду', addTime: 'Секунд' };
function renderRules(o, box = $('#rules'), objects = project.objects) {
  const changed = () => { if (box.id === 'rules') markDirty(); };
  box.replaceChildren(...o.rules.map((r, index) => {
    const card = el('div', undefined, 'rule');
    const field = (label, control, key, wide) => {
      const wrap = el('label', label, wide ? 'wide' : '');
      control.value = r[key] ?? '';
      control.addEventListener('input', () => {
        if (control.type === 'number') {
          if (!Number.isFinite(control.valueAsNumber)) return;
          r[key] = clamp(control.valueAsNumber, -1000000, 1000000);
        } else r[key] = control.value;
        changed();
        if (['when', 'do', 'cond'].includes(key)) renderRules(o, box, objects);
      });
      wrap.append(control);
      card.append(wrap);
    };
    const select = options => {
      const s = el('select');
      s.append(...options.map(([value, label]) => new Option(label, value)));
      return s;
    };
    const input = type => { const i = el('input'); i.type = type; return i; };
    const others = objects.filter(t => t !== o).map(t => [t.id, t.name]);
    field('Коли', select(Object.entries(WHEN)), 'when', true);
    if (r.when === 'score') field('Яке значення', input('number'), 'at', true);
    if (r.when === 'timer' || r.when === 'after') field('Секунд', input('number'), 'at', true);
    field('Якщо', select(Object.entries(CONDS)), 'cond', true);
    if (r.cond === 'item' || r.cond === 'noitem') field('Назва предмета', input('text'), 'condText', true);
    if (r.cond === 'score') field('Не менше', input('number'), 'condValue', true);
    field('Тоді', select(Object.entries(ACTIONS)), 'do', true);
    if (['remove', 'show', 'hide', 'toggle'].includes(r.do)) {
      field('Який обʼєкт', select([['self', 'Цей самий'], ['type:door', 'Усі двері'], ...others]), 'target', true);
    }
    if (r.do === 'teleport') field('Куди', select([['', '— вибери обʼєкт —'], ...others]), 'target', true);
    if (NUMBER_LABEL[r.do]) field(NUMBER_LABEL[r.do], input('number'), 'value');
    if (['buyPower', 'buyAuto', 'build'].includes(r.do)) field('Ціна', input('number'), 'cost');
    if (r.do === 'message') field('Текст', input('text'), 'text', true);
    if (r.do === 'give' || r.do === 'take') field('Назва предмета', input('text'), 'text', true);
    const once = el('label', undefined, 'check wide'), tick = input('checkbox');
    tick.checked = !!r.once;
    tick.onchange = () => { r.once = tick.checked; changed(); };
    once.append(tick, 'Тільки один раз');
    const del = el('button', 'Прибрати правило', 'danger');
    del.type = 'button';
    del.onclick = () => { o.rules.splice(index, 1); changed(); renderRules(o, box, objects); };
    card.append(once, del);
    return card;
  }));
}

