# CHANGELOG

- v0.1（2026-10-31）：第一版。白纸窗加代码画出来的小世界的引擎、风格规则，附《风过四季》范例（30 秒视频和单文件 HTML）。
- v0.2（2026-12-12）：渲染加速（`scripts/render.mjs`）：浏览器默认开显卡加速，用不了 Chromium 自己退回 CPU，画面一样；压视频按 NVIDIA（h264_nvenc）→ AMD（h264_amf）→ Intel（h264_qsv）→ Mac（h264_videotoolbox）→ CPU（libx264）的顺序，每个先真的压 8 帧试，第一个成功的就用，全片各段用同一个，拼接不重编码；显卡编码的画质参数调到不低于原来 libx264 的同档（SSIM/PSNR 实测）。截帧改走 CDP（同样的 JPEG 质量，快 10–25%）。环境变量：`RENDER_GPU=0` 浏览器不用显卡，`RENDER_GPU=high` 双显卡笔记本强制独显，`RENDER_ENC=libx264` 指定编码器（回到原来的方式）。
