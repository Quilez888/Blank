"use strict";

/* ---------- Гра одним файлом ---------- */
/* вставляє стилі та скрипти всередину сторінки; потребує відкриття через сайт */
async function inlineSource() {
  const load = async name => {
    const response = await fetch(name);
    if (!response.ok) throw new Error(name);
    return response.text();
  };
  let html = await load('index.html');
  const style = await load('style.css');
  html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${style}</style>`);
  for (const [tag, name] of [...html.matchAll(/<script src="([\w-]+\.js)"><\/script>/g)].map(m => [m[0], m[1]])) {
    const code = (await load(name)).replace(/<\/script/gi, '<\\/script');
    html = html.replace(tag, () => `<script>\n${code}<` + '/script>');
  }
  return html;
}

async function standaloneGame(p) {
  const data = { ...p, drafts: {} };
  // «<» екранується, щоб текст із проєкту не міг закрити тег script
  const json = JSON.stringify({ format: 'pixora', version: 1, project: data }).replace(/</g, '\\u003c');
  const source = await inlineSource();
  const inject = `<script>window.PIXORA_GAME = ${json};<` + '/script>\n';
  const at = source.indexOf('<script>\n"use strict"');
  const title = p.name.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  return (source.slice(0, at) + inject + source.slice(at)).replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`);
}

async function shareGame() {
  let html;
  try { html = await standaloneGame(project); }
  catch (e) { return toast('Це працює, коли Pixora відкрита з сайту (GitHub Pages), а не з файлу'); }
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  download(url, fileName(project.name) + '.html');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Файл із грою збережено. Надішли його другу');
}

/* відкриття такого файлу: лише гра, без редактора і без сховища */
function playOnly(data) {
  project = normalizeProject(parseProject(JSON.stringify(data)));
  // той самий id щоразу, щоб рекорд не губився після перезапуску
  project.id = data.project.id;
  document.body.classList.add('playonly');
  $('#home').hidden = true;
  $('#gameDialog').addEventListener('cancel', e => e.preventDefault());
  $('#gameDialog').addEventListener('close', () => Game.open());
  Game.open();
}

/* ---------- Події ---------- */
function bindTools(attr, target, after) {
  for (const button of $$(`[data-${attr}]`)) {
    button.onclick = () => {
      target.tool = button.dataset[attr];
      $$(`[data-${attr}]`).forEach(b => b.setAttribute('aria-pressed', b === button));
      if (after) after();
    };
  }
}

