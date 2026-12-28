"use strict";

/* ---------- Спільне для редакторів ресурсів ---------- */
/* Вписує полотно в доступну область зі збереженням пропорцій */
function fitCanvas(canvas) {
  const area = canvas.parentElement, pad = 12;
  const s = Math.min((area.clientWidth - pad * 2) / canvas.width, (area.clientHeight - pad * 2) / canvas.height);
  if (s <= 0) return;
  const w = canvas.width * s, h = canvas.height * s;
  Object.assign(canvas.style, {
    width: w + 'px', height: h + 'px',
    left: (area.clientWidth - w) / 2 + 'px', top: (area.clientHeight - h) / 2 + 'px'
  });
}

function canvasPoint(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height };
}

function loadDraft(canvas, src) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!src) return Promise.resolve();
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => { ctx.drawImage(img, 0, 0); resolve(); };
    img.onerror = () => resolve();
    img.src = src;
  });
}

/* Межі непрозорої частини малюнка */
function contentBounds(canvas) {
  const { width: w, height: h } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let x1 = w, y1 = h, x2 = -1, y2 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3]) {
      x1 = Math.min(x1, x); x2 = Math.max(x2, x);
      y1 = Math.min(y1, y); y2 = Math.max(y2, y);
    }
  }
  return x2 < 0 ? null : { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
}

function addToScene(canvas, pixel) {
  const b = contentBounds(canvas);
  if (!b) return toast('Полотно порожнє: спочатку щось намалюй');
  let source = canvas, size = { w: 128, h: 128 };
  if (!pixel) {
    source = document.createElement('canvas');
    source.width = b.w;
    source.height = b.h;
    source.getContext('2d').drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    const k = Math.min(1, 200 / Math.max(b.w, b.h));
    size = { w: Math.max(8, Math.round(b.w * k)), h: Math.max(8, Math.round(b.h * k)) };
  }
  const src = source.toDataURL('image/png');
  let id = Object.keys(project.assets).find(k => project.assets[k].src === src);
  if (!id) { id = uid(); project.assets[id] = { src, pixel }; }
  canvas.closest('dialog').close();
  Scene.add('image', { asset: id, ...size });
  toast('Додано на сцену');
}

/* Підключає малювання пальцем/мишкою з одним активним вказівником */
function bindPointer(canvas, handlers) {
  let active = null, last = null;
  canvas.addEventListener('pointerdown', e => {
    if (active !== null || e.button > 0) return;
    active = e.pointerId;
    last = canvasPoint(canvas, e);
    canvas.setPointerCapture(active);
    handlers.start(last);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== active) return;
    const p = canvasPoint(canvas, e);
    handlers.move(p, last);
    last = p;
  });
  const end = e => {
    if (e.pointerId !== active) return;
    active = null;
    handlers.end(e.type === 'pointerup' ? canvasPoint(canvas, e) : last);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

function storeDraft(key, canvas) {
  if (contentBounds(canvas)) project.drafts[key] = canvas.toDataURL('image/png');
  else delete project.drafts[key];
  markDirty();
}

/* ---------- Pixel Art ---------- */
const Pixel = {
  canvas: $('#pixelCanvas'),
  tool: 'draw',

  init() {
    this.canvas.width = this.canvas.height = 32;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    bindPointer(this.canvas, {
      start: p => { this.remember(); this.line(p, p); },
      move: (p, last) => this.line(last, p),
      end: () => storeDraft('pixel', this.canvas)
    });
  },

  async open() {
    this.forget();
    await loadDraft(this.canvas, project.drafts.pixel);
    $('#pixelDialog').showModal();
    fitCanvas(this.canvas);
  },

  line(a, b) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2));
    for (let i = 0; i <= steps; i++) {
      const x = Math.floor(a.x + (b.x - a.x) * i / steps), y = Math.floor(a.y + (b.y - a.y) * i / steps);
      if (this.tool === 'erase') this.ctx.clearRect(x, y, 1, 1);
      else { this.ctx.fillStyle = $('#pixelColor').value; this.ctx.fillRect(x, y, 1, 1); }
    }
  },

  /* PNG збільшений у 16 разів без розмиття */
  download() {
    const out = document.createElement('canvas');
    out.width = out.height = 512;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.canvas, 0, 0, 512, 512);
    download(out.toDataURL('image/png'), fileName(project.name) + '-sprite.png');
  }
};

