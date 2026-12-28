"use strict";

/* ---------- Відмінити на сцені ---------- */
const History = {
  KEYS: ['objects', 'custom', 'assets', 'goal', 'lives', 'timeLimit', 'showScore', 'scoreName', 'startScore'],
  past: [], now: null, timer: 0,
  /* картинки не серіалізуємо: копіюємо лише посилання на них */
  take() {
    const data = {};
    for (const k of this.KEYS) if (k !== 'assets') data[k] = project[k];
    return { json: JSON.stringify(data), assets: { ...project.assets } };
  },
  reset() { clearTimeout(this.timer); this.past = []; this.now = this.take(); this.button(); },
  /* дрібні зміни поспіль (набір тексту, перетягування) стають одним кроком */
  touch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (Scene.drag ? this.touch() : this.commit()), 400);
    $('#undoBtn').disabled = false;
  },
  commit() {
    clearTimeout(this.timer);
    if (!project) return;
    const next = this.take();
    if (next.json !== this.now.json) {
      this.past.push(this.now);
      if (this.past.length > 50) this.past.shift();
      this.now = next;
    }
    this.button();
  },
  undo() {
    if (!project || Scene.drag) return;
    this.commit();
    const previous = this.past.pop();
    if (!previous) return;
    Object.assign(project, JSON.parse(previous.json), { assets: { ...previous.assets } });
    this.now = previous;
    if (!Scene.selected()) selectedId = null;
    if (document.activeElement) document.activeElement.blur();
    markDirty();
    clearTimeout(this.timer);
    this.button();
    syncInspector();
    Scene.draw();
  },
  button() { $('#undoBtn').disabled = !this.past.length; }
};

/* ---------- Стан і збереження ---------- */
let project = null;
let selectedId = null;
let dirty = false;
let saveTimer;
const images = new Map();

function markDirty() {
  History.touch();
  dirty = true;
  $('#saveState').textContent = 'Є незбережені зміни…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
}

async function save() {
  clearTimeout(saveTimer);
  if (!project) return true;
  project.updated = Date.now();
  const snapshot = structuredClone(project);
  dirty = false;
  try {
    await Store.put(snapshot);
    if (!dirty) $('#saveState').textContent = 'Збережено ✓';
    return true;
  } catch (err) {
    dirty = true;
    $('#saveState').textContent = 'Не збережено!';
    toast('Не вдалося зберегти. Зроби експорт, щоб не втратити роботу.');
    return false;
  }
}

