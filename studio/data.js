"use strict";

/* ---------- Типи обʼєктів і логіка ---------- */
const rule = (when, act, extra = {}) => ({ when, do: act, value: 1, cost: 10, at: 10, text: '', target: 'self', ...extra });
/* назва, ширина, висота, стандартні властивості */
const onTouch = (act, extra) => rule('touch', act, extra);
const hurt = () => onTouch('damage');
const TYPES = {
  rect: ['Стіна / блок', 80, 80], circle: ['Коло', 80, 80], platform: ['Платформа', 160, 32, { solid: true }],
  text: ['Текст', 160, 40, { text: 'Привіт!' }], image: ['Спрайт', 128, 128],
  player: ['Гравець', 32, 32, { speed: 160, jump: 520, shoot: false }],
  coin: ['Монета', 24, 24, { rules: [onTouch('score'), onTouch('remove')] }],
  enemy: ['Слизняк', 32, 32, { speed: 60, range: 80, move: 'patrol', hp: 1, rules: [onTouch('lose')] }],
  spike: ['Шипи', 40, 24, { rules: [onTouch('lose')] }],
  flag: ['Фініш', 32, 48, { rules: [onTouch('win')] }],
  spring: ['Трамплін', 40, 20, { rules: [onTouch('bounce', { value: 750 })] }],
  key: ['Ключ', 32, 20, { rules: [onTouch('remove', { target: 'type:door' }), onTouch('remove')] }],
  door: ['Двері', 32, 80, { solid: true }],
  button: ['Кнопка', 120, 120, { text: 'ТИСНИ', rules: [rule('click', 'score')] }],
  upgrade: ['Покращення', 220, 48, { text: 'Сила +1', rules: [rule('click', 'buyPower')] }],

  movplat: ['Рухома платформа', 96, 24, { solid: true, speed: 50, range: 70 }],
  checkpoint: ['Чекпоінт', 32, 40, { rules: [onTouch('checkpoint', { once: true })] }],

  ship: ['Корабель', 36, 36, { speed: 190, shoot: true }],
  alien: ['Прибулець', 32, 32, { speed: 40, range: 40, move: 'patrol', hp: 1, rules: [hurt(), rule('destroyed', 'score', { value: 10 })] }],
  meteor: ['Метеорит', 32, 32, { speed: 130, move: 'down', hp: 2, rules: [hurt()] }],

  npc: ['Житель', 32, 32, { solid: true, rules: [onTouch('message', { text: 'Привіт, мандрівнику!' })] }],
  chest: ['Скриня', 36, 32, { rules: [onTouch('score', { value: 25 }), onTouch('remove')] }],
  monster: ['Монстр', 36, 36, { speed: 45, range: 130, move: 'chase', hp: 3, rules: [hurt(), rule('destroyed', 'score', { value: 20 })] }],
  sword: ['Меч', 28, 28, { rules: [onTouch('give', { text: 'Меч' }), onTouch('remove')] }],
  potion: ['Зілля', 24, 28, { rules: [onTouch('heal'), onTouch('remove')] }],

  box: ['Ящик', 32, 32, { solid: true }],
  plate: ['Натискна плита', 36, 36],
  lever: ['Важіль', 32, 32, { rules: [onTouch('toggle', { target: 'type:door' })] }],
  portal: ['Портал', 36, 40, { rules: [onTouch('teleport', { target: '' })] }],

  car: ['Машина', 28, 28, { speed: 170 }],
  rival: ['Суперник', 28, 28, { speed: 105 }],
  road: ['Траса', 80, 160],
  finishline: ['Фінішна лінія', 80, 24, { rules: [onTouch('lap')] }],
  oil: ['Масляна пляма', 36, 36, { rules: [onTouch('slip')] }],
  boost: ['Прискорення', 32, 40, { rules: [onTouch('boost', { value: 2 })] }],
  cone: ['Конус', 24, 24, { solid: true }],
  waypoint: ['Точка маршруту', 24, 24],

  base: ['База', 64, 64],
  mine: ['Шахта', 48, 48, { rules: [rule('timer', 'score', { value: 5, at: 3 })] }],
  slot: ['Місце для вежі', 40, 40, { rules: [rule('click', 'build', { cost: 30 })] }],
  tower: ['Вежа', 40, 40, { range: 110, interval: .6 }],
  spawner: ['Ворота ворогів', 40, 40, { interval: 3, count: 8, hp: 3, speed: 40 }],
  invader: ['Загарбник', 28, 28, { speed: 40, move: 'path', hp: 3, rules: [rule('destroyed', 'score', { value: 10 })] }],

  rock: ['Жила руди', 96, 96, { rules: [rule('click', 'score', { value: 1 })] }]
};
/* які обʼєкти пропонувати кожному жанру насамперед */
const COMMON = ['rect', 'platform', 'circle', 'text', 'player', 'coin', 'flag'];
const GENRES = {
  'Платформер': ['movplat', 'spring', 'spike', 'enemy', 'checkpoint', 'key', 'door'],
  'Аркада': ['ship', 'alien', 'meteor', 'enemy', 'potion'],
  'Пригоди': ['npc', 'chest', 'key', 'door', 'portal', 'enemy'],
  'RPG': ['monster', 'sword', 'potion', 'npc', 'chest', 'key', 'door'],
  'Головоломка': ['box', 'plate', 'lever', 'portal', 'key', 'door', 'spike'],
  'Гонки': ['car', 'rival', 'road', 'finishline', 'waypoint', 'oil', 'boost', 'cone'],
  'Стратегія': ['base', 'spawner', 'invader', 'waypoint', 'slot', 'tower', 'mine'],
  'Клікер': ['button', 'upgrade', 'rock', 'mine'],
  'Інше': []
};
const FLOOR = ['road', 'finishline', 'plate', 'boost', 'oil', 'slot', 'waypoint'];
const layered = objects => [...objects].sort((a, b) => FLOOR.includes(b.type) - FLOOR.includes(a.type) || (a.type === 'road' ? -1 : b.type === 'road' ? 1 : 0));
const WHEN = {
  touch: 'Гравець торкнувся', leave: 'Гравець відійшов', click: 'Натиснули на обʼєкт', score: 'Лічильник досяг',
  start: 'На старті гри', timer: 'Кожні N секунд', after: 'Через N секунд', destroyed: 'Обʼєкт знищено'
};
const ACTIONS = {
  score: 'Додати до лічильника', remove: 'Прибрати обʼєкт', show: 'Показати обʼєкт', hide: 'Сховати обʼєкт', toggle: 'Показати / сховати',
  message: 'Показати повідомлення', give: 'Дати предмет', take: 'Забрати предмет', damage: 'Забрати життя', heal: 'Додати життя',
  respawn: 'Повернути на старт', checkpoint: 'Запамʼятати місце', teleport: 'Перенести гравця', bounce: 'Підкинути гравця',
  boost: 'Прискорити', slip: 'Закрутити (масло)', lap: 'Зарахувати коло', addTime: 'Додати часу', build: 'Збудувати вежу',
  buyPower: 'Купити силу кліку', buyAuto: 'Купити авто-дохід', win: 'Перемога', lose: 'Поразка'
};
const CONDS = { '': 'Завжди', item: 'Є предмет', noitem: 'Немає предмета', score: 'Лічильник не менше' };
const GOALS = {
  finish: ['За правилами (фініш тощо)'], score: ['Набрати в лічильнику', 'Скільки набрати'], collect: ['Зібрати всі монети'],
  enemies: ['Перемогти всіх ворогів'], survive: ['Протриматися час', 'Скільки секунд'], laps: ['Проїхати кола', 'Скільки кіл'],
  plates: ['Накрити всі плити ящиками']
};
const FOES = ['enemy', 'alien', 'meteor', 'monster', 'invader'];

