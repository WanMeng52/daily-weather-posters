# HJ.FORM 维护规范

本文件记录站点进入长期运营后的架构、日更、部署、回退与故障处理。原则：先核查再修改；不新增大型功能、付费 API 与重型依赖；不改写 Git 历史，不删除历史作品资源。

## 架构概览

- 纯静态站点（GitHub Pages，`main` 分支，`.nojekyll`），无构建步骤。
- 页面：
  - `index.html`：首页封面、粒子雕塑、主题/皮肤、七日预报入口、昨日/今日作品入口与今日塔罗。
  - `archive.html`：作品画廊（筛选、搜索、分页、沉浸观展），读取 `archive/manifest.json`。
  - `detail.html`：单件作品详情。
  - `resources.html`：Studio（含空间图解工作区），模块按版本参数动态加载。
  - `projects.html` / `project.html` / `about.html`：作品集、项目详情与关于。
- 关键脚本与样式：
  - 首页粒子雕塑：`scripts/boot.js` 动态加载 `scripts/particle-lab/cover.js` → `engine.js`；V4.6.8 旧引擎保留在 `scripts/v4/engine.js`，以 `?engine=v468` 单次回退（不改粒子形态算法）。
  - 主题与品牌令牌：`styles/skin.css` 定义主题 `--accent-color`；`styles/v4-ui.css`、`styles/brand.css` 以 `var(--accent-color, #CCFF00)` 跟随主题，不再硬编码荧光绿。
  - 国际化：`scripts/i18n.js`（`data-i18n*` 属性 + `zh`/`en` 字典），页面文案修改时同步补齐双语键。
  - 缓存版本：静态资源的 `?v=编号` 用于刷新浏览器缓存；修改 `styles/*.css` 或 `scripts/*.js` 后同步提升引用版本，并检查测试中的版本断言。
- 归档数据：`archive/manifest.json` + `archive/*.html` + `archive/assets`（历史不可变）；`products/` 为生成的自包含副本与 `products/all_posters_bundle.zip`；`lab/` 为不计入正式归档的实验目录。

## 日更机制

- 工作流：`.github/workflows/daily.yml`，北京时间 08:17 主任务、12:37 备用任务，也支持手动 `workflow_dispatch`；`TZ=Asia/Shanghai`。
- 运行环境：纯 Node 22，无 Chrome/puppeteer，不截图、不做无头浏览器质检；由 `scripts/generate_daily.mjs` 联网读取 Open-Meteo 真实长沙天气。
- 幂等性：若当日已完整归档则跳过提交，不重复生成；历史海报与 manifest 历史条目受保护。
- 暂存白名单：`scripts/daily_stage_guard.mjs --date=当日 --stage` 仅精确暂存当日白名单（当日新增海报、manifest、`products/` 当日副本与 bundle、首页生成区）；禁止 `git add -A`。提交前与 `--verify-clean` 校验无范围外残留。
- 提交与发布：生成 → 白名单暂存 → `--verify-clean` → `git commit` → `git fetch`/必要时 `git rebase origin/main` → `git push origin HEAD:main`（最多重试 3 次，失败即中止，不强推）。
- 工程约束测试：`scripts/publish_guard_test.mjs` 覆盖白名单、历史保护、污染拒绝、`daily.yml` 守卫接入等；`tests/eol_policy.test.mjs` 覆盖换行策略；`scripts/version_guard_test.mjs` 覆盖版本与内容校验。

## 部署

- 入口：GitHub 仓库 `WanMeng52/daily-weather-posters` 的 `main` 分支，由 GitHub Pages 自动发布静态文件；无需额外 Secrets（日更直接访问 Open-Meteo）。
- 发布前检查：本地 `git status` 应只包含本次变更；运行相关静态测试；确认页面资源版本号已同步提升。
- 本次治理后遵循：显式暂存相关文件，提交信息 `chore(final): stabilize HJ.FORM for long-term operation`，不推送直到人工确认。

## V8.3.4 设计恢复记录（2026-12-15）

