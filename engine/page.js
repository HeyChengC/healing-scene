// 白纸网页：标签、方窗、标题、两行小诗、题注。全是灰字，没有颜色字，字不进窗。
// 两种排版：横屏按 1440×1080 设计稿整体缩放（录屏就是这个）；竖屏（手机）窗占宽 90%，标签在上、字在下。
const CSS = `
html, body { margin: 0; height: 100%; background: #fff; overflow: hidden; -webkit-tap-highlight-color: transparent; }
body { font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Hiragino Sans GB", sans-serif; }
#stage { position: absolute; left: 50%; top: 50%; width: 1440px; height: 1080px; transform-origin: 50% 50%; }
#stage > * { position: absolute; left: 720px; transform: translateX(-50%); white-space: nowrap; }
#tabs { top: 27px; display: flex; gap: 42px; }
.tab { position: relative; font-size: 16px; line-height: 20px; color: #8a8a8a; cursor: pointer; user-select: none; }
.tab.on { color: #4a4a4a; }
.tab.on::after { content: ""; position: absolute; left: 0; right: 0; top: 27px; height: 2px; background: #9a9a9a; }
#tile { top: 61px; width: 840px; height: 840px; display: block; }
#title { top: 929px; font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif; font-weight: 300;
         font-size: 26px; line-height: 32px; letter-spacing: 5px; margin-right: -5px; color: #3c3830; }
#poem { top: 977px; font-size: 14.6px; line-height: 27px; color: #6c6e65; text-align: center; }
#cap { top: 1044px; font-size: 12px; line-height: 18px; color: #959495; }
body.portrait #stage { left: 0; top: 0; width: 100vw; height: 100%; transform: none !important;
  display: flex; flex-direction: column; align-items: center; justify-content: center; }
body.portrait #stage > * { position: static; transform: none; }
body.portrait #tabs { gap: 5.5vw; margin-bottom: 4.5vw; }
body.portrait .tab { font-size: 3.6vw; line-height: 5vw; }
body.portrait .tab.on::after { top: 6.6vw; }
body.portrait #tile { width: 90vw; height: 90vw; margin-bottom: 6vw; }
body.portrait #title { font-size: 6vw; line-height: 8vw; letter-spacing: 1.2vw; margin: 0 -1.2vw 3vw 0; }
body.portrait #poem { font-size: 3.6vw; line-height: 6.6vw; margin-bottom: 4vw; }
body.portrait #cap { font-size: 3vw; }
`;

export function createPage({ tabs, onTab }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const stage = document.createElement('div'); stage.id = 'stage';
  stage.innerHTML = '<div id="tabs"></div><canvas id="tile"></canvas><div id="title"></div><div id="poem"></div><div id="cap"></div>';
  document.body.appendChild(stage);
  const $ = id => document.getElementById(id);
  $('tabs').innerHTML = tabs.map((n, i) => `<span class="tab" data-i="${i}">${n}</span>`).join('');
  $('tabs').addEventListener('click', e => { const i = e.target.dataset?.i; if (i !== undefined && onTab) onTab(Number(i)); });
  let cur = null;
  return {
    canvas: $('tile'),
    set(s) {
      if (cur === s) return; cur = s;
      for (const el of $('tabs').children) el.classList.toggle('on', Number(el.dataset.i) === s.tab);
      $('title').textContent = s.title; $('poem').innerHTML = s.poem.join('<br>'); $('cap').textContent = s.cap;
    },
    // 返回窗在屏上的 CSS 像素边长
    layout() {
      const vw = innerWidth, vh = innerHeight, portrait = vw / vh < 0.8;
      document.body.classList.toggle('portrait', portrait);
      if (portrait) return vw * 0.9;
      const k = Math.min(vw / 1440, vh / 1080);
      stage.style.transform = `translate(-50%, -50%) scale(${k})`;
      return 840 * k;
    },
  };
}