/* доповнює обʼєкт (зокрема зі старих проєктів) відсутніми властивостями */
function normalize(o) {
  const defaults = structuredClone(TYPES[o.type][3] || {});
  for (const [k, v] of Object.entries({ solid: false, rules: [], ...defaults })) if (o[k] === undefined) o[k] = v;
  return o;
}
function normalizeProject(p) {
  p.objects.forEach(normalize);
  if (!p.goal) p.goal = p.winScore > 0 ? { type: 'score', value: p.winScore } : { type: 'finish', value: 10 };
  delete p.winScore;
  p.custom = p.custom || [];
  for (const [k, v] of Object.entries({ lives: 1, timeLimit: 0, showScore: true, scoreName: 'Очки', startScore: 0 })) if (p[k] === undefined) p[k] = v;
  return p;
}

/* ---------- Піксельна графіка ---------- */
const PALETTE = {
  k: '#3b2230', w: '#fff6dd', y: '#ffd34e', o: '#e2872b', d: '#a9561f', r: '#d4493f', R: '#8f2a33',
  g: '#6fbf4a', G: '#3d8a3a', L: '#b5e36b', b: '#4a86c8', B: '#2f5590', s: '#f4bd8a', S: '#d28a62',
  n: '#b3743c', N: '#7c4a2a', t: '#d9a05b', h: '#f0cf6a', l: '#c3c2cf', m: '#85849c'
};
const ART = {
  player: [
    '......kkkk......', '....kkhhhhkk....', '...khhhhhhhhk...', '...krrrrrrrrk...', '.kkhhhhhhhhhhkk.', '..kNssssssssNk..',
    '..kNskssssksNk..', '..kksSssssSskk..', '....kssssssk....', '...krbrrrrbrk...', '..kSrbbbbbbrSk..', '..kskbbbbbbksk..',
    '...kkbbkkbbkk...', '....kBBkkBBk....', '...kNNNkkNNNk...', '...kkkk..kkkk...'],
  coin: [
    '................', '.....kkkkkk.....', '...kkyyyyyykk...', '..kyywwyyyyyok..', '..kywyyyyyyyok..', '.kyywyyooyyyyok.',
    '.kyyyyoyyoyyyok.', '.kyyyyoyyoyyyok.', '.kyyyyoyyoyyyok.', '.kyyyyoyyoyyyok.', '.kyyyyyooyyyook.', '..kyyyyyyyyyok..',
    '..kooyyyyyoodk..', '...kkooooookk...', '.....kkkkkk.....', '................'],
  enemy: [
    '................', '................', '......kkkk......', '....kkLLggkk....', '...kLLgggggGk...', '..kLwgggggggGk..',
    '..kLgggggggggk..', '.kggwkgggwkgGGk.', '.kggkkgggkkggGk.', '.kgggggggggggGk.', 'kggggGkkkGgggGGk', 'kgggggGGGggggGGk',
    'kGggggggggggGGGk', 'kGGGggggggGGGGGk', '.kkGGGGGGGGGGkk.', '...kkkkkkkkkk...'],
  spike: [
    '................', '................', '................', '................', '...k.......k....', '..kwk.....kwk...',
    '..klk..k..klk...', '.kwlmk.k.kwlmk..', '.kwlmkkwkkwlmk..', 'kwllmmklkwllmmk.', 'kwllmmwlmwllmmk.', 'kwllmwllmmllmmk.',
    'kwllmwllmmllmmk.', 'kkkkkkkkkkkkkkkk', 'kNnnnnNnnnnNnnnk', 'kkkkkkkkkkkkkkkk'],
  flag: [
    '..kk............', '.kyyk...........', '.kyykkkkkk......', '..kkrrrrrrkkk...', '..Nkrrwrrrrrrkk.', '..Nkrwwwrrrrrrrk',
    '..Nkrrwrrrrrrkk.', '..NkRRRRRRRkk...', '..Nkkkkkkkk.....', '..Nk............', '..Nk............', '..Nk............',
    '..Nk............', '..Nk..G.........', '.GNkGGLG........', 'GGGGGGGGG.......'],
  spring: [
    '................', '................', '................', '.kkkkkkkkkkkkkk.', 'krrwrrrrrrrrrrrk', 'krrrrrrrrrrrrRRk',
    '.kkkkkkkkkkkkkk.', '...kllllllllk...', '....kkkkmmkk....', '...kkmmkkkk.....', '...kllllllllk...', '....kkkkmmkk....',
    '...kkmmkkkk.....', '.kkkkkkkkkkkkkk.', 'kttnnnnnnnnnnNNk', '.kkkkkkkkkkkkkk.'],
  key: [
    '................', '................', '................', '..kkkk..........', '.kyyyyk.........', 'kyykkyyk........',
    'kyk..kyykkkkkkk.', 'kyk..kyyyyyyyyok', 'kyykkyyokkokkook', '.kyyyok..kyk.kok', '..kkkk...kkk..k.', '................',
    '................', '................', '................', '................'],
  door: [
    '....kkkkkkkk....', '..kkNNNNNNNNkk..', '.kNNttnttnttNNk.', '.kNtnnNnnNnnNNk.', 'kNtnnnNnnNnnnNNk', 'kNtnnnNnnNnnnNNk',
    'kNmmmmmmmmmmmmNk', 'kNtnnnNnnNnnnNNk', 'kNtnnnNnnNnnnNNk', 'kNtnnnNnnNnykNNk', 'kNtnnnNnnNnkkNNk', 'kNtnnnNnnNnnnNNk',
    'kNmmmmmmmmmmmmNk', 'kNtnnnNnnNnnnNNk', 'kNtnnnNnnNnnnNNk', 'kkkkkkkkkkkkkkkk'],
  circle: [
    '.....kkkkkk.....', '...kkyyyyookk...', '..kyywwooooook..', '.kyywooooooooodk', '.kywoooooooooodk', 'kyyooooooooooodk',
    'kyoooooooooooodk', 'kooooooooooooodk', 'kooooooooooooddk', 'kooooooooooooddk', 'kooooooooooodddk', '.koooooooooodddk',
    '.kdooooooooddddk', '..kddooooddddk..', '...kkddddddkk...', '.....kkkkkk.....'],
  platform: [
    'LgLLgLgLLLgLgLLg', 'gggggLggggggLggg', 'ggGggggggGgggggG', 'GGGgGGGGGGGgGGGG', 'kGkkGGkkGkkkGkGk', 'nnnknnnnnknnnnnn',
    'ntnnnnnnnnnnNnnn', 'nnnnnnNnnnnnnnnn', 'nnnnnnnnnnntnnnn', 'nnNnnnnnnnnnnnnn', 'nnnnnnntnnnnnnNn', 'nnnnnnnnnnnnnnnn',
    'tnnnnnnnnNnnnnnn', 'nnnnNnnnnnnnnnnn', 'nnnnnnnnnnnnntnn', 'NNNNNNNNNNNNNNNN'],
  rect: [
    'kkkkkkkkkkkkkkkk', 'kllllllmklllllmk', 'klllllmmkllllmmk', 'klllllmmkllllmmk', 'kmmmmmmmkmmmmmmk', 'kkkkkkkkkkkkkkkk',
    'kllmklllllllklll', 'klmmkllllllmklll', 'klmmkllllllmklll', 'kmmmkmmmmmmmkmmm', 'kkkkkkkkkkkkkkkk', 'klllllllmkllllmk',
    'kllllllmmklllmmk', 'kllllllmmklllmmk', 'kmmmmmmmmkmmmmmk', 'kkkkkkkkkkkkkkkk']
};
const SHAPES = {
  movplat: 'k0,0,16,16 n1,1,14,14 t1,1,14,3 N1,11,14,4 m2,6,3,3 m11,6,3,3',
  checkpoint: 'k3,1,3,15 n4,2,1,14 k6,1,9,8 b7,2,7,6 w9,4,3,2 G1,14,7,2',
  ship: 'k7,0,2,3 k6,2,4,4 l7,2,2,4 k4,6,8,8 l5,6,6,7 b6,7,4,3 w6,7,2,1 k1,10,3,5 r2,11,2,3 k12,10,3,5 r12,11,2,3 y5,14,2,2 y9,14,2,2',
  alien: 'k4,2,8,1 k3,3,10,7 g4,3,8,6 L5,3,4,1 w4,5,3,3 w9,5,3,3 k5,6,2,2 k9,6,2,2 G4,10,8,2 k2,10,2,4 k12,10,2,4 k6,12,1,3 k9,12,1,3 k3,1,1,2 k12,1,1,2',
  meteor: 'k5,1,7,1 k3,2,11,11 k2,4,13,7 k5,13,7,1 N4,3,9,9 N3,5,11,5 n4,4,6,4 t5,4,3,2 k9,8,3,3 m10,9,2,2 k5,9,2,2 o1,1,2,2 y2,2,2,2',
  npc: 'k4,1,8,8 s5,4,6,5 N4,1,8,4 k6,5,1,2 k9,5,1,2 k3,9,10,6 g4,9,8,5 L7,9,2,5 s2,10,2,3 s12,10,2,3 N5,15,2,1 N9,15,2,1',
  chest: 'k1,3,14,12 n2,4,12,10 t2,4,12,2 N2,8,12,1 y2,7,12,2 k6,6,4,5 y7,7,2,3 k7,8,2,1',
  monster: 'k2,0,2,4 k12,0,2,4 w3,1,1,2 w12,1,1,2 k3,3,10,11 R4,4,8,9 r4,4,7,5 y5,6,2,2 y9,6,2,2 k5,10,6,2 w6,10,1,1 w9,10,1,1 k1,8,2,5 k13,8,2,5 k4,14,3,2 k9,14,3,2',
  sword: 'k11,0,4,4 k9,2,4,4 k7,4,4,4 k5,6,4,4 w12,1,2,2 l10,3,2,2 l8,5,2,2 l6,7,2,2 k2,7,2,3 k4,9,2,2 y3,8,2,2 y5,10,2,2 y7,12,2,2 N2,12,3,2 k0,13,3,3 n1,13,2,2',
  potion: 'k6,0,4,3 n7,1,2,2 k5,3,6,3 w6,3,4,3 k3,6,10,10 w4,7,8,8 r4,9,8,6 R4,13,8,2 w5,8,2,3',
  box: 'k0,0,16,16 n1,1,14,14 t3,3,10,10 N1,1,2,14 N13,1,2,14 n3,3,2,2 n5,5,2,2 n7,7,2,2 n9,9,2,2 n11,11,2,2 k3,3,10,1 k3,12,10,1',
  plate: 'k1,1,14,14 m2,2,12,12 l3,3,10,10 m5,5,6,6 y7,7,2,2',
  lever: 'k2,10,12,5 m3,11,10,3 l3,11,10,1 k8,7,3,4 k10,5,3,3 k11,1,4,5 r12,2,2,3',
  portal: 'k4,0,8,1 k2,1,12,14 k4,15,8,1 b3,2,10,12 B4,3,8,10 b6,4,4,8 w7,6,2,4 w5,3,1,1 w10,12,1,1 w11,5,1,1',
  car: 'k3,1,10,14 r4,2,8,12 w5,2,2,1 w9,2,2,1 b5,5,6,3 w5,5,2,1 B5,11,6,2 R4,8,8,2 k1,3,2,4 k13,3,2,4 k1,10,2,4 k13,10,2,4',
  rival: 'k3,1,10,14 b4,2,8,12 w5,2,2,1 w9,2,2,1 y5,5,6,3 w5,5,2,1 B5,11,6,2 B4,8,8,2 k1,3,2,4 k13,3,2,4 k1,10,2,4 k13,10,2,4',
  road: 'm0,0,16,16 l7,1,2,6 k3,11,1,1 k12,4,1,1 k13,13,1,1',
  finishline: 'w0,0,16,16 k0,0,4,4 k8,0,4,4 k4,4,4,4 k12,4,4,4 k0,8,4,4 k8,8,4,4 k4,12,4,4 k12,12,4,4',
  oil: 'k4,3,8,1 k2,4,12,9 k1,6,14,5 k4,13,9,1 B5,6,5,3 b6,6,2,1 m10,10,2,1',
  boost: 'k1,0,14,16 o2,1,12,14 y7,2,2,2 y5,4,6,2 y3,6,4,2 y9,6,4,2 y7,8,2,2 y5,10,6,2 y3,12,4,2 y9,12,4,2',
  cone: 'k7,1,2,2 k6,3,4,4 k5,7,6,5 o7,2,2,4 w6,6,4,2 o6,8,4,4 k2,12,12,4 o3,13,10,2',
  waypoint: 'k6,6,4,4 y7,7,2,2 w7,1,2,3 w7,12,2,3 w1,7,3,2 w12,7,3,2',
  base: 'k1,5,14,11 t2,6,12,9 k0,4,16,3 r1,4,14,2 k3,0,4,5 n4,1,2,4 k9,0,4,5 n10,1,2,4 k6,9,4,7 N7,10,2,6 b3,8,2,3 b11,8,2,3',
  mine: 'k1,4,14,12 m2,5,12,11 l3,5,7,3 k4,8,8,8 N5,9,6,7 n4,8,8,2 y2,12,2,2 y12,6,2,2 y11,13,3,2',
  slot: 'w1,1,4,1 w1,1,1,4 w11,1,4,1 w14,1,1,4 w1,14,4,1 w1,11,1,4 w11,14,4,1 w14,11,1,4 t6,7,4,2 t7,6,2,4',
  tower: 'k3,6,10,10 l4,7,8,8 m4,11,8,4 k2,1,3,6 k7,1,2,6 k11,1,3,6 k3,4,10,4 l3,2,1,4 l12,2,1,4 l4,5,8,2 k6,11,4,5 N7,12,2,4',
  spawner: 'k1,1,14,15 m2,2,12,14 l3,2,10,2 k4,5,8,11 R5,6,6,10 r6,8,4,6 y6,9,1,1 y9,9,1,1',
  invader: 'k4,1,8,7 m5,2,6,3 s5,5,6,3 k6,6,1,1 k9,6,1,1 k3,8,10,6 r4,9,8,4 N4,11,8,1 k4,14,3,2 k9,14,3,2 l13,3,1,9 k12,9,3,1',
  rock: 'k4,2,8,1 k2,3,12,3 k1,6,14,9 k2,15,12,1 m3,4,10,3 m2,7,12,8 l4,4,5,3 l3,7,3,3 y9,6,3,3 w9,6,1,1 y4,11,2,2 y11,11,2,2'
};
const sprites = {};
function sprite(type) {
  if (!sprites[type] && SHAPES[type]) {
    const c = sprites[type] = document.createElement('canvas');
    c.width = c.height = 16;
    const ctx = c.getContext('2d');
    for (const part of SHAPES[type].split(' ')) {
      ctx.fillStyle = PALETTE[part[0]];
      ctx.fillRect(...part.slice(1).split(',').map(Number));
    }
  }
  if (!sprites[type]) {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const ctx = c.getContext('2d');
    ART[type].forEach((row, y) => [...row.slice(0, 16)].forEach((ch, x) => {
      if (ch !== '.') { ctx.fillStyle = PALETTE[ch]; ctx.fillRect(x, y, 1, 1); }
    }));
    sprites[type] = c;
  }
  return sprites[type];
}