function bindEvents() {
  $('#newBtn').onclick = () => { $('#newForm').reset(); $('#viewField').hidden = true; $$('#newForm label').forEach(n => { if (n.id !== 'viewField') n.hidden = false; }); $$('#newForm select').forEach(n => n.disabled = false); $('#newDialog').returnValue = ''; $('#newDialog').showModal(); };
  $('#newForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target.elements;
    const name = f.name.value.trim();
    if (!name) return toast('Введи назву проєкту');
    if (f.template.value && !Monetization.isUnlocked(`template:${f.template.value}`)) return;
    const world = f.template.value === 'world' ? { world: World.create(f.view.value), genre: 'Світ' } : null;
    const p = {
      id: uid(), name, genre: f.genre.value, orientation: f.orientation.value, mode: f.mode.value,
      created: Date.now(), updated: Date.now(), objects: [], assets: {}, drafts: {},
      ...makeTemplate(f.template.value), ...world
    };
    normalizeProject(p);
    $('#newDialog').close();
    openProject(p);
    await save();
  });
  /* шаблон сам задає жанр, орієнтацію та режим */
  $('#newForm').elements.template.onchange = e => {
    const f = $('#newForm').elements, t = makeTemplate(e.target.value);
    for (const key of ['genre', 'orientation', 'mode']) {
      f[key].disabled = !!t;
      if (t) f[key].value = t[key];
    }
    const auto = [...e.target.options].map(o => o.text);
    if (!f.name.value || auto.includes(f.name.value)) f.name.value = t ? e.target.selectedOptions[0].text : '';
  };
  /* «Світ» має свої налаштування замість жанру та режиму сцени */
  $('#newForm').elements.template.addEventListener('change', e => {
    const world = e.target.value === 'world', f = $('#newForm').elements;
    $('#viewField').hidden = !world;
    for (const key of ['genre', 'orientation', 'mode']) f[key].closest('label').hidden = world;
    if (world) f.name.value = 'Мій світ';
  });
  $('#importBtn').onclick = () => $('#importFile').click();
  $('#importFile').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 20e6) return toast('Файл завеликий (понад 20 МБ)');
    let p;
    try { p = parseProject(await file.text()); }
    catch (err) { return toast('Це не файл проєкту Pixora'); }
    try { await Store.put(p); toast('Проєкт імпортовано'); renderHome(); }
    catch (err) { toast('Не вдалося зберегти імпортований проєкт'); }
  };
  $$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

  $('#backBtn').onclick = closeProject;
  $('#saveBtn').onclick = async () => { if (await save()) toast('Збережено'); };
  $('#exportBtn').onclick = () => exportProject(project);
  const pick = type => {
    const b = el('button', TYPES[type][0]);
    b.type = 'button';
    b.dataset.add = type;
    b.onclick = () => { $('#addDialog').close(); Scene.add(type); };
    return b;
  };
  /* спершу обʼєкти жанру проєкту, потім загальні, решта згорнуті */
  $('#addOpen').onclick = () => {
    const own = GENRES[project.genre] || [];
    const rest = Object.keys(TYPES).filter(t => t !== 'image' && !own.includes(t) && !COMMON.includes(t));
    const more = el('details'), grid = el('div');
    grid.append(...rest.map(pick));
    more.append(el('summary', 'З інших жанрів'), grid);
    $('#picker').replaceChildren(
      ...Custom.pickerItems(),
      ...(own.length ? [el('h3', `Для жанру «${project.genre}»`), ...own.map(pick)] : []),
      el('h3', 'Загальні'), ...COMMON.filter(t => !own.includes(t)).map(pick), more);
    $('#addDialog').showModal();
  };
  const syncGoal = () => {
    const label = GOALS[project.goal.type][1];
    $('#goalValueField').hidden = !label;
    $('#goalValueName').textContent = label || '';
    $('#goalValue').value = project.goal.value;
  };
  $('#goalType').append(...Object.entries(GOALS).map(([v, [label]]) => new Option(label, v)));
  $('#settingsOpen').onclick = () => {
    $('#goalType').value = project.goal.type;
    for (const key of ['lives', 'timeLimit', 'scoreName', 'startScore']) $('#' + key).value = project[key];
    $('#showScore').checked = project.showScore;
    syncGoal();
    $('#settingsDialog').showModal();
  };
  $('#goalType').onchange = e => { project.goal.type = e.target.value; syncGoal(); markDirty(); };
  $('#goalValue').oninput = e => { project.goal.value = Math.max(1, e.target.valueAsNumber || 1); markDirty(); };
  for (const [key, min, max] of [['lives', 1, 99], ['timeLimit', 0, 100000], ['startScore', 0, 1000000]]) {
    $('#' + key).oninput = e => { project[key] = clamp(e.target.valueAsNumber || min, min, max); markDirty(); };
  }
  $('#scoreName').oninput = e => { project.scoreName = e.target.value || 'Очки'; markDirty(); };
  $('#showScore').onchange = e => { project.showScore = e.target.checked; markDirty(); Scene.draw(); };
  $('#addRule').onclick = () => {
    const o = Scene.selected();
    if (!o) return;
    if (o.rules.length >= 20) return toast('Максимум 20 правил на обʼєкт');
    o.rules.push(rule('touch', 'score'));
    markDirty();
    renderRules(o);
  };
  $('#skin').onchange = e => {
    const o = Scene.selected();
    if (!o) return;
    if (e.target.value) o.asset = e.target.value;
    else delete o.asset;
    markDirty();
    Scene.draw();
  };
  Custom.bind();
  paintUndo(Pixel, '#pixelUndo', 'pixel');
  paintUndo(Graphic, '#graphicUndo', 'graphic');
  $('#undoBtn').onclick = () => History.undo();
  $('#playBtn').onclick = () => Game.open();
  $('#shareBtn').onclick = shareGame;
  const soundIcon = () => { $('#soundBtn').textContent = Sound.on ? '🔊' : '🔇'; $('#soundBtn').setAttribute('aria-pressed', !Sound.on); };
  soundIcon();
  $('#soundBtn').onclick = () => { Sound.on = !Sound.on; store.set('pixora-sound', Sound.on ? 'on' : 'off'); soundIcon(); };
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'click']) document.addEventListener(type, () => Sound.unlock(), true);
  $('#restartBtn').onclick = $('#againBtn').onclick = () => Game.start();
  $('#gameDialog').addEventListener('close', () => Game.stop());
  Game.canvas.addEventListener('pointerdown', e => Game.click(e));
  for (const b of $$('[data-key]')) {
    const key = b.dataset.key;
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); Game.keys.add(key); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, () => Game.keys.delete(key));
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'jump', KeyF: 'fire', KeyJ: 'fire', Enter: 'fire' };
  document.addEventListener('keydown', e => {
    if (!Game.state || !KEYMAP[e.code] || (e.code === 'Enter' && e.target.matches('button'))) return;
    e.preventDefault();
    Game.keys.add(KEYMAP[e.code]);
  });
  document.addEventListener('keyup', e => { if (KEYMAP[e.code]) Game.keys.delete(KEYMAP[e.code]); });
  window.addEventListener('blur', () => Game.keys.clear());
  $('#deleteBtn').onclick = () => Scene.remove();
  $('#deselectBtn').onclick = () => { selectedId = null; syncInspector(); Scene.draw(); };
  $('#inspector').addEventListener('input', onInspectorInput);
  $('#inspector').addEventListener('change', () => syncInspector());

  const c = Scene.canvas;
  c.addEventListener('pointerdown', e => Scene.down(e));
  c.addEventListener('pointermove', e => Scene.move(e));
  c.addEventListener('pointerup', e => Scene.up(e));
  c.addEventListener('pointercancel', e => Scene.up(e));

  $('#pixelOpen').onclick = () => Pixel.open();
  $('#pixelAdd').onclick = () => addToScene(Pixel.canvas, true);
  $('#pixelDownload').onclick = () => Pixel.download();
  $('#graphicOpen').onclick = () => Graphic.open();
  $('#graphicAdd').onclick = () => addToScene(Graphic.canvas, false);
  $('#graphicDownload').onclick = () => download(Graphic.canvas.toDataURL('image/png'), fileName(project.name) + '-art.png');
  bindTools('ptool', Pixel);
  bindTools('gtool', Graphic, () => { $('#graphicText').hidden = Graphic.tool !== 'text'; });
  for (const [button, editor, key] of [['#pixelClear', Pixel, 'pixel'], ['#graphicClear', Graphic, 'graphic']]) {
    $(button).onclick = async () => {
      if (!await ask('Очистити полотно?', 'Малюнок буде стерто.', 'Очистити')) return;
      editor.remember();
      editor.ctx.clearRect(0, 0, editor.canvas.width, editor.canvas.height);
      storeDraft(key, editor.canvas);
    };
  }

  document.addEventListener('keydown', e => {
    if (!project || document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.target.matches('input')) { e.preventDefault(); History.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); save(); return; }
    if (e.target.matches('input,select')) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); Scene.remove(); }
    if (e.key === 'Escape') { selectedId = null; syncInspector(); Scene.draw(); }
  });

  const flush = () => { if (dirty) save(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', e => { if (dirty) { flush(); e.preventDefault(); e.returnValue = ''; } });

  new ResizeObserver(() => Scene.resize()).observe($('.stage'));
  const paintObserver = new ResizeObserver(entries => entries.forEach(en => fitCanvas(en.target.querySelector('canvas'))));
  /* полотно світу саме підбирає свій розмір */
  $$('.paint-area').filter(a => !a.querySelector('#worldCanvas')).forEach(a => paintObserver.observe(a));
}

async function init() {
  Pixel.init();
  Graphic.init();
  World.bind();
  bindEvents();
  if (window.PIXORA_GAME) return playOnly(window.PIXORA_GAME);
  try {
    await Store.open();
    // просимо браузер не очищати дані самовільно (якщо підтримується)
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) {
    showStorageWarning();
  }
  renderHome();
}
init();
