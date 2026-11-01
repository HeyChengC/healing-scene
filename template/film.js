// 模板：一场的例子（《风过四季》第 3 场）。复制后换成自己的 worlds 和 scenes；timeline.json 的 duration = 各场 dur 之和。
import { createFilm } from './engine/film.js';
import { autumn } from './worlds/autumn.js';

createFilm({
  tabs: ['秋林湖畔'],
  worlds: { autumn },
  scenes: [
    { world: 'autumn', tab: 0, dur: 7.8, speed: 3.8, sun: [-0.62, 1.0, -0.6], ph: 0.5, salt: 90, z0: 0,
      big: { x: -0.2, r: 6.0, at: 2.9, seed: 37 },
      title: '风过秋林', poem: ['红黄相间，湖水深蓝。', '掠过树梢，也掠过一只小船。'], cap: '秋林湖畔 · 低空漫游' },
  ],
});
