"use strict";

/* ---------- Утиліти ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = v => Math.round(v * 100) / 100;

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  // popover піднімає повідомлення над відкритими діалогами
  if (el.showPopover) { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (el.hidePopover && el.matches(':popover-open')) el.hidePopover();
    el.hidden = true;
  }, 2800);
}

function ask(title, text, yesLabel) {
  const d = $('#confirmDialog');
  $('#confirmTitle').textContent = title;
  $('#confirmText').textContent = text;
  $('#confirmYes').textContent = yesLabel;
  d.returnValue = '';
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true }));
}

function download(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
}
const fileName = s => (s.replace(/[\\/:*?"<>|]+/g, '').trim() || 'project').slice(0, 50);

/* ---------- Місця під монетизацію (вимкнена) ----------
   isUnlocked — єдина перевірка доступу: template:<ключ>, custom-object.
   Слоти на сторінці: [data-slot="home-banner"], [data-slot="game-over"].
   Власні проєкти користувача, їх збереження та експорт перевіркою не закриваються. */
const Monetization = Object.freeze({
  enabled: false,
  isUnlocked(feature) { return !this.enabled; }
});

/* ---------- Сховище (IndexedDB) ---------- */
const Store = {
  db: null,
  open() {
    return new Promise((resolve, reject) => {
      // стара назва бази навмисно: інакше збережені проєкти зникнуть після перейменування
      const req = indexedDB.open('2d-game-studio', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' });
      req.onsuccess = () => { this.db = req.result; resolve(); };
      req.onerror = () => reject(req.error);
    });
  },
  run(mode, action) {
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Сховище недоступне'));
      const tx = this.db.transaction('projects', mode);
      const req = action(tx.objectStore('projects'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  },
  all() { return this.run('readonly', s => s.getAll()); },
  put(p) { return this.run('readwrite', s => s.put(p)); },
  remove(id) { return this.run('readwrite', s => s.delete(id)); }
};