- 基线：公开候选 `4167ae2`（V8.3.3，`origin/main`）；本轮从该提交新建发布分支 `release/v8.3.4`，提交 `729c3c3`，不携带本地研究历史。
- 粒子实验室：保留 `particle-lab.html` 的独立页面、返回主站链接、HUD、EARTH/TERRAIN/HELIX/LIQUID/ATMOSPHERIC 切换与 `canvas-lifecycle.js` 的新画布挂载流程；核查未发现新增的 `alpha` 空引用或生命周期回归，未改动 `page.js` 的引擎切换逻辑（仅提升缓存版本与标题版本）。
- 主页入口：强化 `index.html#filter-sec` 内现有的独立实验室入口卡片（`#particle-lab`），更新中英文 kicker/说明/CTA，增大标题、荧光黄绿左边线与独立按钮；封面 ENTER 仍只进入主页原布局。
- 封面统一：`styles/cover.css` 末尾对齐主页品牌与导航——品牌标识 32px、站点字标 14px、导航 12px 字号与间距、荧光黄绿选中点与下划线；操作按钮改为 48px 高、11px 等宽字与荧光黄绿细线。保留 EARTH 默认、TERRAIN 次级与暗场构图，不改主页气象背景及排版。
- 地球体积：`scripts/particle-lab/terrain-shaders.js` 仅调整 EARTH 分支常量与中间调/边缘光系数（海洋 0.23→0.28、陆地 0.72→0.80、上限 0.85→0.92，点径与边缘提亮同步小幅提升），TERRAIN 路径未改。
- 资源与版本：V8.3.4；更新引用缓存号至 `8304`（`index.html`、`particle-lab.html`、`boot.js`、`cover.js`、`page.js`、`engine.js`）。`styles/particle-lab.css` 未变，继续沿用现有引用。
- 保护项：未提交的 `marketing/daily_post.txt`、`scripts/ai_team_pipeline.mjs` 未纳入提交；每日海报生成、归档、Studio 与 GitHub Actions 未改。未执行浏览器截图或视觉验收，发布后由用户在线上检阅。
- 发布：本地自动取远端/推送因 Windows 凭据管理器 `SEC_E_NO_CREDENTIALS (0x8009030e)` 失败；发布需人工用 PowerShell 执行“拉取最新 main → 确认快进 → push origin release/v8.3.4:main”命令，仍不强推、不改写历史。未包含未确认授权的中国大陆轮廓素材，公开树继续使用抽象地球。

## V8.3.5 最终发布修复记录（2026-12-15）

- 基线：公开 `main` 当前 HEAD `391140f`（V8.3.4 发布提交）。本轮未重写历史、未强推，继续保护未提交的 `marketing/daily_post.txt` 与 `scripts/ai_team_pipeline.mjs`；未纳入 `research/` 等本地未跟踪研究目录。
- 主页实验室入口卡片：`index.html` 的 `#particle-lab` 改为“左侧 `.lab-entry__copy`（kicker / TERRAIN FIELD / 说明）+ 右侧独立 `.lab-entry__cta` 按钮”的显式结构；`styles/style.css` 由容易受冲突影响的 grid 改为显式行向 flex，重置子元素定位/边距，说明文字改用有效令牌 `--mute`，窄屏（≤700px）自动改为纵向排列、按钮左对齐，避免标题、说明与按钮重叠。
- 导航栏可见性：`styles/site-nav.css` 末尾为 `body.has-site-nav:not(.gal-viewing) > .site-nav` 增加高优先级兜底，确保退出封面后导航以 fixed 顶部布局、`z-index:1000`、可见并可交互；保留画廊查看态隐藏导航的既有规则。全站 7 个页面同步升级 `site-nav.css?v=4531`，首页 `style.css?v=8305`、`boot.js?v=8305`、封面模块 `cover.js?v=8305` 刷新缓存。
- 封面统一与地球体积：封面继续复用实验室 `ParticleEngine`、材质与相机参数（`cover.js` 的 54-64 行构造及 `framing` 未改）；`cover.js` 新增 `_liftEarth()`，仅对封面粒子状态做小幅暗部提升（brightness ×1.12、opacity ×1.08、pointSize ×1.06、contrast ×0.96，核心色 0.92/0.97/1.00、边缘色 0.56/0.63/0.70），并在初始化、天气更新与城市切换后重新应用；不修改粒子引擎、不新增模型、不冻结动画、不触碰 TERRAIN 路径与液态水球。
- 保留项：EARTH 默认与 TERRAIN 次级场景、地球推进式 ENTER 动画（`button` 仍只进入主页）、A+C 原创字体与暗场、冷白粒子、荧光黄绿强调色、主页气象动态背景、海报/作品集/归档/Studio/音乐/主题及手势/语音/鼠标/触屏交互均未删除或重构；未恢复未经授权的大陆轮廓素材。
- 校验：`node --check scripts/particle-lab/cover.js` 与 `node --check scripts/boot.js` 通过。按用户要求未执行自动截图、浏览器视觉验收或额外回归巡检，最终以线上页面人工检阅为准。
- 发布：已在 `release/v8.3.4` 分支基于 `391140f` 提交本轮稳定成果（当前 HEAD）；推送 `main` 时本地 Windows 凭据管理器仍报 `schannel: AcquireCredentialsHandle failed: SEC_E_NO_CREDENTIALS (0x8009030e)`，故正式站点尚未更新。人工恢复 GitHub 凭据后可在当前 PowerShell 执行“fetch → 快进校验 → push origin release/v8.3.4:main”，禁止强推与历史改写。未安排 AI 回归测试、自动截图与浏览器视觉验收。

