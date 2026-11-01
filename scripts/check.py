"""治愈小场景 · 风格自检（对着风格卡第 2、6、9 节的数）。
用法：python check.py <视频.mp4>
阈值按参考片 v1 标定：旋转 p90 < 1.2°/s、缩放 p90 < 4%/s 算噪声（参考 0.4–0.6°/s、0.4–2.2%/s；大云穿过时会抬高）。
量：窗占比 / 换场时刻和场长 / 每场镜头的旋转、缩放（应为 0）/ 地面速度和场内变异 / 每场主色和相邻场色相差。
"""
import sys, cv2, numpy as np
sys.stdout.reconfigure(encoding="utf-8")

def main(path):
    cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS) or 30
    frames = []
    while True:
        ok, f = cap.read()
        if not ok: break
        frames.append(cv2.resize(f, (480, 360)))
    n = len(frames); H, W = frames[0].shape[:2]
    # 窗：非白像素的外接框（取中位帧）
    g = cv2.cvtColor(frames[n // 2], cv2.COLOR_BGR2GRAY); ys, xs = np.where(g < 235)
    m = (ys > H * 0.05) & (ys < H * 0.85)                   # 去掉上面标签、下面文字
    y0, y1 = np.percentile(ys[m], [1, 99]); x0, x1 = np.percentile(xs[m], [1, 99])
    wh, ww = (y1 - y0) / H, (x1 - x0) / W
    if wh < 0.5 or ww < 0.3:                                # 找不到方窗：多半是满屏画布，整帧当窗量
        print("  ✗ 没有白纸上的窗（满屏？），下面按整帧量"); y0, y1, x0, x1 = 0, H, 0, W
    win = (int(y0), int(y1), int(x0), int(x1)); side = y1 - y0
    print(f"窗：占画面高 {wh:.0%}、宽 {ww:.0%}（参考 74% / 55%）", '✓' if 0.68 < wh < 0.8 else '✗')
    # 换场：窗内帧差尖峰
    crop = lambda f: f[win[0]:win[1], win[2]:win[3]]
    d = np.array([np.abs(crop(frames[i]).astype(int) - crop(frames[i - 1]).astype(int)).mean() for i in range(1, n)])
    cuts = [i + 1 for i in range(len(d)) if d[i] > max(25, 6 * np.median(d))]
    bounds = [0] + cuts + [n]
    print("换场：", ', '.join(f"{c / fps:.2f}s" for c in cuts) or '无')
    hues = []
    for a, b in zip(bounds[:-1], bounds[1:]):
        dur = (b - a) / fps; rots, scl, spd = [], [], []
        for i in range(a + 2, b - 1, 3):
            p, q = cv2.cvtColor(crop(frames[i - 1]), cv2.COLOR_BGR2GRAY), cv2.cvtColor(crop(frames[i]), cv2.COLOR_BGR2GRAY)
            hh, ww2 = p.shape; mask = np.zeros_like(p); mask[int(hh * .1):int(hh * .9), int(ww2 * .25):int(ww2 * .75)] = 255   # 避开边云
            pts = cv2.goodFeaturesToTrack(p, 300, 0.01, 6, mask=mask)
            if pts is None or len(pts) < 20: continue
            nxt, st, _ = cv2.calcOpticalFlowPyrLK(p, q, pts, None)
            ok = st.ravel() == 1
            M, inl = cv2.estimateAffinePartial2D(pts[ok], nxt[ok], ransacReprojThreshold=1.0)
            if M is None: continue
            s = np.hypot(M[0, 0], M[1, 0]); rots.append(np.degrees(np.arctan2(M[1, 0], M[0, 0])) * fps); scl.append((s - 1) * fps); spd.append(M[1, 2] * fps / side * 100)
        rots, scl, spd = map(np.array, (rots, scl, spd))
        hsv = cv2.cvtColor(crop(frames[(a + b) // 2]), cv2.COLOR_BGR2HSV).reshape(-1, 3)
        sat = hsv[hsv[:, 1] > 60]; hue = float(np.median(sat[:, 0]) * 2) if len(sat) > len(hsv) * .2 else None
        hues.append(hue)
        r90 = np.percentile(np.abs(rots), 90) if len(rots) else 0; z90 = np.percentile(np.abs(scl), 90) * 100 if len(scl) else 0
        sv = np.median(spd) if len(spd) else 0; cv = np.std(spd) / max(abs(sv), 1e-6) if len(spd) else 0
        print(f"  场 {a / fps:5.2f}–{b / fps:5.2f}s（{dur:.1f}s {'✓' if 6 <= dur <= 11 else '✗'}）"
              f" 地面 {sv:+.1f}%窗/s {'✓' if 4.5 <= abs(sv) <= 8.5 else '✗'} 变异 {cv:.0%}{'' if cv < 0.35 else ' ✗'}"
              f" | 旋转 p90 {r90:.2f}°/s 缩放 p90 {z90:.1f}%/s {'✓' if r90 < 1.2 and z90 < 4 else '✗ 镜头在转/推'}"
              f" | 主色相 {('%.0f°' % hue) if hue is not None else '中性'}")
    for i in range(1, len(hues)):
        a, b = hues[i - 1], hues[i]
        if a is None or b is None: print(f"  相邻 {i}→{i + 1}：有一场是中性色 ✓"); continue
        dh = min(abs(a - b), 360 - abs(a - b)); print(f"  相邻 {i}→{i + 1}：色相差 {dh:.0f}°", '✓' if dh >= 60 else '✗ 太近')

if __name__ == '__main__':
    main(sys.argv[1])