/* заповнює область плитками 32×32 (16×16 пікселів гри) */
function tiles(ctx, type, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < w; i += 32) for (let j = 0; j < h; j += 32) ctx.drawImage(sprite(type), x + i, y + j, 32, 32);
  ctx.restore();
}

/* деревʼяна табличка: темна обвідка, світла дошка, тінь знизу */
function woodPanel(ctx, x, y, w, h, fill = '#e8b36a', light = '#ffd89a', shade = '#b9773d', px = 2) {
  const box = (color, bx, by, bw, bh) => { ctx.fillStyle = color; ctx.fillRect(bx, by, bw, bh); };
  box('#3b2230', x + px, y, w - px * 2, h);
  box('#3b2230', x, y + px, w, h - px * 2);
  box('#7c4a2a', x + px, y + px, w - px * 2, h - px * 2);
  box(fill, x + px * 3, y + px * 3, w - px * 6, h - px * 6);
  box(light, x + px * 3, y + px * 3, w - px * 6, px);
  box(shade, x + px * 3, y + h - px * 4, w - px * 6, px);
}

/* фон малюється один раз для кожного режиму та орієнтації */
const backgrounds = {};
function background(mode, w, h, space) {
  const key = `${mode}|${w}|${space}`;
  if (backgrounds[key]) return backgrounds[key];
  const c = document.createElement('canvas');
  c.width = w / 2;
  c.height = h / 2;
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  const box = (color, x, y, bw = 1, bh = 1) => { ctx.fillStyle = color; ctx.fillRect(x, y, bw, bh); };
  let seed = 7;
  const random = n => (seed = (seed * 16807) % 2147483647) % n;
  if (space) {
    box('#1b1833', 0, 0, W, H);
    for (let i = 0; i < 90; i++) box(['#fff6dd', '#85849c', '#ffd34e'][random(3)], random(W), random(H), 1 + (i % 11 === 0), 1 + (i % 11 === 0));
  } else if (mode === 'Side View') {
    ['#7ec4e8', '#93d0ea', '#aadced', '#c4e8ee', '#dff2e8'].forEach((color, i) => box(color, 0, i * H / 5, W, H / 5 + 1));
    for (let i = 0; i < 4; i++) {
      const x = random(W), y = 60 + random(H / 4);
      box('#fff6dd', x, y, 24, 6); box('#fff6dd', x + 5, y - 4, 12, 4); box('#d9eef0', x, y + 6, 24, 2);
    }
    for (const [color, base, height] of [['#8cc9a0', H - 44, 16], ['#63ad6c', H - 30, 12]]) {
      for (let x = 0; x < W; x += 2) {
        const y = base - Math.round(Math.sin(x / 29 + height) * height / 2) * 2;
        box(color, x, y, 2, H - y);
      }
    }
    tiles(ctx, 'platform', 0, H - 20, W, 20);
  } else {
    const soil = mode === 'Grid View';
    box(soil ? '#c99663' : '#7fbb55', 0, 0, W, H);
    if (soil) {
      for (let x = 0; x < W; x += 20) for (let y = 0; y < H; y += 20) if ((x + y) / 20 % 2) box('#bd8a58', x, y, 20, 20);
    }
    for (let i = 0; i < W * H / 130; i++) {
      const x = random(W), y = random(H);
      if (soil) box(random(2) ? '#a9764a' : '#dcae78', x, y, 2, 1);
      else { box('#5f9e43', x, y, 1, 2); box('#5f9e43', x + 2, y + 1, 1, 1); box('#9ed066', x + 1, y - 1, 1, 2); }
    }
    if (!soil) {
      for (let i = 0; i < W * H / 1800; i++) {
        const x = random(W), y = random(H), petal = ['#fff6dd', '#ffd34e', '#ef8fa8'][random(3)];
        box(petal, x - 1, y); box(petal, x + 1, y); box(petal, x, y - 1); box(petal, x, y + 1); box('#e2872b', x, y);
      }
    }
  }
  return backgrounds[key] = c;
}