function exportProject(p) {
  const blob = new Blob([JSON.stringify({ format: 'pixora', version: 1, project: p })], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  download(url, fileName(p.name) + '.pixora.json');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* Перевірка імпортованих даних: беремо лише відомі поля з правильними типами */
function parseProject(json) {
  const data = JSON.parse(json);
  const src = data && data.project;
  if (!data || !['pixora', '2d-game-studio'].includes(data.format) || data.version !== 1 || !src || !Array.isArray(src.objects)) {
    throw new Error('format');
  }
  const str = (v, d, n = 200) => typeof v === 'string' ? v.slice(0, n) : d;
  const num = (v, d) => Number.isFinite(v) ? v : d;
  const pick = (v, list) => list.includes(v) ? v : list[0];
  const png = v => typeof v === 'string' && v.startsWith('data:image/png;base64,');
  const assets = {};
  for (const [id, a] of Object.entries(src.assets || {})) {
    if (a && png(a.src)) assets[id] = { src: a.src, pixel: !!a.pixel };
  }
  const source = src.objects
    .filter(o => o && Object.hasOwn(TYPES, o.type))
    .filter(o => o.type !== 'image' || Object.hasOwn(assets, o.asset));
  const ids = new Map(source.map(o => [o.id, uid()]));
  const target = v => ids.get(v) || (v === 'self' || v === 'type:door' ? v : '');
  const NUMBERS = ['speed', 'jump', 'range', 'hp', 'interval', 'count'];
  const parseObject = o => normalize({
    id: ids.get(o.id) || uid(), type: o.type, name: str(o.name, 'Обʼєкт', 60),
    x: num(o.x, 0), y: num(o.y, 0),
    w: clamp(num(o.w, 80), 4, 10000), h: clamp(num(o.h, 80), 4, 10000),
    rotation: num(o.rotation, 0), visible: o.visible !== false,
    ...Object.fromEntries(['solid', 'shoot'].filter(k => typeof o[k] === 'boolean').map(k => [k, o[k]])),
    ...Object.fromEntries(NUMBERS.filter(k => Number.isFinite(o[k])).map(k => [k, clamp(o[k], 0, 2000)])),
    ...(['none', 'patrol', 'chase', 'down', 'path'].includes(o.move) ? { move: o.move } : {}),
    ...(Array.isArray(o.rules) ? { rules: o.rules.filter(r => r && Object.hasOwn(WHEN, r.when) && Object.hasOwn(ACTIONS, r.do)).slice(0, 20).map(r => ({
      when: r.when, do: r.do, value: num(r.value, 1), cost: num(r.cost, 10), at: num(r.at, 10),
      text: str(r.text, ''), target: target(r.target), once: r.once === true,
      cond: Object.hasOwn(CONDS, r.cond || '') ? r.cond || '' : '', condText: str(r.condText, ''), condValue: num(r.condValue, 0)
    })) } : {}),
    ...(['text', 'button', 'upgrade'].includes(o.type) ? { text: str(o.text, 'Текст') } : {}),
    ...(Object.hasOwn(assets, o.asset) ? { asset: o.asset } : {})
  });
  const objects = source.map(parseObject);
  const custom = (Array.isArray(src.custom) ? src.custom : [])
    .filter(o => o && o.type !== 'image' && Object.hasOwn(TYPES, o.type)).slice(0, 100).map(parseObject);
  const drafts = {};
  for (const key of ['pixel', 'graphic']) if (src.drafts && png(src.drafts[key])) drafts[key] = src.drafts[key];
  const world = src.world ? { world: World.clean(src.world) } : {};
  return {
    ...world, id: uid(), name: str(src.name, 'Імпортований проєкт', 60), genre: str(src.genre, 'Інше', 40),
    orientation: pick(src.orientation, ['Portrait', 'Landscape']),
    mode: pick(src.mode, ['Side View', 'Top Down', 'Isometric', 'Grid View']),
    created: num(src.created, Date.now()), updated: Date.now(), winScore: num(src.winScore, 0),
    ...(src.goal && Object.hasOwn(GOALS, src.goal.type) ? { goal: { type: src.goal.type, value: Math.max(1, num(src.goal.value, 10)) } } : {}),
    lives: clamp(num(src.lives, 1), 1, 99), timeLimit: clamp(num(src.timeLimit, 0), 0, 100000), showScore: src.showScore !== false,
    scoreName: str(src.scoreName, 'Очки', 20), startScore: clamp(num(src.startScore, 0), 0, 1000000), objects, custom, assets, drafts
  };
}

/* ---------- Головна ---------- */
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function renderHome() {
  const box = $('#projects');
  let list = [];
  try { list = await Store.all(); }
  catch (e) { showStorageWarning(); }
  box.replaceChildren();
  if (!list.length) {
    box.append(el('div', 'Поки порожньо. Створи свою першу гру 🎮', 'empty'));
    return;
  }
  list.sort((a, b) => b.updated - a.updated);
  for (const p of list) {
    const card = el('article', undefined, 'card');
    const row = el('div', undefined, 'row');
    const open = el('button', 'Відкрити', 'primary');
    const exp = el('button', 'Експорт');
    const del = el('button', 'Видалити', 'danger');
    open.onclick = () => openProject(p);
    exp.onclick = () => exportProject(p);
    del.onclick = async () => {
      if (!await ask('Видалити проєкт?', `«${p.name}» буде видалено назавжди.`, 'Видалити')) return;
      try { await Store.remove(p.id); toast('Проєкт видалено'); }
      catch (e) { toast('Не вдалося видалити проєкт'); }
      renderHome();
    };
    row.append(open, exp, del);
    card.append(
      el('h3', p.name),
      el('p', p.world ? `Світ · вигляд ${p.world.view === 'side' ? 'збоку' : 'зверху'}` : `${p.genre} · ${p.orientation} · ${p.mode}`),
      el('p', `${p.world ? '' : `Обʼєктів: ${p.objects.length} · `}змінено ${new Date(p.updated).toLocaleString('uk-UA')}`),
      row
    );
    box.append(card);
  }
}

function showStorageWarning() {
  const w = $('#storageWarn');
  w.textContent = 'Браузер не дає доступ до локального сховища (наприклад, приватний режим). Проєкти не збережуться після закриття: обовʼязково роби експорт.';
  w.hidden = false;
}

function openProject(p) {
  if (p.world) return World.open(p);
  project = p;
  normalizeProject(project);
  selectedId = null;
  dirty = false;
  images.clear();
  $('#home').hidden = true;
  $('#editor').hidden = false;
  $('#projName').textContent = p.name;
  $('#saveState').textContent = Store.db ? 'Збережено ✓' : 'Сховище недоступне';
  syncInspector();
  History.reset();
  Scene.resize();
}

async function closeProject() {
  if (dirty && !await save()) {
    if (!await ask('Вийти без збереження?', 'Останні зміни не вдалося зберегти.', 'Вийти')) return;
  }
  clearTimeout(saveTimer);
  project = null;
  dirty = false;
  $('#editor').hidden = true;
  $('#home').hidden = false;
  renderHome();
}

