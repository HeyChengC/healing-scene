# 参考帧 vs 复刻静帧：同一块区域的 k-means 主色，按占比排（去掉云和白）
# 用法：python palcmp.py <参考 mp4> <复刻静帧目录> t1 t2 …
import sys, cv2, numpy as np
ref, rep_dir, ts = sys.argv[1], sys.argv[2], [float(x) for x in sys.argv[3:]]
def ref_frame(t):
    cap = cv2.VideoCapture(ref); cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000); ok, fr = cap.read(); return fr
def pal(img, K=8):
    sub = img[110:860, 390:1130]
    hsv = cv2.cvtColor(sub, cv2.COLOR_BGR2HSV).reshape(-1, 3); px = sub.reshape(-1, 3).astype(np.float32)
    px = px[~((hsv[:, 1] < 35) & (hsv[:, 2] > 200))]
    _, lab, cen = cv2.kmeans(px, K, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
    cnt = np.bincount(lab.ravel(), minlength=K) / len(lab); o = np.argsort(-cnt)
    return [(f'#{int(cen[i][2]):02X}{int(cen[i][1]):02X}{int(cen[i][0]):02X}', cnt[i]) for i in o]
for t in ts:
    a = pal(ref_frame(t)); b = pal(cv2.imread(f'{rep_dir}/still_{t:.2f}.png'))
    print(f'== t={t}   REF | MINE')
    for (ca, pa), (cb, pb) in zip(a, b): print(f'  {ca} {pa*100:5.1f}%   |  {cb} {pb*100:5.1f}%')