/* ---------- Шаблони ---------- */
function makeTemplate(key) {
  const count = {};
  const add = (type, x, y, extra = {}) => {
    const [label, w, h] = TYPES[type];
    count[type] = (count[type] || 0) + 1;
    return normalize({ id: uid(), type, name: `${label} ${count[type]}`, x, y, w, h, rotation: 0, visible: true, ...extra });
  };
  const wall = (x, y, w, h = 40) => add('rect', x, y, { w, h, solid: true });
  const title = (value, y = 60) => add('text', 40, y, { w: 280, h: 36, text: value });
  const road = (x, y, w, h) => add('road', x, y, { w, h });
  const point = (x, y) => add('waypoint', x, y);
  const templates = {
    platformer: () => ({
      genre: 'Платформер', mode: 'Side View',
      objects: [
        title('Дійди до прапора!'),
        add('platform', 110, 530, { w: 96 }), add('platform', 230, 460, { w: 96 }),
        add('platform', 100, 390, { w: 96 }), add('platform', 220, 320, { w: 128 }),
        add('coin', 146, 500), add('coin', 266, 430), add('coin', 136, 360),
        add('enemy', 270, 568, { range: 50, speed: 50 }),
        add('flag', 300, 272), add('player', 20, 568)
      ]
    }),
    clicker: () => ({
      genre: 'Клікер', mode: 'Top Down', goal: { type: 'score', value: 500 }, scoreName: 'Монети',
      objects: [
        title('Збери 500 монет!'),
        add('coin', 148, 130, { w: 64, h: 64, rules: [] }),
        add('button', 100, 230, { w: 160, h: 140, text: 'КОПАТИ' }),
        add('upgrade', 70, 420, { text: 'Сила +1' }),
        add('upgrade', 70, 484, { text: 'Авто +1', rules: [rule('click', 'buyAuto', { cost: 25 })] })
      ]
    }),
    adventure: () => ({
      genre: 'Пригоди', mode: 'Top Down',
      objects: [
        title('Знайди ключ'),
        wall(0, 300, 148, 48), wall(212, 300, 148, 48),
        add('door', 148, 300, { w: 64, h: 48 }), add('key', 300, 530),
        add('coin', 60, 440), add('coin', 180, 440), add('coin', 60, 200),
        add('enemy', 160, 500, { range: 90 }), add('enemy', 180, 180, { range: 110, speed: 80 }),
        add('flag', 164, 110), add('player', 30, 570)
      ]
    }),
    maze: () => ({
      genre: 'Головоломка', mode: 'Grid View',
      objects: [
        wall(0, 480, 280), wall(80, 360, 280), wall(0, 240, 280), wall(80, 120, 280),
        add('coin', 328, 528), add('coin', 8, 408), add('coin', 328, 288),
        add('spike', 160, 564), add('spike', 160, 404), add('spike', 200, 324), add('spike', 120, 164),
        add('flag', 4, 16, { h: 32 }), add('player', 4, 604)
      ]
    }),
    racing: () => ({
      genre: 'Гонки', mode: 'Top Down', goal: { type: 'laps', value: 3 }, showScore: false,
      objects: [
        road(20, 100, 320, 90), road(20, 500, 320, 90), road(20, 190, 90, 310), road(250, 190, 90, 310),
        add('finishline', 250, 330, { w: 90 }), add('boost', 49, 300), add('oil', 162, 105), add('cone', 120, 340), add('cone', 216, 340),
        point(283, 133), point(53, 133), point(53, 533), point(283, 533),
        add('rival', 304, 372), add('car', 262, 372), title('3 кола!', 300)
      ]
    }),
    shooter: () => ({
      genre: 'Аркада', mode: 'Top Down', goal: { type: 'enemies', value: 1 }, lives: 3,
      objects: [
        ...[0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(i => add('alien', 44 + i * 60, 90 + row * 52))),
        add('ship', 162, 570)
      ]
    }),
    survival: () => ({
      genre: 'Аркада', mode: 'Top Down', goal: { type: 'survive', value: 30 }, lives: 3, showScore: false,
      objects: [
        ...[[30, 0, 120], [190, 40, 150], [300, 170, 130], [100, 250, 170], [240, 330, 110]].map(([x, y, speed]) => add('meteor', x, y, { speed, hp: 99 })),
        add('ship', 162, 570, { shoot: false })
      ]
    }),
    rpg: () => ({
      genre: 'RPG', mode: 'Top Down', goal: { type: 'enemies', value: 1 }, lives: 5,
      objects: [
        title('Візьми меч!', 90),
        add('npc', 80, 520, { rules: [rule('touch', 'message', { text: 'Меч праворуч. F — удар' })] }),
        add('sword', 260, 540), add('potion', 40, 300), add('chest', 290, 120),
        wall(0, 390, 120, 40), wall(240, 390, 120, 40),
        add('monster', 60, 180), add('monster', 260, 240), add('monster', 160, 140),
        add('player', 164, 580)
      ]
    }),
    boxes: () => ({
      genre: 'Головоломка', mode: 'Grid View', goal: { type: 'plates', value: 1 }, showScore: false,
      objects: [
        title('Ящики на плити', 40),
        add('plate', 82, 162), add('plate', 242, 162),
        add('box', 84, 324), add('box', 244, 324),
        wall(0, 240, 40), wall(160, 240, 40, 80), wall(320, 240, 40),
        add('player', 164, 484)
      ]
    }),
    defense: () => ({
      genre: 'Стратегія', mode: 'Top Down', goal: { type: 'enemies', value: 1 }, lives: 3, scoreName: 'Золото', startScore: 60,
      objects: [
        road(0, 150, 320, 40), road(280, 190, 40, 170), road(40, 320, 240, 40), road(40, 360, 40, 180),
        add('spawner', 0, 150), point(288, 158), point(288, 328), point(48, 328),
        add('base', 28, 530), add('slot', 130, 220), add('slot', 230, 260), add('slot', 110, 390), add('slot', 200, 100),
        add('mine', 270, 540), title('Тисни + (30 золота)', 600)
      ]
    })
  };
  return templates[key] ? { orientation: 'Portrait', ...templates[key]() } : null;
}