/* ---------- Graphic Editor ---------- */
const Graphic = {
  canvas: $('#graphicCanvas'),
  tool: 'brush',
  base: null,
  start: null,

  init() {
    this.canvas.width = 640;
    this.canvas.height = 480;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    bindPointer(this.canvas, {
      start: p => { this.remember(); this.begin(p); },
      move: (p, last) => this.drag(p, last),
      end: p => this.finish(p)
    });
  },

  async open() {
    this.forget();
    await loadDraft(this.canvas, project.drafts.graphic);
    $('#graphicDialog').showModal();
    fitCanvas(this.canvas);
  },

  style() {
    const ctx = this.ctx;
    ctx.fillStyle = ctx.strokeStyle = $('#graphicColor').value;
    ctx.lineWidth = Number($('#graphicSize').value);
    ctx.lineCap = ctx.lineJoin = 'round';
  },

  begin(p) {
    this.start = p;
    this.style();
    if (this.tool === 'brush') this.stroke(p, p);
    else if (this.tool === 'fill') this.fill(p);
    else if (this.tool === 'text') this.text(p);
    else this.base = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
  },

  drag(p, last) {
    if (this.tool === 'brush') this.stroke(last, p);
    else if (this.base) this.shape(p);
  },

  finish(p) {
    if (this.base) { this.shape(p); this.base = null; }
    storeDraft('graphic', this.canvas);
  },

  stroke(a, b) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x + .01, b.y);
    ctx.stroke();
  },

  shape(p) {
    const ctx = this.ctx, a = this.start;
    ctx.putImageData(this.base, 0, 0);
    if (Math.hypot(p.x - a.x, p.y - a.y) < 2) return;
    ctx.beginPath();
    if (this.tool === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); }
    else if (this.tool === 'rect') ctx.rect(a.x, a.y, p.x - a.x, p.y - a.y);
    else ctx.ellipse((a.x + p.x) / 2, (a.y + p.y) / 2, Math.abs(p.x - a.x) / 2, Math.abs(p.y - a.y) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  },

  text(p) {
    const value = $('#graphicText').value.trim();
    if (!value) return toast('Спочатку введи текст у поле зверху');
    this.ctx.font = `600 ${16 + Number($('#graphicSize').value) * 2}px system-ui,sans-serif`;
    this.ctx.textBaseline = 'middle';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(value, p.x, p.y);
  },

  /* Заливка суміжної області з допуском для згладжених країв */
  fill(p) {
    const { width: w, height: h } = this.canvas;
    const x0 = Math.floor(p.x), y0 = Math.floor(p.y);
    if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return;
    const image = this.ctx.getImageData(0, 0, w, h), d = image.data;
    const hex = $('#graphicColor').value;
    const color = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).concat(255);
    const at = (y0 * w + x0) * 4;
    const target = [d[at], d[at + 1], d[at + 2], d[at + 3]];
    const same = i => target.every((v, k) => Math.abs(d[i + k] - v) <= 48);
    const seen = new Uint8Array(w * h);
    const stack = [y0 * w + x0];
    const region = [];
    seen[stack[0]] = 1;
    while (stack.length) {
      const n = stack.pop();
      region.push(n);
      const x = n % w;
      for (const m of [x > 0 ? n - 1 : -1, x < w - 1 ? n + 1 : -1, n - w, n + w]) {
        if (m >= 0 && m < w * h && !seen[m] && same(m * 4)) { seen[m] = 1; stack.push(m); }
      }
    }
    for (const n of region) d.set(color, n * 4);
    // заходимо на 1px під напівпрозорі краї лінії, щоб не лишалось світлої облямівки
    for (const n of region) {
      const x = n % w;
      for (const m of [x > 0 ? n - 1 : -1, x < w - 1 ? n + 1 : -1, n - w, n + w]) {
        if (m < 0 || m >= w * h || seen[m]) continue;
        const i = m * 4, a = d[i + 3] / 255;
        if (a >= 1) continue;
        for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * a + color[k] * (1 - a);
        d[i + 3] = 255;
        seen[m] = 1;
      }
    }
    this.ctx.putImageData(image, 0, 0);
  }
};