## V8.4.0 统一发布整合记录（2026-12-17）

- 基线与提交关系：公开发布目录 `site-release-v840` 的 `release/v8.4.0-publish` 原在 `7269a86`（最后确认的远端 `main`）；研究目录 `release/v8.3.7` 原在 `2ecf288`，其城市编辑补丁与公开线 `34964a4` 内容对应。研究侧仅显式暂存并提交 11 个建模交付文件，生成 `8eab94f`；未重置、覆盖或改写旧研究分支。
- 整合内容：将研究侧尚未发布的 SPATIAL STUDIO V1.0 六类构件、精确编辑与对象树、吸附/撤销重做、透视与正交视图、JSON 工程及真实 COLLADA 导出，以及 V1.1 手势预选/捏合选择/拖动/Z 轴改高、本地语音与文字确认命令、建筑粒子视图、面板折叠、沉浸模式与教程整合到公开线。交付文件为新模块 `scripts/studio/spatial-*.js`（5 个）、`styles/studio-model.css`、`vendor/three/three.module.js`、`OrbitControls.js`、`TransformControls.js`（Three.js r160），以及 `resources.html`、`scripts/pages/resources-page.js` 的入口、导入映射与按需加载/失败重试修复。
- 已在线的成果：六种粒子模型及莫比乌斯环、统一模型切换与手势优化、粒子实验室性能与稳定性修复已包含在基线 `7269a86`（研究侧对应文件内容一致），本次不重复改写；`7b3a41d` 的 2026-12-17 每日海报与 `34964a4` 的 URBAN FIELD 城市编辑保留。
- 保护项：未使用 `git add -A`；每日海报、GitHub Actions、作品集、归档、原有 Studio 及 `research/` 下地理数据均未纳入本轮提交。研究侧未提交的 `marketing/daily_post.txt`、`scripts/ai_team_pipeline.mjs`、其余海报与历史文件继续保留。
- 静态校验：发布目录中 9 个新增或修改的 JS 文件通过 `node --check`；`resources.html` 的 CSS/JS 引用、导入映射及 9 个模块的静态与动态导入共 58 项路径检查无缺失。仅执行必要语法与资源引用检查，未运行自动浏览器测试、未截图；摄像头、语音及 SketchUp 实机导入待人工验收。
- 发布状态：本机 `git fetch origin main` 返回 Windows 凭据错误 `schannel: AcquireCredentialsHandle failed: SEC_E_NO_CREDENTIALS (0x8009030e)`，按约束未反复重试；本地整合提交就绪但正式站点尚未更新。恢复凭据后在 `E:\Deepseek_wrok\site-release-v840` 执行普通 fetch 与 `git push origin HEAD:main`（必须快进，禁止强推和历史重写），随后核对远端 HEAD 与 GitHub Pages。

## 回退

- 首页粒子雕塑回退：访问 `index.html?engine=v468` 可临时加载原 V4.6.8 引擎对比；无需删除 V4.9 代码。
- 代码回退：使用 `git revert <commit>` 生成反向提交，保留历史；禁止强推、重写历史或删除历史归档。
- 日更故障：若某日生成失败，修复后重跑工作流；已有当日作品会被识别并跳过。若需回滚日更提交，同样使用 `git revert`，不要删除海报目录历史。
- 空间图解导出：PNG 导出在 `finally` 中释放 4K 画布与对象 URL；SVG 导出失败会附带错误信息。异常时先查看浏览器控制台与下载结果，不要把静态测试通过当作浏览器验收。

## 故障处理

1. 先核对实际 `HEAD`、远端与工作区（`git status`、`git log -1`），确认不是旧缓存或未提交改动。
2. 页面样式/脚本未生效：检查对应 HTML 的 `?v=` 版本是否提升，以及是否被旧缓存或 Service Worker/软导航复用。
3. 日更工作流失败：
   - `Assert clean checkout` 失败：检查 `.gitattributes` 与存量文件换行（`tests/eol_policy.test.mjs`），不要用整树暂存绕过。
   - 与 `origin/main` 分叉：流程会拒绝非快进并中止；人工按 `git revert` 或合并解决后再触发。
   - 天气接口异常：生成器会校验真实天气来源并拒绝 simulated 数据，先确认 Open-Meteo 可达后重试。
