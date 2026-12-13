# HJ.FORM 品牌资产与字体说明

## 标识（assets/brand/）

统一使用经确认的 HJ 共用笔画建筑几何字标，`viewBox="0 0 48 48"`，核心路径：

```
M12 7 H18 V20 H30 V7 H36 V31 L26 41 H21 V35 H24 L30 29 V26 H18 V41 H12 Z
```

| 文件 | 用途 |
| --- | --- |
| `hj-mark.svg` | 单色路径，`currentColor` 继承文字颜色，用于界面内联 |
| `hj-mark-lime.svg` | 荧光绿底 + 深黑标识，浅色/深色主题通用小尺寸标记 |
| `hj-mark-dark.svg` | 深黑底 + 荧光绿标识，深色场景与大尺寸展示 |
| `hj-mark-mono.svg` | 纯黑单色（透明底），浅色印刷或浅色背景 |
| `hj-mark-mono-white.svg` | 纯白单色（透明底），深色背景 |
| `hj-form-wordmark.svg` | 标识 + `HJ.FORM` 横向组合字标 |
| `../../favicon.svg` | SVG favicon（荧光绿底 + 深黑标识） |

品牌色：`#CCFF00`（荧光绿）、`#08090A`（深黑）、`#F5F5F5`（纸白)、`#A5A5A5`（灰）。

标识全部为 SVG/CSS，无 WebGL、RAF 或额外依赖。历史海报、塔罗卡牌与已生成作品保持原署名，不做批量替换。

## 字体

- 英文正文/标题：Inter（沿用现有系统字体栈）。
- 数据与标签：JetBrains Mono（同上）。
- 中文：优先思源黑体 / Noto Sans SC / Noto Sans CJK SC，回退 PingFang SC、Hiragino Sans GB、Microsoft YaHei、WenQuanYi Micro Hei。
- 本仓库未新增、也未随包分发任何字体文件；全部通过 `local()` 可用的系统字体按 Regular/Medium/Bold 字重渲染，因此不涉及新增字体许可与 WOFF2 体积。
- 网络不可用时直接落到系统字体，不做重复网络探测。
- 中文排版由 `styles/brand.css` 的 `html[lang^="zh"]` 规则单独调整字距、行高与字重，不复用英文的断行、描边、斜切与字符间距。