/* ---------- Поведінка та свої обʼєкти ---------- */
/* міняє тип обʼєкта: місце, розмір і вигляд лишаються, властивості та правила стають як у нового типу */
function changeType(o, type) {
  const keep = ['id', 'name', 'x', 'y', 'w', 'h', 'rotation', 'visible', 'asset'];
  for (const k of Object.keys(o)) if (!keep.includes(k)) delete o[k];
  // готовий спрайт уже має свою картинку, тож напис на ньому не потрібен
  const text = o.asset && type !== 'text' ? { text: '' } : {};
  normalize(Object.assign(o, { type }, ['button', 'upgrade'].includes(type) ? text : {}));
}

const behaviours = () => Object.entries(TYPES).filter(([type]) => type !== 'image').map(([type, t]) => new Option(t[0], type));

const Custom = {
  draft: null,
  editing: null,
  pixels: $('#cCanvas').getContext('2d', { willReadFrequently: true }),
  undoStack: [],
  erase: false,

  open(item) {
    this.editing = item || null;
    this.draft = item ? structuredClone(item)
      : normalize({ id: uid(), type: 'button', name: '', w: 64, h: 64, text: '' });
    const d = this.draft;
    $('#customTitle').textContent = item ? 'Змінити обʼєкт' : 'Мій обʼєкт';
    this.undoStack = [];
    this.pixels.clearRect(0, 0, 16, 16);
    $('#cLook').replaceChildren(new Option('Намалювати тут', 'draw'), new Option('Стандартний', ''),
      ...Object.keys(project.assets).map((id, i) => new Option(`Мій малюнок ${i + 1}`, id)));
    $('#cLook').value = item ? d.asset || '' : 'draw';
    this.fill();
    $('#customDialog').showModal();
    $('#customDialog').scrollTop = 0;
  },

  fill() {
    const d = this.draft;
    $('#cName').value = d.name;
    $('#cType').value = d.type;
    $('#cText').value = d.text || '';
    $('#cTextField').hidden = !['text', 'button', 'upgrade'].includes(d.type);
    $('#cW').value = d.w;
    $('#cH').value = d.h;
    $('#cSolid').checked = d.solid;
    $('#cDraw').hidden = $('#cLook').value !== 'draw';
    renderRules(d, $('#cRules'), []);
  },

  setType(type) {
    const d = this.draft, text = $('#cText').value;
    for (const k of Object.keys(d)) if (!['id', 'name', 'w', 'h', 'asset'].includes(k)) delete d[k];
    normalize(Object.assign(d, { type }, ['text', 'button', 'upgrade'].includes(type) ? { text } : {}));
    this.fill();
  },

  remember() {
    this.undoStack.push(this.pixels.getImageData(0, 0, 16, 16));
    if (this.undoStack.length > 40) this.undoStack.shift();
  },

  paint(a, b) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2));
    for (let i = 0; i <= steps; i++) {
      const x = Math.floor(a.x + (b.x - a.x) * i / steps), y = Math.floor(a.y + (b.y - a.y) * i / steps);
      if (this.erase) this.pixels.clearRect(x, y, 1, 1);
      else { this.pixels.fillStyle = $('#cColor').value; this.pixels.fillRect(x, y, 1, 1); }
    }
  },

  save() {
    if (!Monetization.isUnlocked('custom-object')) return;
    const d = this.draft, look = $('#cLook').value;
    d.name = $('#cName').value.trim();
    if (!d.name) return toast('Дай обʼєкту назву');
    if (!this.editing && project.custom.length >= 100) return toast('Максимум 100 своїх обʼєктів');
    if (look === 'draw') {
      if (!contentBounds($('#cCanvas'))) return toast('Намалюй щось або вибери інший вигляд');
      const id = uid();
      project.assets[id] = { src: $('#cCanvas').toDataURL('image/png'), pixel: true };
      d.asset = id;
    } else if (look) d.asset = look;
    else delete d.asset;
    d.w = clamp(Number($('#cW').value) || 64, 8, 640);
    d.h = clamp(Number($('#cH').value) || 64, 8, 640);
    d.solid = $('#cSolid').checked;
    if (d.text !== undefined) d.text = $('#cText').value;
    if (this.editing) project.custom[project.custom.indexOf(this.editing)] = d;
    else project.custom.push(d);
    markDirty();
    $('#customDialog').close();
    if (this.editing) toast('Збережено. Вже додані на сцену копії не змінюються');
    else this.place(d);
  },

  place(item) {
    const world = Scene.size();
    const copy = Object.assign(structuredClone(item), {
      id: uid(), x: Math.round((world.w - item.w) / 2), y: Math.round((world.h - item.h) / 2), rotation: 0, visible: true
    });
    History.commit();
    project.objects.push(copy);
    selectedId = copy.id;
    markDirty();
    History.commit();
    syncInspector();
    Scene.draw();
  },

  /* розділ «Мої обʼєкти» в меню додавання */
  pickerItems() {
    const create = el('button', '✎ Створити свій обʼєкт', 'primary wide');
    create.type = 'button';
    create.onclick = () => { $('#addDialog').close(); this.open(); };
    const rows = project.custom.map(item => {
      const row = el('div', undefined, 'mine');
      const add = el('button', item.name), edit = el('button', '✎'), del = el('button', '✕', 'danger');
      add.type = edit.type = del.type = 'button';
      edit.setAttribute('aria-label', 'Змінити');
      del.setAttribute('aria-label', 'Видалити');
      add.onclick = () => { $('#addDialog').close(); this.place(item); };
      edit.onclick = () => { $('#addDialog').close(); this.open(item); };
      del.onclick = () => {
        History.commit();
        project.custom.splice(project.custom.indexOf(item), 1);
        markDirty();
        History.commit();
        row.remove();
        toast('Прибрано. Повернути можна кнопкою «Відмінити»');
      };
      row.append(add, edit, del);
      return row;
    });
    return [create, ...(rows.length ? [el('h3', 'Мої обʼєкти'), ...rows] : [])];
  },

  bind() {
    $('#cType').append(...behaviours());
    $('#behave').append(...behaviours(), new Option('Спрайт (без логіки)', 'image'));
    $('#behave').onchange = e => {
      const o = Scene.selected();
      if (!o) return;
      if (e.target.value === 'image' && !o.asset) { e.target.value = o.type; return toast('Без картинки спрайтом не стати'); }
      History.commit();
      changeType(o, e.target.value);
      markDirty();
      History.commit();
      syncInspector();
      Scene.draw();
    };
    $('#cType').onchange = e => this.setType(e.target.value);
    $('#cName').oninput = e => { this.draft.name = e.target.value; };
    $('#cText').oninput = e => { this.draft.text = e.target.value; };
    $('#cLook').onchange = () => { $('#cDraw').hidden = $('#cLook').value !== 'draw'; };
    $('#cAddRule').onclick = () => {
      if (this.draft.rules.length >= 20) return toast('Максимум 20 правил');
      this.draft.rules.push(rule(this.draft.type === 'button' ? 'click' : 'touch', 'score'));
      renderRules(this.draft, $('#cRules'), []);
    };
    bindPointer($('#cCanvas'), {
      start: p => { this.remember(); this.paint(p, p); },
      move: (p, last) => this.paint(last, p),
      end: () => {}
    });
    $('#cErase').onclick = e => { this.erase = !this.erase; e.target.setAttribute('aria-pressed', this.erase); };
    $('#cUndo').onclick = () => {
      const previous = this.undoStack.pop();
      if (previous) this.pixels.putImageData(previous, 0, 0);
    };
    $('#cClear').onclick = () => { this.remember(); this.pixels.clearRect(0, 0, 16, 16); };
    $('#cSave').onclick = () => this.save();
    $('#customForm').addEventListener('submit', e => e.preventDefault());
  }
};

/* знімки полотна перед кожним штрихом */
function paintUndo(editor, button, key) {
  const stack = [];
  const { canvas } = editor;
  const update = () => { $(button).disabled = !stack.length; };
  editor.remember = () => {
    stack.push(editor.ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (stack.length > 25) stack.shift();
    update();
  };
  editor.forget = () => { stack.length = 0; update(); };
  $(button).onclick = () => {
    const previous = stack.pop();
    if (!previous) return;
    editor.ctx.putImageData(previous, 0, 0);
    storeDraft(key, canvas);
    update();
  };
  update();
}