4. Studio/图解导出异常：确认无头环境不参与验收；在真实浏览器检查导出前后画布尺寸、SVG 自包含性与下载文件，并用 `scripts/studio/spatial.test.mjs`、`tests/lifecycle.test.mjs` 做静态回归。
5. 静态测试发现失败：按测试文件逐项运行（`node <file>` 或 `node --test` 如环境允许）；区分静态测试与浏览器人工验收，不伪造性能、视觉或导出结果。

## 容量与运营建议（只报告，不删历史）

- 仓库约 234.1 MB，其中 `.git` 约 120.1 MB、`assets/` 约 95.7 MB（176 个文件）、`archive/` 约 3.7 MB、`products/` 约 3.7 MB；`references/` 约 6.8 MB。
- 每日 ZIP：目前为重建式 `products/all_posters_bundle.zip`（约 1.85 MB），随作品数增长而变大；未发现按日堆叠多个独立 ZIP 的情况，暂无需改动。
- 重复资源：按内容哈希统计，`assets/` 等目录存在 19 个重复文件，额外占用约 1.3 MB（主要是跨日期复用的海报底图与 `archive/` 到 `products/` 的自包含副本）；占比很小，建议保持现状，未来若继续增长再引入内容寻址/哈希去重。
- 归档规模：manifest 当前 63 条、14 天、3 个流派/日量级（含每日多槽位）；保持“每日 3 张 + 历史不可变”策略，容量增长可控。

## SPATIAL STUDIO V1.2 + TIMBER FIELD 手工发布候选（2026-12-21）

- 基线：本候选分支 `release/v8.4.1-spatial-voice` 基于已确认远端 `main` 的 `d38a952 poster: 2026-12-18 daily update`；原研究工作区 `release/v8.3.7`（`8eab94f`）及其全部未提交／未跟踪文件保持不动。
- 交付范围：V1.2 精确塑形（拉伸／弯曲／扭转、雕塑基础体、形变网格粒子、JSON/DAE 与语音／文字命令）及 Timber Field 修复（真实构件采样、稳定投影、金属屋面／木构着色、EXPLODE 解构及按构件独显）。未纳入 `research/`、`scripts/build/`、`marketing/daily_post.txt`、`scripts/ai_team_pipeline.mjs` 或研究区预览临时文件。
- 海报：只追加 2026-12-20、2026-12-21 的 6 件海报、对应资产、下载包与首页展示；已有 12-01 至 12-18 的历史 manifest 条目保持公开线原样，未纳入研究区对旧海报元数据的改写。
- 推送状态：预检 `git ls-remote --heads origin` 无法连接 GitHub（代理 `127.0.0.1` 连接失败），按“失败立即切换手动推送、不要反复尝试”终止联网，未执行 `git push`。凭据／网络恢复后在 `E:\Deepseek_wrok\site-release-v841` 先 `git fetch origin main`，确认远端 HEAD 仍为 `d38a952`（或人工 rebase／合并）后仅快进执行 `git push origin HEAD:main`；禁止强推或历史改写。
- 验证边界：仅做必要静态检查与清单／资源引用核对；未运行自动浏览器测试、未自动截图。

## V2.1 FORM IN MOTION 首页与海报体验优化（2026-12-24）

