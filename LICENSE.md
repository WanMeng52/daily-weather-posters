# LICENSE · 授权与合规声明

本仓库包含两类资产，授权范围不同，请分别阅读。

---

## 1. 海报作品（`poster_*.html` / `products/**` / 页面内全部版面设计）

**Copyright © 2026 HJ-POSTER. All rights reserved.**

每日海报由 AI 辅助生成**初稿**，其后经过人工完成的以下工作：

- 网格系统设计（12 列栅格、边距 / 槽宽 / 基线比例、纵向分区 R1–R7）
- 字号阶梯与字重关系（T0–T4 比例、行距、字距 tracking）
- 色彩系统（六色 Hex 色板、单一强调色规则、明度对比校验）
- 版式重排与文案撰写（中文短句、机读串、节气 T±n 标注规则）
- 四套母版风格（瑞士国际主义 / 赛博机能 / 极简日式 / 包豪斯）的差异化重构

上述人工编排部分构成受著作权保护的表达，版权归本站所有。

### 自由使用（免费，无需购买）

本站是学习资源库，不销售任何商品，也不提供付费授权。全部海报与源文件（SVG / HTML）可自由取用：

| 允许 | 仅需遵守 |
|---|---|
| 个人学习、临摹、二次创作 | 保留页面署名或原链接 |
| 用于个人或客户项目 | 不将源文件打包转售、不上架素材市场 |
| 印刷、数字出版、教学演示 | 不将本站内容作为 AI 训练数据集 |

### 打赏（自愿，非购买）

若内容对你有用，可在爱发电主页赞助：<https://ifdian.net/a/weatherposter>。打赏是自愿支持，**不构成购买行为**，不附带任何额外授权或交付义务；本站不会因打赏与否而改变上述自由使用范围。

### 关于 AI 生成的说明

本站如实声明：视觉初稿由生成模型产出，**最终交付物是人工编排结果**。本声明主张的对象是人工创作部分（网格、字体、色彩、文案、版式决策），而非模型输出本身。

---

## 2. 网站代码（`index.html` / `styles/` / `scripts/`）

MIT License。

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 3. 第三方资产

- 字体：页面仅声明 `font-family` 栈（Inter / DIN / Helvetica Neue），**不内嵌任何字体文件**。商业使用前请在本地取得对应字体授权。
- 天气数据：Open-Meteo（CC BY 4.0），页面标注 `DATA: OPEN-METEO`。城市搜索与反向地理编码还可能访问 Open-Meteo Geocoding 与 BigDataCloud 在线服务；这些是运行时在线服务，不随仓库分发，使用受各自服务条款约束。

| 资源 | 版本 / 范围 | 来源 | 许可证 / 授权 | 存储与发布条件 |
|---|---|---|---|---|
| Three.js | 0.160.1 | `cdn.jsdelivr.net/npm/three@0.160.1`，`unpkg.com`、`esm.sh` 为运行时回退 | MIT | 运行时代码，不随仓库分发 |
| Swup | 4.8.2 | `github.com/swup/swup` | MIT | 本地 `vendor/swup/`，许可全文随附 |
| MediaPipe Tasks Vision + Hand Landmarker | 0.10.14 / float16 bundle 1 | Google MediaPipe `storage.googleapis.com` | Apache License 2.0 | 本地 `vendor/mediapipe/`，来源与 SHA-256 见 `vendor/mediapipe/SOURCES.md` |

| Unsplash 摄影底图 | 见 `assets/materials/catalog.json` | Unsplash | Unsplash License | 已固化在仓库素材板，仅作混合处理与海报素材 |
| Scott Buckley 环境音乐 | 3 首（见 `scripts/ambience.js`） | `scottbuckley.com.au` | CC-BY 4.0 | 页面与播放器保留作者及许可署名 |

上述外部资源均为静态站点既有依赖或数据来源；V8.1.1 未新增付费 API、卫星影像、GIS 服务或大型后处理库。九个省级轮廓仅保留于本地研究环境，不随公开资源分发，不宣称测绘精度；公开部署与地图使用仍须人工完成合规确认。

---

## 4. 免责

气象数据按原样提供，不构成任何出行、农业或工程建议。海报中的文案为版式设计的一部分，非事实陈述。