- 基线与范围：基于公开线 `50bf802` 建立独立工作树分支 `feat/form-in-motion-v2.1`；仅做首页、封面、海报浏览、移动端悬浮栏的局部优化，不改每日生成、历史归档、粒子算法、Studio、七日预报或既有艺术作品。
- 首页叙事：`index.html` 的封面后首个 `<header>` 改为杂志式编辑构图——两行巨号标题（第二行使用主题强调色）、右侧 `FORM IN MOTION` 品牌主张与双真实锚点按钮（`#filter-sec` 每日海报、`#timeline` 五日档案）；筛选与海报区物理前移到塔罗之前，塔罗、时间线与统计内容全部保留。
- 海报浏览：`#archive-grid` 桌面六列，首行前三张为跨两列主推图，其余六张一列，共默认展示 9 张；手机两列默认展示 4 张；其余作品沿用原有展开/收起、筛选、搜索与计数逻辑，不重写数据层。新增样式 `styles/form-in-motion.css`，无新依赖、无构建步骤。
- 品牌与移动端：封面 `.pl-intro` 增加 `HJ.FORM — FORM IN MOTION` 品牌行；`scripts/particle-lab/page.js` 的文档标题统一为 `HJ.FORM · FORM IN MOTION — <模式>`；`styles/form-in-motion.css` 将手机 quickbar 改为不透明居中紧凑条，`scripts/site-quickbar.js` 仅在首页读取方向并在向下阅读时收起、向上或键盘聚焦时恢复，其他页面保持原行为。`scripts/i18n.js` 与 `#sq-lang` 支持新增首页文案中英文切换；亮色皮肤沿用现有主题令牌。
- 缓存版本：`i18n.js` 引用统一升级（608→609，粒子实验室／Timber 两页 8500→8501）；`site-quickbar.js` 全站引用 525→526；`particle-lab/page.js` 三个引用页 8824→8825；新增样式 `form-in-motion.css?v=2101`。涉及页面 HTML 仅改静态资源查询版本号，未改业务内容。
- 验证：1440×900 与 390×844（DPR2）本地静态服务实测；桌面/手机无横向溢出、无控制台错误。已验证 CTA 锚点不再被固定导航遮挡（目标 top=76px）、筛选分类与空态、搜索、9 张展开/收起、手机与桌面 quickbar 向下收起/向上恢复、中英文切换、亮色皮肤与桌面/手机封面品牌行；截图属于本地工作树预览，不作为线上验收。未做全量回归、性能基准或正式发布。

## V2.1.1 性能优化 — 封面粒子模块提前挂载（2026-12-24）

- 基线：`feat/form-in-motion-v2.1` 的 V2.1 提交 `d1f4b02`；只在现有项目局部修改 `index.html`，不改 V2.1 布局、字体、色彩、海报网格、粒子算法或资源版本号。
- 改动：`index.html` 末尾的 `loadLab()` 原来等 `DOMContentLoaded` 才动态插入 `scripts/particle-lab/page.js?v=8825`。该内联脚本位于页面末尾、封面 DOM 已解析完成后；现直接调用 `loadLab()`，让浏览器在解析收尾阶段即开始请求粒子模块图。主页路径（`?home=1`、嵌入页面等）仍不加载任何粒子 CSS/JS；仅封面入口受益。
- 基线复核：封面原本已具备 `_initPromise` 初始化去重、`_renderFrame` 内帧预算、`pagehide/visibilitychange` 暂停、离开封面时 `dispose`、质量档位自适应降采样与分层 drawRange；未找到可证实安全收益的重复渲染或泄漏点，因此本轮不重写引擎、不调整质量阈值。进入主页后实测 `window.__particleLab.engine` 为空、canvas 数量归零，主页直达无粒子资源请求。
- 定向实测（本机受控 Edge、CDP、冷缓存、本地静态服务；`Microsoft Basic Render Driver` 软件渲染，非 RTX 4060 或真机 GPU；基线 1 次、优化后 2 次）：
  - 桌面封面 1440×900：粒子引擎就绪 wall time `1708ms → 1129 / 1100ms`；DCL `445.8 → 260.1 / 254.7ms`；FCP `544 → 332 / 320ms`；LCP `576 → 348 / 336ms`；load `932.1 → 565.9 / 553.2ms`。
  - 手机封面 390×844（DPR2）：就绪 `842 → 798 / 792ms`；DCL `234 → 212.9 / 222ms`；FCP `276 → 248 / 272ms`；LCP `284 → 268 / 280ms`；load `429.5 → 396.2 / 400.2ms`。改善幅度小于桌面，FCP 存在波动。
  - 资源数量与传输量不变：桌面 99 个/约 4599KB，手机 93 个/约 4453KB；JS 堆、5 秒 TaskDuration、ScriptDuration 与帧时间无可归因的稳定收益。桌面软件渲染窗口帧率 `38.98 → 34.98 / 39.59fps`（p95 均为 33.4ms），手机约 60.2fps，均作为当前软件渲染环境的波动记录，不当作真实 GPU 性能结论。
- 放弃的改动：曾试在 `<head>` 加 `modulepreload`，就绪提前但桌面/手机 `load` 延后到 1153.5/800.9ms，已回退；曾试对时间轴封面加 IntersectionObserver 懒加载，复测发现六张 JPEG 来自 `#bg-wall` 背景墙而非时间轴封面，无实际收益，已回退。最终只保留上述 `index.html` 局部改动。
- 边界：未测真实 RTX 4060/集成显卡/手机 GPU 利用率、温度、功耗、生产网络压缩后体积与长期内存曲线；线上 Pages 的 CDN 压缩会改变绝对传输值。性能脚本与 JSON 证据仅保存在审计工作区 `hj-audit`，不属于网站交付。
