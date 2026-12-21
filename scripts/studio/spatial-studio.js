/**
 * HJ.FORM · SPATIAL STUDIO V1.2 — workspace controller
 *
 * Lazily imported only while the model workspace is open. One renderer, one
 * scene, on-demand frames, real triangle geometry and COLLADA exchange are
 * kept behind the serialisable project model in spatial-model.js.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createHistory } from './history.js';
import { PinchTracker } from './spatial-gesture.js';
import { sampleParticleCloud } from './spatial-particles.js';
import { commandFromIntent, parseSpatialCommand } from './spatial-command.js';
import { isSculptType, cloneDeform, normalizeDeform, sculptBounds, DEFORM_LIMITS } from './spatial-sculpt.js';
import {
  MODEL_MAX_OBJECTS,
  MODEL_SWATCHES,
  PRIMITIVE_DEFS,
  PRIMITIVE_TYPES,
  applyModelCommand,
  buildLocalMesh,
  cloneProject,
  createBlankProject,
  createExampleProject,
  exportCollada,
  getSceneBounds,
  normalizeProject,
  parseProjectText,
  renameProject,
  rotationFromMatrix,
  rotationMatrix,
  serializeProject
} from './spatial-model.js';

const STORAGE_KEY = 'hjform.spatialStudio.v1';
const SNAP_MM = 100;
const ROTATION_SNAP_DEG = 15;
const HISTORY_LIMIT = 60;
const SAVE_DEBOUNCE = 350;
const HANDLE_LENGTH = 520;
const HANDLE_GRIP_RADIUS = 64;
const GUIDE_STORAGE_KEY = 'hjform.spatialStudio.gestureGuideSeen';
const BG = '#111416';
const ACCENT = '#D6F451';

const VIEW_NAMES = {
  persp: { zh: '透视', en: 'PERSPECTIVE' },
  top: { zh: '俯视', en: 'TOP · XY' },
  front: { zh: '正视', en: 'FRONT · +Y' },
  side: { zh: '侧视', en: 'SIDE · +X' }
};
const TOOL_NAMES = { select: '选择', translate: '移动', rotate: '旋转' };

const TOOL_ICONS = {
  select: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2.8v12.4l3.4-3.1 2.5 5 2.1-1-2.5-4.9H14L4 2.8Z"/></svg>',
  translate: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5v15M2.5 10h15M10 2.5 7.8 4.8M10 2.5l2.2 2.3M10 17.5l-2.2-2.3M10 17.5l2.2-2.3M2.5 10l2.3-2.2M2.5 10l2.3 2.2M17.5 10l-2.3-2.2M17.5 10l-2.3 2.2"/></svg>',
  rotate: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.3 10a6.3 6.3 0 1 1-1.9-4.5M16.5 3.2v3.6H13"/><path d="M10 10l4.2-2.4"/></svg>'
};
const GEO_ICONS = {
  block: '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M6 11 20 4l14 7v12L20 30 6 23Z"/><path d="m6 11 14 7 14-7M20 18v12"/></svg>',
  cylinder: '<svg viewBox="0 0 40 32" aria-hidden="true"><ellipse cx="20" cy="8" rx="9" ry="4"/><path d="M11 8v16c0 2.2 4 4 9 4s9-1.8 9-4V8M11 16c0 2.2 4 4 9 4s9-1.8 9-4"/></svg>',
  wall: '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M5 11 33 5v20L5 29Z"/><path d="m5 17 28-5M5 23l28-5M14 9.5v18M25 7v20"/></svg>',
  column: '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M14 8h12v18H14zM11 5h18v3H11zM11 26h18v3H11z"/><path d="M17 10v13M23 10v13"/></svg>',
  beam: '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M3 14 22 5l15 8-19 9Z"/><path d="M3 14v6l19 9 15-9v-6M22 22v6"/></svg>',
  slab: '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M3 16 22 7l15 8-19 9Z"/><path d="M3 16v3l19 9 15-9v-3"/></svg>'
  , 'sculpt-block': '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M8 26C8 10 17 20 24 5c5 9 7 13 8 21Z"/><path d="M13 26c3-8 7-2 11-11"/></svg>'
  , 'sculpt-cylinder': '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M11 26c1-15 5-18 12-21 6 4 7 11 6 21ZM12 15c5 3 10 2 15-3M15 25c4-8 7-9 12-15"/></svg>'
  , 'sculpt-sphere': '<svg viewBox="0 0 40 32" aria-hidden="true"><circle cx="20" cy="16" r="11"/><path d="M9 16c6 4 13-4 22 0M20 5c-6 6-4 14 0 22"/></svg>'
};
const ACTION_ICONS = {
  undo: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 7.2H5L3 9l2 1.8h1.5M4.5 9h7.2a4.3 4.3 0 0 1 0 8.6H9.2"/></svg>',
  redo: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13.5 7.2H15L17 9l-2 1.8h-1.5M15.5 9H8.3a4.3 4.3 0 0 0 0 8.6h2.5"/></svg>',
  duplicate: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="6.5" y="6.5" width="10" height="10"/><path d="M13.5 6.5V3.5h-10v10h3"/></svg>',
  delete: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5.5h13M8 5.5V3.2h4v2.3M5.2 5.5l.8 11h8l.8-11M8.3 8.3v5.4M11.7 8.3v5.4"/></svg>'
};

function buildTemplate() {
  const primitiveButtons = PRIMITIVE_TYPES.map((type) => {
    const def = PRIMITIVE_DEFS[type];
    return `<button type="button" class="sm-primitive" data-model-add="${type}" data-primitive-scope="${isSculptType(type) ? 'sculpt' : 'structure'}"${isSculptType(type) ? ' hidden' : ''} title="创建${def.label}（默认 ${def.size.width} × ${def.size.depth} × ${def.size.height} mm）">
      <span class="sm-primitive__icon">${GEO_ICONS[type]}</span>
      <span class="sm-primitive__copy"><b>${def.label}</b><em>${def.en}</em></span>
      <span class="sm-primitive__plus" aria-hidden="true">+</span>
    </button>`;
  }).join('');

  const swatches = MODEL_SWATCHES.map((swatch) =>
    `<button type="button" class="sm-swatch" data-model-color="${swatch.value}" style="--sw:${swatch.value}" aria-label="表面颜色：${swatch.label} ${swatch.value}" title="${swatch.label} ${swatch.value}"></button>`
  ).join('');

  const viewButtons = Object.entries(VIEW_NAMES).map(([key, view], index) =>
    `<button type="button" data-model-view="${key}" title="${view.zh}视图${index === 0 ? ' (1)' : ''}"><span>${view.zh}</span><em>${view.en.split(' · ')[0]}</em></button>`
  ).join('');

  return `
  <header class="sm-bar">
    <div class="sm-id">
      <div class="sm-brand" aria-label="HJ.FORM Spatial Studio 1.2">
        <span class="sm-brand__logo">HJ<span>.</span>FORM</span>
        <span class="sm-brand__edition">SPATIAL STUDIO <b>V1.2</b></span>
      </div>
      <label class="sm-name">
        <span>项目 / PROJECT</span>
        <input data-model-project-name type="text" maxlength="64" autocomplete="off" spellcheck="false" aria-label="项目名称">
      </label>
    </div>

    <div class="sm-bar__tools" role="toolbar" aria-label="编辑工具">
      <div class="sm-seg sm-seg--tools" role="group" aria-label="变换工具">
        ${['select', 'translate', 'rotate'].map((tool) => `<button type="button" data-model-tool="${tool}" title="${TOOL_NAMES[tool]}工具${tool === 'select' ? ' (V)' : tool === 'translate' ? ' (G)' : ' (R)'}" aria-pressed="false">${TOOL_ICONS[tool]}<span>${TOOL_NAMES[tool]}</span></button>`).join('')}
      </div>
      <div class="sm-bar__ops" role="group" aria-label="对象操作">
        <button type="button" class="sm-icon-btn" data-model-action="undo" title="撤销 (Ctrl/⌘+Z)" aria-label="撤销" disabled>${ACTION_ICONS.undo}</button>
        <button type="button" class="sm-icon-btn" data-model-action="redo" title="重做 (Ctrl/⌘+Shift+Z)" aria-label="重做" disabled>${ACTION_ICONS.redo}</button>
        <i class="sm-rule" aria-hidden="true"></i>
        <button type="button" class="sm-icon-btn" data-model-action="duplicate" title="复制所选 (Ctrl/⌘+D)" aria-label="复制所选" disabled>${ACTION_ICONS.duplicate}</button>
        <button type="button" class="sm-icon-btn sm-icon-btn--danger" data-model-action="delete" title="删除所选 (Delete)" aria-label="删除所选" disabled>${ACTION_ICONS.delete}</button>
      </div>
    </div>

    <div class="sm-seg sm-seg--views" role="group" aria-label="视图切换">${viewButtons}</div>

    <div class="sm-bar__file" role="group" aria-label="项目与导出">
      <button type="button" class="sm-action" data-model-action="save" title="保存到此浏览器本地存储 (Ctrl/⌘+S)">保存</button>
      <button type="button" class="sm-action" data-model-action="export-json" title="导出可再次导入的 JSON 项目文件">JSON <span aria-hidden="true">↓</span></button>
      <button type="button" class="sm-action sm-action--accent" data-model-action="export-dae" title="导出 COLLADA 1.4.1 几何模型 · 毫米 · Z_UP">DAE <span aria-hidden="true">↓</span></button>
      <button type="button" class="sm-action sm-action--immersive" data-model-action="immersive" aria-pressed="false" title="沉浸式全屏工作模式 (Ctrl/⌘+\)">沉浸 <span aria-hidden="true">⛶</span></button>
      <button type="button" class="sm-action sm-action--exit" data-model-exit title="保存并退出建模工作区">退出 <span aria-hidden="true">↗</span></button>
    </div>
  </header>

  <div class="sm-main">
    <aside class="sm-left" aria-label="构件与对象树">
      <section class="sm-panel sm-create">
        <div class="sm-panel__head"><div><span>01</span><h2>创建构件</h2></div><em>PRIMITIVES</em></div>
        <div class="sm-seg sm-seg--mode" role="group" aria-label="工作模式">
          <button type="button" class="is-active" data-model-mode="structure" aria-pressed="true">结构</button>
          <button type="button" data-model-mode="sculpt" aria-pressed="false">塑形</button>
        </div>
        <div class="sm-primitives" role="group" aria-label="创建基础构件">${primitiveButtons}</div>
      </section>

      <section class="sm-panel sm-tree">
        <div class="sm-panel__head"><div><span>02</span><h2>对象树</h2></div><em><b data-model-count>00</b> / ${MODEL_MAX_OBJECTS}</em></div>
        <div class="sm-tree__list" data-model-tree role="listbox" aria-label="场景对象树"></div>
        <div class="sm-tree__empty" data-model-tree-empty>尚无构件<br><span>ADD A PRIMITIVE TO BEGIN</span></div>
      </section>

      <section class="sm-panel sm-scene">
        <div class="sm-panel__head"><div><span>03</span><h2>场景</h2></div><em>SCENE</em></div>
        <div class="sm-scene__actions">
          <button type="button" class="sm-quiet-btn" data-model-action="new">新建空白</button>
          <button type="button" class="sm-quiet-btn" data-model-action="example">框架示例</button>
          <button type="button" class="sm-quiet-btn sm-quiet-btn--wide" data-model-action="import">导入 JSON 项目</button>
        </div>
      </section>
    </aside>

    <section class="sm-stage" aria-label="三维建模视口">
      <div class="sm-viewport" data-model-viewport role="application" aria-label="三维建模视口：左键点选对象，空白拖动环绕，右键平移，滚轮缩放">
        <div class="sm-viewport__tag"><b data-model-view-label>透视</b><em data-model-view-en>PERSPECTIVE</em></div>
        <div class="sm-viewport__modes">
          <div class="sm-seg sm-seg--display" role="group" aria-label="显示模式">
            <button type="button" data-model-display="shaded" aria-pressed="true" title="实体显示">实体</button>
            <button type="button" data-model-display="wire" aria-pressed="false" title="线框显示">线框</button>
            <button type="button" data-model-display="particles" aria-pressed="false" title="建筑粒子显示 · 由真实表面与棱边采样">粒子</button>
          </div>
          <label class="sm-snap" title="网格吸附：平移 100 mm，旋转 15°">
            <input type="checkbox" data-model-snap checked>
            <span class="sm-snap__box" aria-hidden="true"></span>
            <span>吸附 <b>100</b></span>
          </label>
          <button type="button" class="sm-panel-toggle" data-model-action="toggle-left" aria-pressed="false" title="折叠或展开左侧构件与对象树">左栏</button>
          <button type="button" class="sm-panel-toggle" data-model-action="toggle-right" aria-pressed="false" title="折叠或展开右侧构件参数">参数栏</button>
          <button type="button" class="sm-immersive-exit" data-model-action="toggle-immersive" title="退出沉浸模式 (Esc)">退出沉浸 ⤢</button>
        </div>
        <div class="sm-viewport__datum"><span>±0.000</span><em>MM · Z-UP · X→ / Y↑</em></div>
        <div class="sm-viewport__note">概念框架 · 非结构验算</div>
        <div class="sm-empty" data-model-empty hidden>
          <span>EMPTY SCENE / 空白工作区</span>
          <strong>从左侧添加第一个构件</strong>
          <p>或导入 JSON 项目，继续精确建模。</p>
        </div>
        <div class="sm-loading" data-model-loading><i aria-hidden="true"></i><span>INITIALIZING GEOMETRY</span></div>
        <div class="sm-gesture-hud" data-gesture-hud hidden>
          <div class="sm-gesture-hud__bar"><span>GESTURE PREVIEW</span><button type="button" data-gesture-preview-close aria-label="关闭骨架预览小窗">×</button></div>
          <canvas data-gesture-preview width="240" height="180" aria-label="摄像头手势骨架预览"></canvas>
          <div class="sm-gesture-hud__foot"><i aria-hidden="true"></i><span data-gesture-hud-label>等待手部进入画面</span></div>
        </div>
        <div class="sm-guide" data-guide hidden role="dialog" aria-modal="false" aria-label="手势操作教程">
          <header><div><span>GESTURE GUIDE / 手势教程</span><h3>观察与编辑，分开进行</h3></div><button type="button" data-guide-close aria-label="关闭手势教程">×</button></header>
          <ol>
            <li><b>01</b><div><strong>张开手掌 · 食指定位</strong><span>手掌进入摄像头画面，食指指尖在视口中移动，悬停预选构件。</span></div></li>
            <li><b>02</b><div><strong>捏合 · 选择编辑对象</strong><span>观察模式下捏合选中预选构件；再次捏合可取消选择。</span></div></li>
            <li><b>03</b><div><strong>捏合拖动 · 移动构件</strong><span>进入编辑模式后，保持捏合并移动手掌；松开会写入历史并同步参数。</span></div></li>
            <li><b>04</b><div><strong>捏住控制柄 · 改高 / 弯曲 / 扭转</strong><span>结构模式拖顶部 Z 轴改高；塑形模式拖 Z↑ 拉伸柄、X→ 弯曲柄、顶部圆环扭转柄。张手或丢失追踪自动取消。</span></div></li>
          </ol>
          <footer><span>观察：仅预选与选择</span><span>编辑：移动 / Z 轴改高</span><span>Esc 可随时取消</span></footer>
        </div>
      </div>
    </section>

    <aside class="sm-inspector" aria-label="构件参数检查器">
      <div class="sm-inspector__head"><span>04 / INSPECTOR</span><h2>构件参数</h2></div>
      <div class="sm-inspector__empty" data-model-inspector-empty>
        <span>NO SELECTION</span>
        <strong>未选择构件</strong>
        <p>在视口中点选构件，或在对象树中选择，以修改精确尺寸、坐标与旋转。</p>
        <dl>
          <div><dt><kbd>V</kbd> / <kbd>G</kbd> / <kbd>R</kbd></dt><dd>选择 / 移动 / 旋转</dd></div>
          <div><dt><kbd>1</kbd> – <kbd>4</kbd></dt><dd>切换视图</dd></div>
          <div><dt><kbd>F</kbd> / <kbd>Del</kbd></dt><dd>适配全部 / 删除所选</dd></div>
          <div><dt><kbd>Ctrl</kbd> + <kbd>Z</kbd></dt><dd>撤销（Shift 重做）</dd></div>
        </dl>
        <p class="sm-inspector__empty-note">左键拖动空白处环绕 · 右键拖动平移 · 滚轮缩放。选中后的变换手柄优先于相机操作。</p>
      </div>
      <div class="sm-inspector__body" data-model-inspector-body hidden>
        <div class="sm-type"><span data-model-type-zh>—</span><code data-model-type-code>—</code></div>
        <label class="sm-field sm-field--name"><span>名称 <em>NAME</em></span><input data-model-field="name" type="text" maxlength="64" autocomplete="off" spellcheck="false"></label>

        <section class="sm-param">
          <header><h3><i>01</i> 尺寸</h3><span>DIMENSIONS · mm</span></header>
          <div class="sm-grid sm-grid--3">
            <label class="sm-field"><span><b>长</b> W <em>X</em></span><input data-model-field="size.width" type="number" inputmode="decimal" min="1" max="200000" step="10"></label>
            <label class="sm-field"><span><b>宽</b> D <em>Y</em></span><input data-model-field="size.depth" type="number" inputmode="decimal" min="1" max="200000" step="10"></label>
            <label class="sm-field"><span><b>高</b> H <em>Z · 实际</em></span><input data-model-field="size.height" type="number" inputmode="decimal" min="1" max="200000" step="10"></label>
          </div>
        </section>

        <section class="sm-param sm-sculpt-fields" data-model-sculpt-fields hidden>
          <header><h3><i>05</i> 塑形参数</h3><span>SCULPT · RIG</span></header>
          <div class="sm-grid sm-grid--3">
            <label class="sm-field"><span>拉伸 X</span><input data-model-field="deform.stretch.x" type="number" inputmode="decimal" min="0.1" max="4" step="0.05"></label>
            <label class="sm-field"><span>拉伸 Y</span><input data-model-field="deform.stretch.y" type="number" inputmode="decimal" min="0.1" max="4" step="0.05"></label>
            <label class="sm-field"><span>拉伸 Z</span><input data-model-field="deform.stretch.z" type="number" inputmode="decimal" min="0.1" max="4" step="0.05"></label>
          </div>
          <div class="sm-grid sm-grid--2">
            <label class="sm-field"><span>弯曲轴 / BEND AXIS</span><select data-model-field="deform.bend.axis"><option value="x">X · 沿 X 弯曲</option><option value="y">Y · 沿 Y 弯曲</option></select></label>
            <label class="sm-field"><span>弯曲 / BEND °</span><input data-model-field="deform.bend.angle" type="number" inputmode="decimal" min="-75" max="75" step="5"></label>
          </div>
          <div class="sm-grid sm-grid--2">
            <label class="sm-field"><span>扭转 / TWIST °</span><input data-model-field="deform.twist.angle" type="number" inputmode="decimal" min="-180" max="180" step="5"></label>
            <div class="sm-sculpt-note"><b>Z↑ 改高 · X→ 弯曲 · ◯ 扭转</b><span>拖动荧光控制柄，松手写入撤销历史。</span></div>
          </div>
          <button type="button" class="sm-quiet-btn sm-quiet-btn--wide" data-model-action="sculpt-reset">重置塑形 · 保留基础尺寸与底面标高</button>
        </section>

        <section class="sm-param">
          <header><h3><i>02</i> 中心坐标</h3><span>POSITION · mm</span></header>
          <div class="sm-grid sm-grid--3">
            <label class="sm-field"><span><b>X</b> <em>EAST</em></span><input data-model-field="position.x" type="number" inputmode="decimal" step="10"></label>
            <label class="sm-field"><span><b>Y</b> <em>NORTH</em></span><input data-model-field="position.y" type="number" inputmode="decimal" step="10"></label>
            <label class="sm-field"><span><b>Z</b> <em>UP</em></span><input data-model-field="position.z" type="number" inputmode="decimal" step="10"></label>
          </div>
        </section>

        <section class="sm-param">
          <header><h3><i>03</i> 旋转</h3><span>ROTATION · deg · XYZ</span></header>
          <div class="sm-grid sm-grid--3">
            <label class="sm-field"><span><b>RX</b> <em>ROLL</em></span><input data-model-field="rotation.x" type="number" inputmode="decimal" min="-360" max="360" step="5"></label>
            <label class="sm-field"><span><b>RY</b> <em>PITCH</em></span><input data-model-field="rotation.y" type="number" inputmode="decimal" min="-360" max="360" step="5"></label>
            <label class="sm-field"><span><b>RZ</b> <em>YAW</em></span><input data-model-field="rotation.z" type="number" inputmode="decimal" min="-360" max="360" step="5"></label>
          </div>
        </section>

        <section class="sm-param">
          <header><h3><i>04</i> 表面材质</h3><span>FINISH</span></header>
          <div class="sm-swatches" role="group" aria-label="表面颜色">${swatches}
            <span class="sm-color-readout" title="当前颜色"><i data-model-color-chip></i><code data-model-color-hex>—</code></span>
          </div>
        </section>

        <div class="sm-inspector__actions">
          <button type="button" class="sm-quiet-btn" data-model-action="duplicate">复制构件</button>
          <button type="button" class="sm-quiet-btn sm-quiet-btn--danger" data-model-action="delete">删除构件</button>
        </div>
      </div>
    </aside>
  </div>

  <section class="sm-console" aria-label="手势、语音与文字精确命令">
    <div class="sm-console__gesture">
      <button type="button" class="sm-cmd-btn" data-gesture-toggle aria-pressed="false" title="开关摄像头手势（默认关闭，按需加载现有识别模块）"><i aria-hidden="true"></i><span>手势 关</span></button>
      <button type="button" class="sm-cmd-btn sm-cmd-btn--quiet" data-gesture-edit aria-pressed="false" disabled title="明确切换观察/编辑模式">观察</button>
      <button type="button" class="sm-cmd-btn sm-cmd-btn--quiet" data-gesture-guide>教程</button>
      <button type="button" class="sm-cmd-btn sm-cmd-btn--quiet" data-gesture-preview-toggle>预览</button>
      <span class="sm-console__readout" data-gesture-readout>摄像头关闭</span>
    </div>
    <form class="sm-console__command" data-command-form autocomplete="off">
      <button type="button" class="sm-cmd-btn sm-cmd-btn--voice" data-voice-toggle aria-pressed="false" title="开关语音识别（中文 / 本地命令解析）">语音</button>
      <label class="sm-command-field">
        <span>命令</span>
        <input data-command-input type="text" maxlength="160" spellcheck="false" placeholder="创建 墙 长4000 高2800 厚200 · 选中 高度改为3米 · 切换到粒子视图" aria-label="文字命令输入">
      </label>
      <button type="submit" class="sm-cmd-btn" data-command-submit>解析</button>
      <span class="sm-command-result" data-command-result role="status" aria-live="polite">文字命令备用 · 也可以点击「语音」说话</span>
      <span class="sm-command-confirm" data-command-confirm-wrap hidden>
        <button type="button" class="sm-cmd-btn sm-cmd-btn--confirm" data-command-confirm>确认 ↵</button>
        <button type="button" class="sm-cmd-btn sm-cmd-btn--quiet" data-command-cancel>取消 Esc</button>
      </span>
    </form>
  </section>

  <footer class="sm-foot">
    <div class="sm-status" data-model-status-wrap data-tone="idle"><i aria-hidden="true"></i><span data-model-status role="status" aria-live="polite">就绪</span></div>
    <div class="sm-hint" data-model-hint></div>
    <div class="sm-foot__meta"><span><b>MM</b></span><span>Z-UP</span><span data-model-snap-meta>SNAP 100</span><span data-model-saved>本地未保存</span></div>
  </footer>
  <div class="sm-toast" data-model-toast role="status" aria-live="polite" hidden></div>
  <input type="file" data-model-import accept=".json,application/json" hidden>
  <video data-gesture-video playsinline muted hidden aria-hidden="true"></video>
  `;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function formatNumber(value, digits = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  const factor = 10 ** digits;
  return String(Math.round(n * factor) / factor);
}

function formatTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function fileStamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
}

function fileBaseName(name) {
  const slug = String(name || '').trim().replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `hjform-${slug || 'spatial'}-${fileStamp()}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function createModelWorkspace(root) {
  root.innerHTML = buildTemplate();
  root.hidden = false;

  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => Array.from(root.querySelectorAll(selector));
  const ui = {
    viewport: $('[data-model-viewport]'),
    projectName: $('[data-model-project-name]'),
    viewLabel: $('[data-model-view-label]'),
    viewEn: $('[data-model-view-en]'),
    tree: $('[data-model-tree]'),
    treeEmpty: $('[data-model-tree-empty]'),
    count: $('[data-model-count]'),
    loading: $('[data-model-loading]'),
    empty: $('[data-model-empty]'),
    inspectorEmpty: $('[data-model-inspector-empty]'),
    inspectorBody: $('[data-model-inspector-body]'),
    typeZh: $('[data-model-type-zh]'),
    typeCode: $('[data-model-type-code]'),
    colorChip: $('[data-model-color-chip]'),
    colorHex: $('[data-model-color-hex]'),
    colorInputs: $$('[data-model-field="color"]'),
    statusWrap: $('[data-model-status-wrap]'),
    status: $('[data-model-status]'),
    hint: $('[data-model-hint]'),
    snapMeta: $('[data-model-snap-meta]'),
    saved: $('[data-model-saved]'),
    snapToggle: $('[data-model-snap]'),
    importInput: $('[data-model-import]'),
    toast: $('[data-model-toast]'),
    tools: $$('[data-model-tool]'),
    viewButtons: $$('[data-model-view]'),
    displayButtons: $$('[data-model-display]'),
    actionButtons: $$('[data-model-action]'),
    fields: new Map($$('[data-model-field]').map((input) => [input.dataset.modelField, input])),
    swatches: $$('[data-model-color]'),
    leftPanel: $('.sm-left'),
    rightPanel: $('.sm-inspector'),
    immersiveBtn: $('[data-model-action="immersive"]'),
    gestureToggle: $('[data-gesture-toggle]'),
    gestureEditBtn: $('[data-gesture-edit]'),
    gestureGuideBtn: $('[data-gesture-guide]'),
    gesturePreviewBtn: $('[data-gesture-preview-toggle]'),
    gestureReadout: $('[data-gesture-readout]'),
    gestureHud: $('[data-gesture-hud]'),
    gesturePreview: $('[data-gesture-preview]'),
    gestureHudLabel: $('[data-gesture-hud-label]'),
    gestureVideo: $('[data-gesture-video]'),
    sculptFields: $('[data-model-sculpt-fields]'),
    modeButtons: $$('[data-model-mode]'),
    primitiveButtons: $$('[data-model-add]'),
    guide: $('[data-guide]'),
    guideClose: $('[data-guide-close]'),
    guideOpened: false,
    commandForm: $('[data-command-form]'),
    commandInput: $('[data-command-input]'),
    commandResult: $('[data-command-result]'),
    commandConfirmWrap: $('[data-command-confirm-wrap]'),
    commandConfirm: $('[data-command-confirm]'),
    commandCancel: $('[data-command-cancel]'),
    voiceToggle: $('[data-voice-toggle]')
  };

  function stateInit() {
    const initial = loadInitial();
    return {
      project: initial.project,
      selectedId: null,
      tool: 'select',
      view: 'persp',
      display: 'shaded',
      snap: true,
      mode: '',
      isDragging: false,
      leftCollapsed: false,
      rightCollapsed: false,
      immersive: false,
      gestureActive: false,
      gestureEdit: false,
      gesturePreview: true,
      hoverId: null,
      voiceListening: false,
      createdAt: new Date().toISOString(),
      savedAt: initial.savedAt || null,
      saveError: false,
      loadWarning: initial.warning || '',
      viewLabel: null,
      viewEn: null
    };
  }

  function safeLocalGet() {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      return null;
    }
  }

  function loadInitial() {
    const text = safeLocalGet();
    if (text) {
      try {
        const raw = JSON.parse(text);
        const project = normalizeProject(raw);
        const saved = raw && raw.savedAt ? new Date(raw.savedAt) : null;
        return { project, savedAt: saved && !Number.isNaN(saved.getTime()) ? saved : null, warning: '' };
      } catch (err) {
        console.warn('[ SPATIAL STUDIO ] 本地项目无法读取，已回退到示例', err);
        return { project: createExampleProject(), savedAt: null, warning: '本地存档无效，已载入框架示例' };
      }
    }
    return { project: createExampleProject(), savedAt: null, warning: '' };
  }

  const state = stateInit();
  state.viewLabel = ui.viewLabel;
  state.viewEn = ui.viewEn;
  const history = createHistory(HISTORY_LIMIT);
  history.reset(state.project);

  const abort = new AbortController();
  const signal = abort.signal;
  let three = null;
  let resizeObserver = null;
  let rafId = 0;
  let saveTimer = 0;
  let toastTimer = 0;
  let saveQueued = false;
  let dragBase = null;
  let dragId = null;
  let pointerStart = null;
  let orthoHalfBase = 1;
  const records = new Map();
  const geometryCache = new Map();
  const materialCache = new Map();
  const particleGeometryCache = new Map();
  let gesture = null;
  let GestureControllerClass = null;
  let gestureLoadToken = 0;
  let gestureTracker = new PinchTracker();
  let gestureSession = null;
  let sculptSession = null;
  let gestureLastLandmarkAt = 0;
  let gesturePreviewRaf = 0;
  let gestureLastPreviewFrame = 0;
  let voice = null;
  let VoiceControllerClass = null;
  let voiceLoadToken = 0;
  let pendingCommand = null;
  let commandSequence = 0;
  let immersiveRestore = null;
  let particleAnimationSeconds = 0;
  let particleLastFrame = 0;
  let toastHideTimer = 0;

  /* ---------------------------------------------------------------------- */
  /* Feedback & persistence                                                  */
  /* ---------------------------------------------------------------------- */

  function setStatus(text, tone = 'ok') {
    ui.status.textContent = text;
    ui.statusWrap.dataset.tone = tone;
  }

  function showToast(text, tone = 'ok') {
    if (!ui.toast) return;
    ui.toast.textContent = text;
    ui.toast.dataset.tone = tone;
    ui.toast.hidden = false;
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastHideTimer);
    toastTimer = window.setTimeout(() => {
      if (ui.toast) ui.toast.hidden = true;
    }, 2400);
  }

  function failed(message) {
    setStatus(message, 'error');
    showToast(message, 'error');
  }

  function updateSavedUI() {
    if (!ui.saved) return;
    if (state.saveError) {
      ui.saved.textContent = '本地保存不可用';
      return;
    }
    ui.saved.textContent = state.savedAt ? `本地已保存 ${formatTime(state.savedAt)}` : '本地未保存';
  }

  function saveLocal({ quiet = false } = {}) {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
    saveQueued = false;
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeProject(state.project));
      state.savedAt = new Date();
      state.saveError = false;
      updateSavedUI();
      if (!quiet) {
        setStatus('项目已保存到此浏览器 · 刷新后自动恢复', 'ok');
        showToast('本地已保存');
      }
      return true;
    } catch (err) {
      state.saveError = true;
      updateSavedUI();
      setStatus('本地保存失败：浏览器存储不可用或空间不足', 'error');
      if (!quiet) showToast('本地保存失败 · 请导出 JSON 备份', 'error');
      return false;
    }
  }

  function queueSave() {
    window.clearTimeout(saveTimer);
    saveQueued = true;
    saveTimer = window.setTimeout(() => saveLocal({ quiet: true }), SAVE_DEBOUNCE);
  }

  function pushHistory() {
    const added = history.push(state.project);
    updateHistoryUi();
    if (added) queueSave();
    return added;
  }

  /* ---------------------------------------------------------------------- */
  /* WebGL viewport                                                           */
  /* ---------------------------------------------------------------------- */

  function geometryKey(object) {
    const base = `${object.type}|${formatNumber(object.size.width)}|${formatNumber(object.size.depth)}|${formatNumber(object.size.height)}`;
    return isSculptType(object.type) ? `${base}|${JSON.stringify(normalizeDeform(object.deform))}` : base;
  }

  function acquireGeometry(object) {
    const key = geometryKey(object);
    let entry = geometryCache.get(key);
    if (!entry) {
      const local = buildLocalGeometry(object);
      entry = {
        geometry: local.geometry,
        edges: local.edges,
        refs: 0
      };
      geometryCache.set(key, entry);
    }
    entry.refs += 1;
    return { key, geometry: entry.geometry, edges: entry.edges };
  }

  function buildLocalGeometry(object) {
    // Same pure mesh generator as the COLLADA exporter: one geometry contract.
    const buffers = buildLocalMesh(object.type, object.size, object.deform);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normals, 3));
    geometry.setIndex(buffers.indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    // 8° keeps every 32-side cylinder silhouette visible; box edges are 90°.
    const edges = isSculptType(object.type) ? new THREE.WireframeGeometry(geometry) : new THREE.EdgesGeometry(geometry, 8);
    return { geometry, edges };
  }

  function releaseGeometry(key) {
    const entry = geometryCache.get(key);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs <= 0) {
      entry.geometry.dispose();
      entry.edges.dispose();
      geometryCache.delete(key);
    }
  }

  function meshMaterial(color, selected, hovered = false) {
    const stateKey = selected ? 'sel' : hovered ? 'hover' : 'base';
    const key = `${color}|${stateKey}`;
    let material = materialCache.get(key);
    if (!material) {
      const base = new THREE.Color(color);
      material = new THREE.MeshStandardMaterial({
        color: selected || hovered ? base.clone().lerp(new THREE.Color(ACCENT), selected ? 0.23 : 0.13) : base,
        roughness: 0.6,
        metalness: 0.14,
        emissive: selected || hovered ? new THREE.Color(ACCENT) : new THREE.Color(0x000000),
        emissiveIntensity: selected ? 0.2 : hovered ? 0.09 : 0
      });
      materialCache.set(key, material);
    }
    return material;
  }

  function edgeMaterial(selected, wire, hovered = false) {
    const key = `edge|${selected ? 'sel' : hovered ? 'hover' : 'base'}|${wire ? 'wire' : 'solid'}`;
    let material = materialCache.get(key);
    if (!material) {
      const color = selected || hovered ? ACCENT : wire ? '#C8D2D6' : '#111619';
      material = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: selected ? 0.98 : hovered ? 0.9 : wire ? 0.78 : 0.42,
        depthWrite: false
      });
      materialCache.set(key, material);
    }
    return material;
  }

  function particleMaterial(color, accented) {
    const key = `particle|${color}|${accented ? 'accent' : 'base'}`;
    let material = materialCache.get(key);
    if (!material) {
      material = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: particleAnimationSeconds },
          uDrift: { value: 24 },
          uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
          uColor: { value: new THREE.Color(color) },
          uAccent: { value: new THREE.Color(ACCENT) },
          uSelected: { value: accented ? 1 : 0 }
        },
        vertexShader: `
          attribute vec3 aDir;
          attribute float aPhase;
          uniform float uTime;
          uniform float uDrift;
          uniform float uDpr;
          uniform float uSelected;
          varying float vPulse;
          void main() {
            float wave = sin(uTime * 1.1 + aPhase) + 0.34 * sin(uTime * 0.37 + aPhase * 1.7);
            vec3 lifted = position + aDir * (uDrift * wave);
            vPulse = 0.5 + 0.5 * sin(uTime * 1.22 + aPhase * 2.13);
            vec4 mv = modelViewMatrix * vec4(lifted, 1.0);
            gl_Position = projectionMatrix * mv;
            float accentBoost = step(0.5, uSelected);
            gl_PointSize = mix(2.15, 3.0, accentBoost) * uDpr * (0.84 + 0.22 * vPulse);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform vec3 uAccent;
          uniform float uSelected;
          varying float vPulse;
          void main() {
            vec2 c = gl_PointCoord - vec2(0.5);
            float radius = length(c);
            if (radius > 0.5) discard;
            float edge = smoothstep(0.5, 0.16, radius);
            vec3 cold = mix(uColor, vec3(0.76, 0.82, 0.84), 0.22);
            vec3 col = mix(cold, uAccent, uSelected);
            float alpha = mix(0.46 + 0.28 * vPulse, 0.97, step(0.5, uSelected));
            gl_FragColor = vec4(col, edge * alpha);
            #include <colorspace_fragment>
          }
        `,
        transparent: true,
        depthWrite: false,
        toneMapped: false
      });
      material.userData.particle = true;
      materialCache.set(key, material);
    }
    return material;
  }

  function acquireParticleGeometry(object) {
    const key = geometryKey(object);
    let entry = particleGeometryCache.get(key);
    if (!entry) {
      const cloud = sampleParticleCloud(object);
      const positions = new Float32Array(cloud.count * 3);
      const directions = new Float32Array(cloud.count * 3);
      for (let i = 0; i < cloud.count; i += 1) {
        const j = i * 3;
        // S: engineering local (x, y, z) -> Three local (x, z, -y).
        positions[j] = cloud.positions[j];
        positions[j + 1] = cloud.positions[j + 2];
        positions[j + 2] = -cloud.positions[j + 1];
        directions[j] = cloud.directions[j];
        directions[j + 1] = cloud.directions[j + 2];
        directions[j + 2] = -cloud.directions[j + 1];
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aDir', new THREE.BufferAttribute(directions, 3));
      geometry.setAttribute('aPhase', new THREE.BufferAttribute(cloud.phases, 1));
      geometry.computeBoundingSphere();
      entry = { geometry, drift: cloud.drift, count: cloud.count, refs: 0 };
      particleGeometryCache.set(key, entry);
    }
    entry.refs += 1;
    return { key, ...entry };
  }

  function releaseParticleGeometry(key) {
    const entry = particleGeometryCache.get(key);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs <= 0) {
      entry.geometry.dispose();
      particleGeometryCache.delete(key);
    }
  }

  function removeRecordParticles(record) {
    if (!record || !record.points) return;
    if (record.points.parent) record.points.parent.remove(record.points);
    if (record.particleKey) releaseParticleGeometry(record.particleKey);
    record.points = null;
    record.particleKey = null;
    record.particleDrift = 0;
  }

  function ensureParticles(record, object) {
    if (!three) return;
    const key = geometryKey(object);
    if (record.points && record.particleKey === key) return;
    removeRecordParticles(record);
    const acquired = acquireParticleGeometry(object);
    const points = new THREE.Points(acquired.geometry, particleMaterial(object.color, object.id === state.selectedId || object.id === state.hoverId));
    points.name = `particles:${object.id}`;
    points.frustumCulled = true;
    points.renderOrder = 4;
    points.visible = false;
    record.group.add(points);
    record.points = points;
    record.particleKey = acquired.key;
    record.particleDrift = acquired.drift;
  }

  function particleDpr() {
    return three ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  }

  function gestureHandleVisible(record, objectId) {
    return !!three && Object.prototype.hasOwnProperty.call(record, 'handle') &&
      state.mode === 'structure' && state.gestureActive && state.gestureEdit && state.tool === 'select' &&
      state.selectedId === objectId && !state.isDragging && !gestureSession && !sculptSession;
  }

  function updateGestureHandle(record, object) {
    if (!record.handle) return;
    // S maps engineering local +Z to Three local +Y, so the handle rises vertically.
    record.handle.position.set(0, object.size.height / 2, 0);
    record.handle.visible = gestureHandleVisible(record, object.id);
  }

  function sculptRigVisible(object) {
    return !!three && state.mode === 'sculpt' && isSculptType(object.type) &&
      state.selectedId === object.id && state.tool === 'select' && !state.isDragging &&
      !gestureSession && (!sculptSession || sculptSession.id === object.id) &&
      (!state.gestureActive || state.gestureEdit);
  }

  function updateSculptRig(record, object) {
    if (!record.sculptRig) return;
    const rig = record.sculptRig;
    rig.group.visible = sculptRigVisible(object);
    if (!rig.group.visible) return;
    const bounds = sculptBounds(object.type, object.size, object.deform);
    const { width: w, depth: d, height: h } = bounds.size;
    const center = bounds.center;
    const pad = Math.max(220, Math.min(760, Math.max(w, d, h) * 0.16));
    const g = rig.grips;
    // Engineering local (x, y, z) -> Three local (x, z, -y). Place every grip
    // against the deformed bounding box so handles stay visible and meaningful
    // after stretching, bending or twisting.
    const cx = center.x, cz = center.z, cy = -center.y;
    const setSegment = (line, ax, ay, az, bx, by, bz) => {
      const positions = line.geometry.attributes.position;
      positions.setXYZ(0, ax, ay, az);
      positions.setXYZ(1, bx, by, bz);
      positions.needsUpdate = true;
    };
    g.stretch.position.set(cx, bounds.max.z + pad, cy);
    setSegment(g.stretchLine, cx, bounds.max.z, cy, g.stretch.position.x, g.stretch.position.y, g.stretch.position.z);
    const axis = object.deform && object.deform.bend && object.deform.bend.axis === 'y' ? 'y' : 'x';
    g.bend.position.set(axis === 'x' ? bounds.max.x + pad : cx, cz, axis === 'y' ? -(bounds.max.y + pad) : cy);
    setSegment(
      g.bendLine,
      axis === 'x' ? bounds.max.x : cx, cz, axis === 'y' ? -bounds.max.y : cy,
      g.bend.position.x, g.bend.position.y, g.bend.position.z
    );
    g.twistRing.position.set(cx, bounds.max.z + pad * 0.58, cy);
    const radius = Math.max(w, d) * 0.38 + pad * 0.12;
    g.twistRing.scale.setScalar(radius);
    g.twist.position.set(cx + radius, g.twistRing.position.y, cy);
    g.stretch.scale.setScalar(1.7);
    g.bend.scale.setScalar(1.7);
    g.twist.scale.setScalar(1.7);
    rig.axis = axis;
  }

  function applyTransform(group, object) {
    const r = rotationMatrix(object.rotation);
    const p = object.position;
    // Three.js is Y-up. Mesh-local axes stay (width, depth, height), so the
    // world rotation is S·R with S: (x, y, z)eng -> (x, z, -y)three.
    const matrix = new THREE.Matrix4().set(
      r[0][0], r[0][1], r[0][2], p.x,
      r[2][0], r[2][1], r[2][2], p.z,
      -r[1][0], -r[1][1], -r[1][2], -p.y,
      0, 0, 0, 1
    );
    group.position.set(p.x, p.z, -p.y);
    group.quaternion.setFromRotationMatrix(matrix);
    group.scale.set(1, 1, 1);
    group.updateMatrixWorld(true);
  }

  function engineeringFromGroup(group) {
    const position = {
      x: Math.round(group.position.x * 10000) / 10000,
      y: Math.round(-group.position.z * 10000) / 10000,
      z: Math.round(group.position.y * 10000) / 10000
    };
    const m = new THREE.Matrix4().makeRotationFromQuaternion(group.quaternion);
    const e = m.elements;
    // Invert S·R: engineering row 0 = Q row 0, row 1 = -Q row 2, row 2 = Q row 1.
    const r = [
      [e[0], e[4], e[8]],
      [-e[2], -e[6], -e[10]],
      [e[1], e[5], e[9]]
    ];
    return { position, rotation: rotationFromMatrix(r) };
  }

  function updateRecordLook(record, object) {
    const selected = object.id === state.selectedId;
    const hovered = !selected && object.id === state.hoverId;
    const wire = state.display === 'wire';
    const particles = state.display === 'particles';
    record.mesh.visible = !wire && !particles;
    record.mesh.material = meshMaterial(object.color, selected, hovered);
    record.mesh.castShadow = true;
    record.mesh.receiveShadow = true;
    record.edges.visible = !particles && (!isSculptType(object.type) || wire);
    record.edges.material = edgeMaterial(selected, wire, hovered);
    record.edges.renderOrder = 2;
    if (particles) ensureParticles(record, object);
    if (record.points) {
      record.points.visible = particles;
      record.points.material = particleMaterial(object.color, selected || hovered);
      record.points.material.uniforms.uDrift.value = record.particleDrift || 24;
    }
    updateGestureHandle(record, object);
    updateSculptRig(record, object);
  }

  function removeRecord(id) {
    const record = records.get(id);
    if (!record) return;
    if (three && three.transform.object === record.group) three.transform.detach();
    if (three && three.scene) three.scene.remove(record.group);
    removeRecordParticles(record);
    if (record.handle) record.group.remove(record.handle);
    if (record.sculptRig) {
      for (const key of ['stretchLine', 'bendLine', 'twistRing']) {
        const line = record.sculptRig.grips[key];
        if (line) line.geometry.dispose();
      }
      record.group.remove(record.sculptRig.group);
    }
    record.group.remove(record.mesh, record.edges);
    releaseGeometry(record.key);
    records.delete(id);
  }

  function syncSceneObjects() {
    if (!three) return;
    const wanted = new Set(state.project.objects.map((object) => object.id));
    for (const id of Array.from(records.keys())) {
      if (!wanted.has(id)) removeRecord(id);
    }
    for (const object of state.project.objects) {
      const key = geometryKey(object);
      let record = records.get(object.id);
      if (!record) {
        const acquired = acquireGeometry(object);
        const group = new THREE.Group();
        group.name = `object:${object.id}`;
        const mesh = new THREE.Mesh(acquired.geometry, meshMaterial(object.color, false));
        mesh.userData.objectId = object.id;
        mesh.name = `mesh:${object.id}`;
        const edges = new THREE.LineSegments(acquired.edges, edgeMaterial(false, state.display === 'wire'));
        edges.name = `edges:${object.id}`;
        group.add(mesh, edges);
        const handle = three.createGestureHandle(object.id);
        group.add(handle);
        const sculptRig = three.createSculptRig(object.id);
        group.add(sculptRig.group);
        three.scene.add(group);
        record = { key: acquired.key, group, mesh, edges, handle, sculptRig, points: null, particleKey: null, particleDrift: 0 };
        records.set(object.id, record);
      } else if (record.key !== key) {
        removeRecordParticles(record);
        const acquired = acquireGeometry(object);
        const oldKey = record.key;
        record.mesh.geometry = acquired.geometry;
        record.edges.geometry = acquired.edges;
        record.key = acquired.key;
        releaseGeometry(oldKey);
      }
      applyTransform(record.group, object);
      updateRecordLook(record, object);
    }
    updateHoverVisuals();
    updateTransformAttachment();
  }

  function updateSelectionVisuals() {
    for (const object of state.project.objects) {
      const record = records.get(object.id);
      if (record) updateRecordLook(record, object);
    }
    updateTransformAttachment();
  }

  function updateTransformAttachment() {
    if (!three) return;
    const { transform } = three;
    const record = state.selectedId ? records.get(state.selectedId) : null;
    if (!record || state.tool === 'select' || state.gestureEdit) {
      if (transform.object) transform.detach();
      return;
    }
    transform.setMode(state.tool === 'rotate' ? 'rotate' : 'translate');
    transform.setSpace('world');
    transform.setTranslationSnap(state.snap ? SNAP_MM : null);
    transform.setRotationSnap(state.snap ? THREE.MathUtils.degToRad(ROTATION_SNAP_DEG) : null);
    if (transform.object !== record.group) transform.attach(record.group);
  }

  function activeCamera() {
    return state.view === 'persp' ? three.persp : three.ortho;
  }

  function activeOrbit() {
    return state.view === 'persp' ? three.perspControls : three.orthoControls;
  }

  function applyOrthoFrustum() {
    if (!three) return;
    const cam = three.ortho;
    const aspect = cam.aspect || 1;
    const halfH = orthoHalfBase / Math.min(1, aspect);
    cam.left = -halfH * aspect;
    cam.right = halfH * aspect;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.updateProjectionMatrix();
  }

  function resizeViewport() {
    if (!three) return;
    const w = Math.max(1, ui.viewport.clientWidth);
    const h = Math.max(1, ui.viewport.clientHeight);
    three.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    three.renderer.setSize(w, h, false);
    three.persp.aspect = w / h;
    three.persp.updateProjectionMatrix();
    three.ortho.aspect = w / h;
    applyOrthoFrustum();
    if (three) {
      const dpr = particleDpr();
      for (const material of materialCache.values()) {
        if (material.userData.particle) material.uniforms.uDpr.value = dpr;
      }
    }
    requestRender();
  }

  function requestRender() {
    if (!three || rafId) return;
    rafId = window.requestAnimationFrame((now) => {
      rafId = 0;
      if (!three) return;
      const particles = state.display === 'particles';
      if (particles) {
        particleAnimationSeconds = (Number.isFinite(now) ? now : performance.now()) / 1000;
        const dpr = particleDpr();
        for (const material of materialCache.values()) {
          if (!material.userData.particle) continue;
          material.uniforms.uTime.value = particleAnimationSeconds;
          material.uniforms.uDpr.value = dpr;
        }
      }
      three.renderer.render(three.scene, activeCamera());
      if (particles) requestRender();
    });
  }

  function fitView() {
    if (!three) return;
    const bounds = getSceneBounds(state.project.objects);
    let center = { x: 0, y: 0, z: 0 };
    let radius = 4500;
    if (bounds) {
      center = bounds.center;
      radius = Math.max(600, 0.5 * Math.hypot(bounds.size.width, bounds.size.depth, bounds.size.height) * 1.07);
    }
    const target = new THREE.Vector3(center.x, center.z, -center.y);
    if (state.view === 'persp') {
      const cam = three.persp;
      const aspect = cam.aspect || 1;
      const vfov = THREE.MathUtils.degToRad(cam.fov);
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
      const fov = Math.min(vfov, hfov);
      const distance = (radius / Math.sin(fov / 2)) * 1.1;
      // Engineering +X, -Y and +Z form the three-quarter view.
      const dir = new THREE.Vector3(1, 0.95, 1.35).normalize();
      cam.position.copy(target).addScaledVector(dir, distance);
      cam.up.set(0, 1, 0);
      cam.near = Math.max(10, distance / 1000);
      cam.far = Math.max(250000, distance * 80);
      cam.lookAt(target);
      cam.updateProjectionMatrix();
      three.perspControls.target.copy(target);
      three.perspControls.update();
    } else {
      const cam = three.ortho;
      const dist = radius * 5 + 10000;
      if (state.view === 'top') {
        cam.position.copy(target).add(new THREE.Vector3(0, dist, 0));
        cam.up.set(0, 0, -1);
      } else if (state.view === 'front') {
        cam.position.copy(target).add(new THREE.Vector3(0, 0, dist));
        cam.up.set(0, 1, 0);
      } else {
        cam.position.copy(target).add(new THREE.Vector3(dist, 0, 0));
        cam.up.set(0, 1, 0);
      }
      cam.near = 10;
      cam.far = dist + radius * 8 + 30000;
      cam.zoom = 1;
      cam.lookAt(target);
      orthoHalfBase = radius * 1.12;
      applyOrthoFrustum();
      three.orthoControls.target.copy(target);
      three.orthoControls.update();
    }
    requestRender();
  }

  function configureControlsForView() {
    if (!three) return;
    const persp = state.view === 'persp';
    three.perspControls.enabled = persp;
    three.orthoControls.enabled = !persp;
    // In orthographic elevations there is no orbit: drag pans in screen space.
    three.orthoControls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    three.orthoControls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    three.perspControls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    three.perspControls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    three.transform.camera = activeCamera();
    updateTransformAttachment();
  }

  function setView(view) {
    if (!(view in VIEW_NAMES) || state.isDragging) return;
    abortGestureInteraction('视图切换');
    state.view = view;
    for (const node of ui.viewButtons) {
      const active = node.dataset.modelView === view;
      node.classList.toggle('is-active', active);
      node.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const names = VIEW_NAMES[view];
    if (state.viewLabel) state.viewLabel.textContent = names.zh;
    if (state.viewEn) state.viewEn.textContent = names.en;
    configureControlsForView();
    fitView();
    updateHint();
    setStatus(`视图 · ${names.zh}（${names.en}）`, 'ok');
  }

  function setDisplay(mode) {
    abortGestureInteraction('显示模式切换');
    state.display = mode === 'wire' ? 'wire' : mode === 'particles' ? 'particles' : 'shaded';
    for (const node of ui.displayButtons) {
      const active = node.dataset.modelDisplay === state.display;
      node.classList.toggle('is-active', active);
      node.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (three) {
      for (const object of state.project.objects) {
        const record = records.get(object.id);
        if (record) updateRecordLook(record, object);
      }
      requestRender();
    }
    setStatus(state.display === 'wire'
      ? '显示 · 线框（真实网格边线）'
      : state.display === 'particles'
        ? '显示 · 建筑粒子（真实表面与棱边采样，不改变几何）'
        : '显示 · 实体', 'ok');
  }

  function setTool(tool) {
    if (!(tool in TOOL_NAMES) || state.isDragging) return;
    if (state.mode === 'sculpt' && tool !== 'select') setMode('structure');
    if (gestureSession) finishGestureSession(false, '工具切换');
    if (sculptSession) finishSculptSession(false, '工具切换');
    if (state.gestureEdit && tool !== 'select') setGestureEdit(false, { quiet: true });
    state.tool = tool;
    for (const node of ui.tools) {
      const active = node.dataset.modelTool === tool;
      node.classList.toggle('is-active', active);
      node.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    updateTransformAttachment();
    updateHint();
    requestRender();
    if (tool === 'select') setStatus('工具 · 选择构件', 'ok');
    else if (tool === 'translate') setStatus(state.selectedId ? '工具 · 移动 · 拖动 XYZ 手柄' : '工具 · 移动 · 请先选择一个构件', 'ok');
    else setStatus(state.selectedId ? '工具 · 旋转 · 拖动旋转环' : '工具 · 旋转 · 请先选择一个构件', 'ok');
  }

  function updateHint() {
    if (!ui.hint) return;
    if (state.mode === 'sculpt') {
      ui.hint.textContent = state.gestureActive
        ? (state.gestureEdit
          ? '手势塑形 · 捏住 Z↑ 改高 / X→ 弯曲 / ◯ 扭转 · 松手写入历史 · 张手取消'
          : '手势观察 · 食指预选并捏合选择雕塑 · 切到「编辑」后捏住控制柄塑形')
        : '塑形模式 · 选中雕塑后拖动 Z↑ 拉伸柄 / X→ 弯曲柄 / ◯ 扭转柄 · 空白处环绕观察';
      return;
    }
    if (state.gestureActive && state.gestureEdit) {
      ui.hint.textContent = state.display === 'wire'
        ? '手势编辑 · 捏合拖动移动构件 · 捏住 Z 轴控制柄修改高度 · 张手或丢失追踪取消'
        : '手势编辑 · 食指预选并捏合选择 · 捏合拖动移动 · 捏住顶部控制柄沿 Z 轴改高';
      return;
    }
    if (state.gestureActive) {
      ui.hint.textContent = '手势观察 · 食指定位预选，捏合选择构件 · 切换到「编辑」后可拖动移动或改高 · 鼠标仍可用';
      return;
    }
    if (state.view !== 'persp') {
      ui.hint.textContent = `正交视图 · 左键 / 右键拖动平移 · 滚轮缩放${state.tool !== 'select' && state.selectedId ? ' · 拖动手柄编辑' : ''}`;
      return;
    }
    if (state.tool === 'translate' && state.selectedId) {
      ui.hint.textContent = `拖动 XYZ 手柄移动 · 吸附 ${state.snap ? SNAP_MM : 0} mm · 空白拖动环绕 · 右键平移`;
    } else if (state.tool === 'rotate' && state.selectedId) {
      ui.hint.textContent = `拖动旋转环 · 吸附 ${state.snap ? ROTATION_SNAP_DEG : 0}° · 空白拖动环绕 · 右键平移`;
    } else {
      ui.hint.textContent = '左键点选构件 · 拖动空白处环绕 · 右键拖动平移 · 滚轮缩放';
    }
  }

  function disposeViewport() {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (!three) return;
    const t = three;
    three = null;
    try { t.transform.detach(); } catch (err) { /* noop */ }
    try { t.transform.dispose(); } catch (err) { /* noop */ }
    t.perspControls.dispose();
    t.orthoControls.dispose();
    const geometries = new Set();
    const materials = new Set(materialCache.values());
    if (t.handleAssets && typeof t.handleAssets === 'object') {
      for (const asset of Object.values(t.handleAssets)) {
        if (asset && typeof asset.dispose === 'function') {
          if (asset.isBufferGeometry) geometries.add(asset);
          else if (asset.isMaterial) materials.add(asset);
          else asset.dispose();
        }
      }
    }
    t.scene.traverse((node) => {
      if (node.geometry) geometries.add(node.geometry);
      if (Array.isArray(node.material)) {
        for (const material of node.material) materials.add(material);
      } else if (node.material) {
        materials.add(node.material);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    geometryCache.clear();
    particleGeometryCache.clear();
    records.clear();
    materialCache.clear();
    t.renderer.dispose();
    if (t.renderer.forceContextLoss) t.renderer.forceContextLoss();
    if (t.renderer.domElement.parentNode) t.renderer.domElement.parentNode.removeChild(t.renderer.domElement);
    t.scene.clear();
  }

  function initViewport() {
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(new THREE.Color(BG), 1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const canvas = renderer.domElement;
      canvas.className = 'sm-canvas';
      canvas.setAttribute('aria-label', '三维建模视口');
      canvas.tabIndex = -1;
      ui.viewport.appendChild(canvas);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(BG);
      scene.fog = new THREE.Fog(BG, 52000, 150000);

      const gridMinor = new THREE.GridHelper(120000, 120, 0x252d31, 0x252d31);
      gridMinor.position.y = 0.02;
      gridMinor.material.transparent = true;
      gridMinor.material.opacity = 0.78;
      gridMinor.material.depthWrite = false;
      scene.add(gridMinor);
      const gridMajor = new THREE.GridHelper(120000, 24, 0x3c484e, 0x3c484e);
      gridMajor.position.y = 0.04;
      gridMajor.material.transparent = true;
      gridMajor.material.opacity = 0.8;
      gridMajor.material.depthWrite = false;
      scene.add(gridMajor);

      const datum = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-700, 0.8, 0), new THREE.Vector3(700, 0.8, 0),
        new THREE.Vector3(0, 0.8, -700), new THREE.Vector3(0, 0.8, 700)
      ]);
      const datumLines = new THREE.LineSegments(datum, new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.75 }));
      scene.add(datumLines);

      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(120000, 120000),
        new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.4 })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = -0.6;
      shadowPlane.receiveShadow = true;
      scene.add(shadowPlane);

      const hemi = new THREE.HemisphereLight(0xf1f6f7, 0x151b1e, 1.55);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xffffff, 2.35);
      key.position.set(11000, 24000, 15000);
      key.target.position.set(0, 1600, 0);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.camera.left = -16000;
      key.shadow.camera.right = 16000;
      key.shadow.camera.top = 16000;
      key.shadow.camera.bottom = -16000;
      key.shadow.camera.near = 100;
      key.shadow.camera.far = 80000;
      key.shadow.bias = -0.00035;
      key.shadow.normalBias = 16;
      scene.add(key, key.target);
      const fill = new THREE.DirectionalLight(0xbfd7e2, 0.9);
      fill.position.set(-14000, 8000, -9000);
      fill.target.position.set(0, 1600, 0);
      scene.add(fill, fill.target);

      const persp = new THREE.PerspectiveCamera(36, 1, 10, 300000);
      const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 10, 500000);
      ortho.aspect = 1;

      function makeOrbit(camera) {
        const controls = new OrbitControls(camera, canvas);
        controls.enableDamping = false;
        controls.screenSpacePanning = true;
        controls.rotateSpeed = 0.68;
        controls.panSpeed = 0.85;
        controls.zoomSpeed = 0.9;
        controls.minDistance = 100;
        controls.maxDistance = 500000;
        controls.minZoom = 0.03;
        controls.maxZoom = 60;
        controls.enabled = false;
        controls.addEventListener('change', requestRender);
        return controls;
      }
      const perspControls = makeOrbit(persp);
      const orthoControls = makeOrbit(ortho);
      const transform = new TransformControls(persp, canvas);
      transform.setSize(0.86);
      transform.setMode('translate');
      transform.setSpace('world');
      transform.setTranslationSnap(SNAP_MM);
      transform.setRotationSnap(THREE.MathUtils.degToRad(ROTATION_SNAP_DEG));
      transform.addEventListener('change', requestRender);
      transform.addEventListener('dragging-changed', onTransformDragging);
      transform.addEventListener('objectChange', onTransformObjectChange);
      scene.add(transform);

      const handleAssets = {
        shaftGeometry: new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, HANDLE_LENGTH, 0)
        ]),
        gripGeometry: new THREE.OctahedronGeometry(HANDLE_GRIP_RADIUS, 0),
        collarGeometry: new THREE.RingGeometry(46, 62, 28),
        shaftMaterial: new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true, opacity: 0.94, toneMapped: false }),
        gripMaterial: new THREE.MeshBasicMaterial({ color: ACCENT, depthTest: false, transparent: true, opacity: 0.97, toneMapped: false, side: THREE.DoubleSide })
      };
      function createGestureHandle(objectId) {
        const group = new THREE.Group();
        group.name = `handle:${objectId}`;
        group.visible = false;
        const shaft = new THREE.Line(handleAssets.shaftGeometry, handleAssets.shaftMaterial);
        shaft.name = `handle-shaft:${objectId}`;
        shaft.frustumCulled = false;
        shaft.renderOrder = 19;
        const grip = new THREE.Mesh(handleAssets.gripGeometry, handleAssets.gripMaterial);
        grip.name = `handle-grip:${objectId}`;
        grip.position.y = HANDLE_LENGTH;
        grip.frustumCulled = false;
        grip.renderOrder = 20;
        const collar = new THREE.Mesh(handleAssets.collarGeometry, handleAssets.gripMaterial);
        collar.name = `handle-collar:${objectId}`;
        collar.rotation.x = -Math.PI / 2;
        collar.position.y = 4;
        collar.frustumCulled = false;
        collar.renderOrder = 20;
        group.add(shaft, grip, collar);
        return group;
      }

      function createSculptRig(objectId) {
        const rig = new THREE.Group();
        rig.name = `sculpt-rig:${objectId}`;
        rig.visible = false;
        const grips = {};
        const makeGrip = (kind) => {
          const mesh = new THREE.Mesh(handleAssets.gripGeometry, handleAssets.gripMaterial);
          mesh.name = `sculpt-${kind}:${objectId}`;
          mesh.frustumCulled = false;
          mesh.renderOrder = 21;
          rig.add(mesh);
          grips[kind] = mesh;
          return mesh;
        };
        const makeLine = (kind) => {
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
            handleAssets.shaftMaterial
          );
          line.name = `sculpt-${kind}-line:${objectId}`;
          line.frustumCulled = false;
          line.renderOrder = 19;
          rig.add(line);
          grips[`${kind}Line`] = line;
          return line;
        };
        makeLine('stretch'); makeLine('bend');
        makeGrip('stretch'); makeGrip('bend'); makeGrip('twist');
        const twistLine = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(Array.from({ length: 48 }, (_, i) => {
            const a = (i / 48) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
          })),
          handleAssets.shaftMaterial
        );
        twistLine.name = `sculpt-twist-ring:${objectId}`;
        twistLine.frustumCulled = false;
        twistLine.renderOrder = 19;
        rig.add(twistLine);
        grips.twistRing = twistLine;
        return { group: rig, grips };
      }

      three = { renderer, canvas, scene, persp, ortho, perspControls, orthoControls, transform, gridMinor, gridMajor, handleAssets, createGestureHandle, createSculptRig };

      resizeObserver = new ResizeObserver(() => resizeViewport());
      resizeObserver.observe(ui.viewport);
      resizeViewport();
      configureControlsForView();
      syncSceneObjects();
      selectVisualRefresh();
      fitView();
      ui.loading.hidden = true;
      state.loadWarning = state.loadWarning || '';
      return true;
    } catch (err) {
      console.error('[ SPATIAL STUDIO ] WebGL init failed', err);
      three = null;
      ui.loading.hidden = false;
      ui.loading.classList.add('is-error');
      ui.loading.innerHTML = '<i aria-hidden="true"></i><span>WEBGL UNAVAILABLE · 无法创建三维视口</span><small>请启用浏览器 WebGL 或硬件加速后重新进入</small>';
      return false;
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Object sync & transforms                                                */
  /* ---------------------------------------------------------------------- */

  function onTransformDragging(event) {
    if (!three) return;
    const isDragging = !!event.value;
    state.isDragging = isDragging;
    if (isDragging) {
      // Never turn the pointer-up that ends a gizmo drag into a scene pick.
      pointerStart = null;
      dragBase = cloneProject(state.project);
      dragId = state.selectedId;
      three.perspControls.enabled = false;
      three.orthoControls.enabled = false;
      ui.viewport.classList.add('is-dragging');
    } else {
      ui.viewport.classList.remove('is-dragging');
      if (dragId) {
        const finished = dragId;
        const tone = state.tool === 'rotate' ? '旋转' : '移动';
        pushHistory();
        syncSceneObjects();
        updateInspectorValues();
        updateActionStates();
        setStatus(`${tone}完成 · ${objectName(finished)} · 已写入历史`, 'ok');
      }
      dragId = null;
      dragBase = null;
      configureControlsForView();
      updateHint();
      requestRender();
    }
  }

  function onTransformObjectChange() {
    if (!three || !state.isDragging || !dragId) return;
    const record = records.get(dragId);
    if (!record) return;
    const engineering = engineeringFromGroup(record.group);
    const command = state.tool === 'rotate'
      ? { type: 'update', id: dragId, patch: { rotation: engineering.rotation } }
      : { type: 'update', id: dragId, patch: { position: engineering.position } };
    const result = applyModelCommand(state, command);
    if (!result.ok) return;
    state.project = result.project;
    updateInspectorValues();
    const p = engineering.position;
    const r = engineering.rotation;
    if (state.tool === 'rotate') {
      setStatus(`旋转中 · RX ${formatNumber(r.x, 2)}° / RY ${formatNumber(r.y, 2)}° / RZ ${formatNumber(r.z, 2)}°`, 'live');
    } else {
      setStatus(`移动中 · X ${formatNumber(p.x, 1)} / Y ${formatNumber(p.y, 1)} / Z ${formatNumber(p.z, 1)} mm`, 'live');
    }
    requestRender();
  }

  function objectName(id) {
    const object = state.project.objects.find((item) => item.id === id);
    return object ? object.name : '构件';
  }

  function selectVisualRefresh() {
    updateSelectionVisuals();
    renderTree();
    renderInspector();
    updateActionStates();
    updateEmptyState();
  }

  function updateHoverVisuals() {
    if (!three) return;
    for (const object of state.project.objects) {
      const record = records.get(object.id);
      if (record) updateRecordLook(record, object);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Document commands                                                       */
  /* ---------------------------------------------------------------------- */

  function dispatch(command, { record = true, label = '', save = true } = {}) {
    if (record && (gestureSession || sculptSession)) abortGestureInteraction('新的编辑操作');
    const result = applyModelCommand(state, command);
    if (!result.ok) {
      setStatus(result.error || '操作未完成', 'error');
      return result;
    }
    const changed = result.project !== state.project;
    state.project = result.project;
    state.selectedId = result.selectedId;
    if (changed) {
      syncSceneObjects();
      renderTree();
      renderInspector();
      updateHistoryUi();
      updateActionStates();
      updateEmptyState();
      if (record) pushHistory();
      else if (save) queueSave();
    } else {
      selectVisualRefresh();
      updateTransformAttachment();
    }
    if (changed) updateTransformAttachment();
    updateHint();
    requestRender();
    if (label) setStatus(label, 'ok');
    return result;
  }

  function selectObject(id, { quiet = false } = {}) {
    if (state.isDragging) return;
    if (id === state.selectedId) {
      if (!quiet) updateTransformAttachment();
      return;
    }
    const result = dispatch({ type: 'select', id: id || null }, { record: false, label: '' });
    if (!result.ok) return;
    if (!quiet) {
      const selected = currentObject();
      if (state.selectedId) {
        setStatus(state.mode === 'sculpt' && selected && !isSculptType(selected.type)
          ? `已选择结构构件 · ${selected.name} · 切换「结构」模式后可编辑`
          : `已选择 · ${objectName(state.selectedId)}`, 'ok');
      }
      else setStatus('已取消选择', 'idle');
    }
  }

  function placementFromView() {
    if (!three) return { x: 0, y: 0 };
    const target = activeOrbit().target;
    let x = target.x;
    let y = -target.z;
    if (state.snap) {
      x = Math.round(x / SNAP_MM) * SNAP_MM;
      y = Math.round(y / SNAP_MM) * SNAP_MM;
    } else {
      x = Math.round(x);
      y = Math.round(y);
    }
    return { x, y };
  }

  function createPrimitive(type) {
    if (state.isDragging) return;
    const placement = placementFromView();
    const result = dispatch({ type: 'create', primitive: type, placement }, { label: '' });
    if (result.ok) {
      const object = result.result;
      if (isSculptType(object.type)) setMode('sculpt');
      setStatus(`已创建 · ${object.name} · 落地 Z ${formatNumber(object.position.z)} mm，使用移动工具定位`, 'ok');
    }
  }

  function duplicateSelected() {
    if (state.isDragging || !state.selectedId) {
      setStatus('请先选择一个构件', 'idle');
      return;
    }
    const result = dispatch({ type: 'duplicate', id: state.selectedId }, { label: '' });
    if (result.ok) setStatus(`已复制 · ${result.result.name}（X +200 mm）`, 'ok');
  }

  function deleteSelected() {
    if (state.isDragging || !state.selectedId) {
      setStatus('请先选择一个构件', 'idle');
      return;
    }
    const id = state.selectedId;
    const name = objectName(id);
    const result = dispatch({ type: 'delete', id }, { label: '' });
    if (result.ok) {
      dragId = null;
      setStatus(`已删除 · ${name} · GPU 几何引用已释放`, 'ok');
    }
  }

  function replaceProject(project, message) {
    if (state.isDragging) return;
    abortGestureInteraction('场景已切换');
    state.project = cloneProject(project);
    state.selectedId = null;
    dragId = null;
    dragBase = null;
    state.createdAt = new Date().toISOString();
    history.reset(state.project);
    if (three) {
      three.transform.detach();
      syncSceneObjects();
    }
    renderTree();
    renderInspector();
    updateHistoryUi();
    updateActionStates();
    updateEmptyState();
    updateHint();
    renderProjectName();
    if (three) fitView();
    saveLocal({ quiet: true });
    requestRender();
    setStatus(message, 'ok');
    showToast(message);
  }

  function newBlank() {
    const project = createBlankProject();
    replaceProject(project, '已新建空白场景 · 添加构件或导入 JSON');
  }

  function loadExample() {
    replaceProject(createExampleProject(), '已载入建筑框架示例 · 9 个独立可编辑构件');
  }

  function undo() {
    if (state.isDragging) return;
    abortGestureInteraction('撤销');
    const snapshot = history.undo();
    if (!snapshot) {
      setStatus('没有可撤销的操作', 'idle');
      return;
    }
    restoreSnapshot(snapshot, '已撤销');
  }

  function redo() {
    if (state.isDragging) return;
    abortGestureInteraction('重做');
    const snapshot = history.redo();
    if (!snapshot) {
      setStatus('没有可重做的操作', 'idle');
      return;
    }
    restoreSnapshot(snapshot, '已重做');
  }

  function restoreSnapshot(snapshot, label) {
    if (three) three.transform.detach();
    state.project = normalizeProject(snapshot);
    if (!state.project.objects.some((object) => object.id === state.selectedId)) state.selectedId = null;
    if (three) syncSceneObjects();
    renderTree();
    renderInspector();
    updateHistoryUi();
    updateActionStates();
    updateEmptyState();
    updateHint();
    renderProjectName();
    queueSave();
    requestRender();
    setStatus(`${label} · 工程已恢复`, 'ok');
  }

  function renameProjectName(value) {
    const next = renameProject(state.project, value);
    if (next.name === state.project.name) {
      renderProjectName();
      return;
    }
    state.project = next;
    renderProjectName();
    pushHistory();
    updateHistoryUi();
    setStatus(`项目已重命名 · ${next.name}`, 'ok');
  }

  function exportJson() {
    try {
      const text = serializeProject(state.project);
      downloadBlob(new Blob([text], { type: 'application/json;charset=utf-8' }), `${fileBaseName(state.project.name)}.json`);
      setStatus(`JSON 项目已导出 · ${state.project.objects.length} 个对象`, 'ok');
      showToast('JSON 项目已导出');
    } catch (err) {
      failed(`JSON 导出失败：${err.message}`);
    }
  }

  function exportDae() {
    if (!state.project.objects.length) {
      failed('场景为空，无法导出 DAE · 请先添加构件');
      return;
    }
    try {
      const text = exportCollada(state.project, { created: state.createdAt, modified: new Date().toISOString() });
      const triangles = state.project.objects.reduce((sum, object) =>
        sum + buildLocalMesh(object.type, object.size, object.deform).indices.length / 3, 0);
      downloadBlob(new Blob([text], { type: 'model/vnd.collada+xml;charset=utf-8' }), `${fileBaseName(state.project.name)}.dae`);
      setStatus(`DAE 1.4.1 已导出 · ${state.project.objects.length} 个命名节点 / ${triangles} 个三角面 · mm · Z_UP`, 'ok');
      showToast('DAE 几何模型已导出');
    } catch (err) {
      failed(`DAE 导出失败：${err.message}`);
    }
  }

  function importFile(file) {
    if (!file || state.isDragging) return;
    if (file.size > 2000000) {
      failed('导入失败：项目文件超过 2 MB 上限');
      return;
    }
    file.text().then((text) => {
      const project = parseProjectText(text);
      if (state.isDragging) return;
      if (three) three.transform.detach();
      state.project = project;
      state.selectedId = null;
      state.createdAt = new Date().toISOString();
      history.push(state.project);
      if (three) syncSceneObjects();
      renderTree();
      renderInspector();
      renderProjectName();
      updateHistoryUi();
      updateActionStates();
      updateEmptyState();
      updateHint();
      if (three) fitView();
      saveLocal({ quiet: true });
      requestRender();
      setStatus(`已导入 JSON · ${project.objects.length} 个对象 · 可撤销`, 'ok');
      showToast('JSON 项目已导入');
    }).catch((err) => {
      failed(`导入失败：${err.message}`);
    });
  }

  /* ---------------------------------------------------------------------- */
  /* DOM rendering                                                           */
  /* ---------------------------------------------------------------------- */

  function renderProjectName() {
    if (ui.projectName && document.activeElement !== ui.projectName) ui.projectName.value = state.project.name;
  }

  function updateEmptyState() {
    const empty = state.project.objects.length === 0;
    if (ui.empty) ui.empty.hidden = !empty;
    if (ui.treeEmpty) ui.treeEmpty.hidden = !empty;
    if (ui.count) ui.count.textContent = pad2(state.project.objects.length);
  }

  function updateHistoryUi() {
    const undoBtn = ui.actionButtons.find((node) => node.dataset.modelAction === 'undo');
    const redoBtn = ui.actionButtons.find((node) => node.dataset.modelAction === 'redo');
    if (undoBtn) undoBtn.disabled = !history.canUndo() || state.isDragging;
    if (redoBtn) redoBtn.disabled = !history.canRedo() || state.isDragging;
  }

  function updateActionStates() {
    const hasSelection = !!state.selectedId && state.project.objects.some((object) => object.id === state.selectedId);
    for (const node of ui.actionButtons) {
      const action = node.dataset.modelAction;
      if (action === 'duplicate' || action === 'delete') node.disabled = !hasSelection || state.isDragging;
    }
    updateHistoryUi();
  }

  function renderTree() {
    const fragment = document.createDocumentFragment();
    state.project.objects.forEach((object, index) => {
      const def = PRIMITIVE_DEFS[object.type];
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'sm-tree__row';
      row.dataset.modelSelect = object.id;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', object.id === state.selectedId ? 'true' : 'false');
      if (object.id === state.selectedId) row.classList.add('is-active');

      const indexEl = document.createElement('span');
      indexEl.className = 'sm-tree__idx';
      indexEl.textContent = String(index + 1).padStart(2, '0');
      const chip = document.createElement('i');
      chip.className = 'sm-tree__chip';
      chip.style.setProperty('--chip', object.color);
      const copy = document.createElement('span');
      copy.className = 'sm-tree__copy';
      const nameEl = document.createElement('b');
      nameEl.textContent = object.name;
      const meta = document.createElement('em');
      meta.textContent = `${def.en} · ${formatNumber(object.size.width)} × ${formatNumber(object.size.depth)} × ${formatNumber(actualHeight(object))}`;
      copy.append(nameEl, meta);
      const typeMark = document.createElement('span');
      typeMark.className = 'sm-tree__type';
      typeMark.textContent = def.label;
      row.append(indexEl, chip, copy, typeMark);
      fragment.appendChild(row);
    });
    if (ui.tree) ui.tree.replaceChildren(fragment);
    updateEmptyState();
  }

  function syncTreeSelection() {
    if (!ui.tree) return;
    for (const row of ui.tree.querySelectorAll('[data-model-select]')) {
      const active = row.dataset.modelSelect === state.selectedId;
      row.classList.toggle('is-active', active);
      row.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  function currentObject() {
    return state.selectedId ? state.project.objects.find((object) => object.id === state.selectedId) || null : null;
  }

  function actualHeight(object) {
    if (!object) return 0;
    return isSculptType(object.type) ? sculptBounds(object.type, object.size, object.deform).size.height : object.size.height;
  }

  function fillInspector(object, { force = false } = {}) {
    if (!object) return;
    const def = PRIMITIVE_DEFS[object.type];
    if (ui.typeZh) ui.typeZh.textContent = def.label;
    if (ui.typeCode) ui.typeCode.textContent = `${def.en} / ${object.type}`;
    const active = document.activeElement;
    for (const [field, input] of ui.fields.entries()) {
      if (input === active && !force) continue;
      if (field === 'name') {
        input.value = object.name;
        continue;
      }
      const parts = field.split('.');
      let value = object;
      for (const part of parts) value = value && value[part];
      if (field === 'deform.bend.axis') {
        input.value = value === 'y' ? 'y' : 'x';
        continue;
      }
      if (field === 'size.height' && isSculptType(object.type)) value = actualHeight(object);
      input.value = formatNumber(value);
    }
    if (ui.colorChip) ui.colorChip.style.setProperty('--c', object.color);
    if (ui.colorHex) ui.colorHex.textContent = object.color;
    for (const swatch of ui.swatches) {
      const matched = swatch.dataset.modelColor.toUpperCase() === object.color.toUpperCase();
      swatch.classList.toggle('is-active', matched);
      swatch.setAttribute('aria-pressed', matched ? 'true' : 'false');
    }
  }

  function updateInspectorValues() {
    const object = currentObject();
    if (object) fillInspector(object);
  }

  function renderInspector({ force = false } = {}) {
    const object = currentObject();
    if (ui.inspectorEmpty) ui.inspectorEmpty.hidden = !!object;
    if (ui.inspectorBody) ui.inspectorBody.hidden = !object;
    if (ui.sculptFields) ui.sculptFields.hidden = !(state.mode === 'sculpt' && object && isSculptType(object.type));
    if (object) fillInspector(object, { force });
  }

  function setMode(mode) {
    const next = mode === 'sculpt' ? 'sculpt' : 'structure';
    if (state.mode === next) return;
    if (gestureSession) finishGestureSession(false, '工作模式切换');
    if (sculptSession) finishSculptSession(false, '工作模式切换');
    if (state.gestureActive && state.gestureEdit) setGestureEdit(false, { quiet: true });
    state.mode = next;
    for (const node of ui.modeButtons) {
      const active = node.dataset.modelMode === next;
      node.classList.toggle('is-active', active);
      node.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    for (const node of ui.primitiveButtons) {
      node.hidden = node.dataset.primitiveScope !== next;
    }
    if (next === 'sculpt' && state.display !== 'shaded') setDisplay('shaded');
    if (next === 'sculpt' && state.tool !== 'select') setTool('select');
    updateHoverVisuals();
    updateTransformAttachment();
    updateHint();
    renderInspector();
    setStatus(next === 'sculpt'
      ? '塑形模式 · 创建或选中雕塑构件后，拖动荧光控制柄改高、弯曲或扭转'
      : '结构模式 · 矩形体块、圆柱、墙、柱、梁、楼板与精确参数编辑', 'ok');
    requestRender();
  }

  function onFieldChange(input) {
    const object = currentObject();
    if (!object) return;
    const field = input.dataset.modelField;
    if (field === 'name') {
      const res = dispatch({ type: 'update', id: object.id, patch: { name: input.value } }, { label: '' });
      if (res.ok) setStatus(`已重命名 · ${res.result.name}`, 'ok');
      renderInspector();
      return;
    }
    if (field.startsWith('deform.')) {
      if (!isSculptType(object.type)) {
        failed('当前构件不支持塑形参数');
        return;
      }
      const parts = field.split('.');
      const value = parts[1] === 'bend' && parts[2] === 'axis' ? input.value : Number(input.value);
      const limit = parts[1] === 'stretch' ? DEFORM_LIMITS.stretch
        : parts[1] === 'bend' ? DEFORM_LIMITS.bend : DEFORM_LIMITS.twist;
      if (parts[1] !== 'bend' || parts[2] !== 'axis') {
        if (!Number.isFinite(value) || value < limit.min || value > limit.max) {
          failed(`塑形参数需在 ${limit.min} – ${limit.max} 范围内`);
          fillInspector(object);
          return;
        }
      }
      const patch = parts[1] === 'stretch'
        ? { deform: { stretch: { [parts[2]]: value } } }
        : parts[1] === 'bend'
          ? { deform: { bend: { [parts[2]]: value } } }
          : { deform: { twist: { [parts[2]]: value } } };
      const result = dispatch({ type: 'update', id: object.id, patch }, { label: '' });
      if (result.ok) setStatus(`塑形已更新 · ${object.name} · ${parts.slice(1).join(' / ')} = ${value}`, 'ok');
      renderInspector();
      return;
    }
    const [group, key] = field.split('.');
    const raw = input.value.trim();
    const value = Number(raw);
    const geometryField = group === 'size' && isSculptType(object.type);
    const resetValue = field === 'size.height' && geometryField ? actualHeight(object) : object[group][key];
    if (raw === '' || !Number.isFinite(value)) {
      failed('请输入有效数字');
      fillInspector(object);
      input.value = formatNumber(resetValue);
      return;
    }
    const limits = group === 'size'
      ? (field === 'size.height' && geometryField ? [100, 200000] : [1, 200000])
      : group === 'position' ? [-10000000, 10000000] : [-360, 360];
    if (value < limits[0] || value > limits[1]) {
      failed(`${group === 'size' ? '尺寸' : group === 'position' ? '坐标' : '旋转'}需在 ${limits[0]} – ${limits[1]} 范围内`);
      fillInspector(object);
      input.value = formatNumber(resetValue);
      return;
    }
    const rounded = Math.round(value * (group === 'rotation' ? 1000 : 10000)) / (group === 'rotation' ? 1000 : 10000);
    if (Math.abs(rounded - resetValue) < 1e-6) {
      input.value = formatNumber(rounded);
      return;
    }
    const patch = {};
    if (field === 'size.height' && geometryField) {
      // The visible sculpt "H" is the formed height. Keep the base size and let
      // the solver adjust Z stretch, exactly as the voice/text command does.
      patch.targetHeight = rounded;
    } else {
      patch[group] = { [key]: rounded };
    }
    const result = dispatch({ type: 'update', id: object.id, patch }, { label: '' });
    if (result.ok) {
      const labels = { width: '长 W', depth: '宽 D', height: '高 H', x: 'X', y: 'Y', z: 'Z' };
      const units = group === 'rotation' ? '°' : ' mm';
      setStatus(field === 'size.height' && isSculptType(object.type)
        ? `塑形已更新 · ${object.name} · 实际高度 H = ${formatNumber(result.result ? actualHeight(result.result) : rounded)} mm`
        : `已更新 · ${object.name} · ${group === 'size' ? '尺寸' : group === 'position' ? '坐标' : '旋转'} ${labels[key] || key} = ${formatNumber(rounded)}${units}`, 'ok');
      renderInspector();
    }
  }

  function onColorChange(color) {
    const object = currentObject();
    if (!object) return;
    if (object.color.toUpperCase() === color.toUpperCase()) return;
    const result = dispatch({ type: 'update', id: object.id, patch: { color } }, { label: '' });
    if (result.ok) setStatus(`已更新 · ${object.name} · 表面颜色 ${color}`, 'ok');
  }

  function updateSnapUi() {
    if (ui.snapToggle) ui.snapToggle.checked = state.snap;
    if (ui.snapMeta) ui.snapMeta.textContent = state.snap ? `SNAP ${SNAP_MM} mm` : 'SNAP OFF';
    if (three) {
      three.transform.setTranslationSnap(state.snap ? SNAP_MM : null);
      three.transform.setRotationSnap(state.snap ? THREE.MathUtils.degToRad(ROTATION_SNAP_DEG) : null);
    }
    updateHint();
  }

  /* ---------------------------------------------------------------------- */
  /* V1.1 · local command bar & on-device voice                              */
  /* ---------------------------------------------------------------------- */

  function setCommandResult(text, tone = 'idle') {
    if (!ui.commandResult) return;
    ui.commandResult.textContent = text;
    ui.commandResult.dataset.tone = tone;
  }

  function clearPendingCommand() {
    pendingCommand = null;
    if (ui.commandConfirmWrap) ui.commandConfirmWrap.hidden = true;
  }

  function cancelPendingCommand(message = '命令已取消') {
    if (!pendingCommand) return false;
    clearPendingCommand();
    setCommandResult(message, 'idle');
    setStatus(`${message} · 未修改模型`, 'idle');
    return true;
  }

  function stageCommand(raw, source = '文字') {
    const text = String(raw == null ? '' : raw).trim();
    if (!text) {
      failed('请输入或说出建模命令');
      return false;
    }
    if (ui.commandInput) ui.commandInput.value = text;
    const selectedForCommand = currentObject();
    const parsed = parseSpatialCommand(text, {
      selectedId: state.selectedId,
      hasSelection: !!state.selectedId,
      selectedType: selectedForCommand ? selectedForCommand.type : null
    });
    if (!parsed.ok) {
      clearPendingCommand();
      const message = parsed.error || '未识别该命令';
      setCommandResult(`未识别 · ${message}`, 'error');
      setStatus(`命令未识别 · ${message}`, 'error');
      return false;
    }
    pendingCommand = {
      seq: ++commandSequence,
      text,
      source,
      // Bind edit commands to the object that was selected at recognition
      // time. A later selection change or deletion must not silently retarget
      // a confirmed edit to a different component.
      targetId: state.selectedId || null,
      intent: parsed.intent,
      label: parsed.label || '建模命令'
    };
    if (ui.commandConfirmWrap) ui.commandConfirmWrap.hidden = false;
    setCommandResult(`待确认 · ${source} · ${pendingCommand.label}`, 'pending');
    setStatus('命令待确认 · 点击「确认」或再次按 Enter 执行 · Esc 取消', 'idle');
    return true;
  }

  function executePendingCommand() {
    const pending = pendingCommand;
    if (!pending) return false;
    const intent = pending.intent;
    clearPendingCommand();
    if (!intent || intent.type === 'display') {
      if (!intent || !['shaded', 'wire', 'particles'].includes(intent.mode)) {
        failed('显示模式命令无效');
        return false;
      }
      setDisplay(intent.mode);
      if (ui.commandInput) ui.commandInput.value = '';
      setCommandResult(`已执行 · ${pending.label}`, 'ok');
      setStatus(`命令已执行 · ${pending.label}`, 'ok');
      return true;
    }
    const targetId = pending.targetId || state.selectedId || null;
    const command = commandFromIntent(intent, targetId, (id, axis) => {
      const item = state.project.objects.find((object) => object.id === id);
      return item && item.deform && item.deform.stretch ? Number(item.deform.stretch[axis]) || 1 : 1;
    });
    if (!command) {
      setCommandResult('未执行 · 命令目标不受支持', 'error');
      setStatus('命令未执行 · 目标不受支持', 'error');
      return false;
    }
    const target = command.type === 'update'
      ? state.project.objects.find((object) => object.id === command.id) || null
      : null;
    if (command.type === 'update' && !target) {
      const message = '命令目标已不存在 · 请重新选择构件后再解析';
      setCommandResult(`未执行 · ${message}`, 'error');
      setStatus(message, 'error');
      return false;
    }
    if (command.type === 'create') {
      command.placement = { ...(command.placement || {}), ...placementFromView() };
    }
    const result = dispatch(command, { label: '' });
    if (!result.ok) {
      setCommandResult(`未执行 · ${result.error || '操作未完成'}`, 'error');
      return false;
    }
    if (ui.commandInput) ui.commandInput.value = '';
    const object = result.result && typeof result.result === 'object' ? result.result : null;
    if (command.type === 'create' && object) setMode(isSculptType(object.type) ? 'sculpt' : 'structure');
    const label = command.type === 'create' && object
      ? `创建 · ${object.name} · ${formatNumber(object.size.width)} × ${formatNumber(object.size.depth)} × ${formatNumber(object.size.height)} mm`
      : target
        ? `${pending.label} · ${target.name}`
        : pending.label;
    setCommandResult(`已执行 · ${label}`, 'ok');
    setStatus(`命令已执行 · ${label}`, 'ok');
    return true;
  }

  function submitCommandInput() {
    const text = ui.commandInput ? ui.commandInput.value.trim() : '';
    if (pendingCommand && text === pendingCommand.text) {
      executePendingCommand();
      return;
    }
    if (!text) {
      failed('请输入建模命令');
      return;
    }
    stageCommand(text, '文字');
  }

  function updateVoiceUi() {
    if (!ui.voiceToggle) return;
    const on = !!state.voiceListening;
    ui.voiceToggle.classList.toggle('is-on', on);
    ui.voiceToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    ui.voiceToggle.textContent = on ? '停止' : '语音';
  }

  function voiceErrorMessage(code) {
    const key = String(code || '');
    if (key === 'not-allowed' || key === 'service-not-allowed') return '麦克风权限被拒绝 · 请使用文字命令备用';
    if (key === 'no-speech') return '未检测到语音 · 请重试或使用文字命令';
    if (key === 'audio-capture') return '未检测到可用麦克风 · 请使用文字命令备用';
    if (key === 'local-unsupported') return '此浏览器未提供本地语音识别 · 请使用文字命令备用';
    if (key === 'unsupported') return '此浏览器不支持语音识别 · 请使用文字命令备用';
    return '语音识别未完成 · 请重试或使用文字命令备用';
  }

  function handleVoiceState(snapshot) {
    if (!snapshot) return;
    const listening = !!(snapshot.active || snapshot.starting);
    if (state.voiceListening !== listening) {
      state.voiceListening = listening;
      updateVoiceUi();
    }
    if (snapshot.starting) setCommandResult('本地语音识别准备中…', 'pending');
    else if (snapshot.active && !pendingCommand) setCommandResult('正在聆听 · 请说出建模命令，结果需确认后执行', 'pending');
  }

  function stopVoice() {
    voiceLoadToken += 1;
    const current = voice;
    voice = null;
    state.voiceListening = false;
    updateVoiceUi();
    if (current) {
      try { current.stop(); } catch (err) { /* already released */ }
      try { current.dispose(); } catch (err) { /* already released */ }
    }
  }

  async function toggleVoice() {
    if (state.voiceListening) {
      stopVoice();
      if (!pendingCommand) setCommandResult('语音已停止 · 可继续使用文字命令', 'idle');
      return;
    }
    const token = ++voiceLoadToken;
    setCommandResult('正在按需加载本地语音识别模块…', 'pending');
    try {
      if (!VoiceControllerClass) {
        const mod = await import('../particle-lab/voice-controller.js');
        VoiceControllerClass = mod.VoiceController;
      }
      if (token !== voiceLoadToken) return;
      if (voice) {
        try { voice.dispose(); } catch (err) { /* replaced */ }
        voice = null;
      }
      voice = new VoiceControllerClass({
        onState: (snapshot) => { if (token === voiceLoadToken) handleVoiceState(snapshot); },
        onInterim: (text) => {
          if (token !== voiceLoadToken) return;
          if (text) {
            if (ui.commandInput) ui.commandInput.value = text;
            setCommandResult(`识别中 · ${text}`, 'pending');
          }
        },
        onFinal: (text) => {
          if (token !== voiceLoadToken) return;
          setCommandResult('识别结果已写入命令栏 · 请确认', 'pending');
          stageCommand(text, '语音');
        },
        onError: (err) => {
          if (token !== voiceLoadToken) return;
          state.voiceListening = false;
          updateVoiceUi();
          const message = voiceErrorMessage(err);
          setCommandResult(message, 'error');
          setStatus(message, 'error');
        }
      });
      if (!voice.supported) {
        const message = voiceErrorMessage('unsupported');
        try { voice.dispose(); } catch (err) { /* noop */ }
        voice = null;
        state.voiceListening = false;
        updateVoiceUi();
        setCommandResult(message, 'error');
        setStatus(message, 'error');
        return;
      }
      state.voiceListening = true;
      updateVoiceUi();
      // Only the browser's on-device recognizer is used. Never fall back to a
      // remote or paid recognition service.
      const started = voice.start({ local: true });
      if (!started) {
        const reason = voice && voice.state ? voice.state.error : '';
        const message = voiceErrorMessage(reason || 'local-unsupported');
        try { if (voice) voice.dispose(); } catch (err) { /* noop */ }
        voice = null;
        state.voiceListening = false;
        updateVoiceUi();
        setCommandResult(message, 'error');
        setStatus(message, 'error');
      }
    } catch (err) {
      if (token !== voiceLoadToken) return;
      state.voiceListening = false;
      updateVoiceUi();
      const message = voiceErrorMessage('unsupported');
      setCommandResult(message, 'error');
      setStatus(message, 'error');
    }
  }

  /* ---------------------------------------------------------------------- */
  /* V1.1 · panel collapse, immersive mode & guide                           */
  /* ---------------------------------------------------------------------- */

  const panelScroll = { left: 0, right: 0 };

  function applyPanelState() {
    root.classList.toggle('is-left-collapsed', state.leftCollapsed);
    root.classList.toggle('is-right-collapsed', state.rightCollapsed);
    const leftBtn = root.querySelector('[data-model-action="toggle-left"]');
    const rightBtn = root.querySelector('[data-model-action="toggle-right"]');
    if (leftBtn) {
      leftBtn.setAttribute('aria-pressed', state.leftCollapsed ? 'true' : 'false');
      leftBtn.textContent = state.leftCollapsed ? '左栏 +' : '左栏';
    }
    if (rightBtn) {
      rightBtn.setAttribute('aria-pressed', state.rightCollapsed ? 'true' : 'false');
      rightBtn.textContent = state.rightCollapsed ? '参数栏 +' : '参数栏';
    }
    resizeViewport();
    requestRender();
  }

  function togglePanel(side) {
    if (state.immersive) return;
    const key = side === 'left' ? 'leftCollapsed' : 'rightCollapsed';
    const panel = side === 'left' ? ui.leftPanel : ui.rightPanel;
    if (!state[key] && panel) panelScroll[side] = panel.scrollTop || 0;
    state[key] = !state[key];
    applyPanelState();
    if (!state[key] && panel) panel.scrollTop = panelScroll[side] || 0;
    updateHint();
  }

  function toggleImmersive(force) {
    const next = typeof force === 'boolean' ? force : !state.immersive;
    if (next === state.immersive) return;
    if (next) {
      if (ui.leftPanel) panelScroll.left = ui.leftPanel.scrollTop || panelScroll.left;
      if (ui.rightPanel) panelScroll.right = ui.rightPanel.scrollTop || panelScroll.right;
      immersiveRestore = { leftCollapsed: state.leftCollapsed, rightCollapsed: state.rightCollapsed };
      state.leftCollapsed = true;
      state.rightCollapsed = true;
      state.immersive = true;
      root.classList.add('is-immersive');
      applyPanelState();
      if (typeof root.requestFullscreen === 'function' && !document.fullscreenElement) {
        try {
          const pending = root.requestFullscreen();
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch (err) { /* CSS immersive remains available */ }
      }
      setStatus('沉浸模式 · 面板已收起 · Esc 或「退出沉浸」返回', 'ok');
    } else {
      state.immersive = false;
      root.classList.remove('is-immersive');
      if (immersiveRestore) {
        state.leftCollapsed = !!immersiveRestore.leftCollapsed;
        state.rightCollapsed = !!immersiveRestore.rightCollapsed;
        immersiveRestore = null;
      }
      applyPanelState();
      if (ui.leftPanel) ui.leftPanel.scrollTop = panelScroll.left || 0;
      if (ui.rightPanel) ui.rightPanel.scrollTop = panelScroll.right || 0;
      if (document.fullscreenElement === root && typeof document.exitFullscreen === 'function') {
        try {
          const pending = document.exitFullscreen();
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch (err) { /* already left */ }
      }
      setStatus('已退出沉浸模式 · 编辑面板已恢复', 'ok');
    }
    if (ui.immersiveBtn) ui.immersiveBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    updateHint();
    resizeViewport();
    requestRender();
  }

  function onFullscreenChange() {
    if (state.immersive && document.fullscreenElement !== root) toggleImmersive(false);
    else if (state.immersive && document.fullscreenElement === root) {
      window.setTimeout(() => { resizeViewport(); requestRender(); }, 0);
    }
  }

  function showGuide(open) {
    if (!ui.guide) return;
    ui.guide.hidden = !open;
    ui.guideOpened = !!open;
    if (open) {
      try { window.localStorage.setItem(GUIDE_STORAGE_KEY, '1'); } catch (err) { /* optional */ }
    }
  }

  /* ---------------------------------------------------------------------- */
  /* V1.1 · camera gesture observation & editing                             */
  /* ---------------------------------------------------------------------- */

  const HAND_BONES = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [0, 9], [9, 10], [10, 11], [11, 12],
    [0, 13], [13, 14], [14, 15], [15, 16],
    [0, 17], [17, 18], [18, 19], [19, 20],
    [5, 9], [9, 13], [13, 17]
  ];

  function gestureModeName() {
    return state.gestureEdit ? (state.mode === 'sculpt' ? '塑形编辑' : '移动编辑') : '观察';
  }

  function defaultGestureReadout() {
    return `${gestureModeName()} · ${state.gesturePreview ? '等待手部进入画面' : '骨架预览已关闭'}`;
  }

  function setGestureReadout(text) {
    if (ui.gestureReadout && ui.gestureReadout.textContent !== text) ui.gestureReadout.textContent = text;
  }

  function setGestureHudText(text) {
    if (ui.gestureHudLabel && ui.gestureHudLabel.textContent !== text) ui.gestureHudLabel.textContent = text;
  }

  function updateGestureButtons() {
    if (ui.gestureToggle) {
      ui.gestureToggle.classList.toggle('is-on', state.gestureActive);
      ui.gestureToggle.setAttribute('aria-pressed', state.gestureActive ? 'true' : 'false');
      const label = ui.gestureToggle.querySelector('span');
      if (label) label.textContent = state.gestureActive ? '手势 开' : '手势 关';
    }
    if (ui.gestureEditBtn) {
      ui.gestureEditBtn.disabled = !state.gestureActive;
      ui.gestureEditBtn.classList.toggle('is-on', state.gestureEdit);
      ui.gestureEditBtn.setAttribute('aria-pressed', state.gestureEdit ? 'true' : 'false');
      ui.gestureEditBtn.textContent = state.gestureEdit ? '编辑' : '观察';
      ui.gestureEditBtn.title = state.gestureEdit
        ? '当前为编辑模式：捏合拖动移动，捏住顶部 Z 轴控制柄改高'
        : '当前为观察模式：仅预选和选择；点击切换编辑';
    }
    if (ui.gesturePreviewBtn) {
      ui.gesturePreviewBtn.disabled = !state.gestureActive;
      ui.gesturePreviewBtn.classList.toggle('is-on', state.gestureActive && state.gesturePreview);
      ui.gesturePreviewBtn.setAttribute('aria-pressed', state.gestureActive && state.gesturePreview ? 'true' : 'false');
      ui.gesturePreviewBtn.textContent = state.gesturePreview ? '预览 开' : '预览 关';
    }
    const showHud = !!(state.gestureActive && state.gesturePreview);
    if (ui.gestureHud) ui.gestureHud.hidden = !showHud;
    if (!showHud) setGestureHudText('摄像头关闭');
  }

  function toggleGesturePreview() {
    if (!state.gestureActive) return;
    state.gesturePreview = !state.gesturePreview;
    updateGestureButtons();
    setGestureReadout(defaultGestureReadout());
    if (state.gesturePreview) setStatus('手势骨架预览已开启 · 小窗可随时关闭', 'ok');
    else setStatus('手势骨架预览已关闭 · 识别与骨架追踪保持运行', 'idle');
    updateHint();
    requestRender();
  }

  function setGestureEdit(want, { quiet = false } = {}) {
    want = !!want;
    if (!state.gestureActive) return false;
    if (want === state.gestureEdit) return true;
    if (gestureSession) finishGestureSession(false, '模式切换');
    if (sculptSession) finishSculptSession(false, '模式切换');
    gestureTracker.cancel('mode-switch');
    state.hoverId = null;
    state.gestureEdit = want;
    if (want) {
      // Gesture editing owns the transform handles so mouse gizmos and the
      // pinch Z handle can never compete for the same pointer.
      state.tool = 'select';
      for (const node of ui.tools) {
        const active = node.dataset.modelTool === 'select';
        node.classList.toggle('is-active', active);
        node.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    }
    updateGestureButtons();
    updateHoverVisuals();
    updateTransformAttachment();
    updateHint();
    setGestureReadout(defaultGestureReadout());
    if (!quiet) {
      setStatus(want
        ? state.mode === 'sculpt'
          ? '手势塑形编辑 · 捏住 Z↑ 拉伸柄 / X→ 弯曲柄 / ◯ 扭转柄后拖动 · 松手写入历史'
          : '手势编辑模式 · 捏合拖动已选构件移动；捏住顶部 Z 轴控制柄修改真实高度'
        : '手势观察模式 · 仅预选与选择构件 · 不会移动或缩放', 'ok');
    }
    requestRender();
    return true;
  }

  function drawGesturePreview(hands) {
    const canvas = ui.gesturePreview;
    if (!canvas || !state.gesturePreview || !state.gestureActive) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = rect.width;
    const H = rect.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b0e10';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(214,244,81,0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 20; x < W; x += 20) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = 20; y < H; y += 20) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();

    const hand = Array.isArray(hands) && hands.length ? hands[0] : null;
    if (!hand || hand.length < 21) {
      ctx.fillStyle = 'rgba(205,215,218,0.35)';
      ctx.font = '9px ui-monospace, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NO HAND SIGNAL', W / 2, H / 2 + 3);
      return;
    }
    const map = (p) => ({
      x: 15 + (1 - Math.min(1, Math.max(0, Number(p.x) || 0))) * (W - 30),
      y: 13 + Math.min(1, Math.max(0, Number(p.y) || 0)) * (H - 26)
    });
    const pts = hand.slice(0, 21).map(map);
    const pinching = gestureTracker.pinching;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.4;
    for (const [a, b] of HAND_BONES) {
      // Warm accent on the index chain; the rest of the skeleton stays quiet.
      ctx.strokeStyle = (a === 5 && b === 6) || (a === 6 && b === 7) || (a === 7 && b === 8)
        ? 'rgba(214,244,81,0.84)'
        : 'rgba(190,214,196,0.56)';
      ctx.beginPath();
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
      ctx.stroke();
    }
    ctx.strokeStyle = pinching ? '#D6F451' : 'rgba(214,244,81,0.3)';
    ctx.lineWidth = pinching ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(pts[4].x, pts[4].y);
    ctx.lineTo(pts[8].x, pts[8].y);
    ctx.stroke();
    for (let i = 0; i < pts.length; i += 1) {
      const tip = i === 4 || i === 8;
      ctx.fillStyle = tip ? '#D6F451' : i === 0 ? '#D6F451' : '#C9D4D7';
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, tip ? 3.2 : i === 0 ? 2.8 : 1.8, 0, Math.PI * 2);
      ctx.fill();
      if (tip) {
        ctx.strokeStyle = 'rgba(214,244,81,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, 6.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(205,215,218,0.48)';
    ctx.font = '8px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(pinching ? 'PINCH' : 'TRACKING', 10, 14);
  }

  function gesturePointerClient(pointer) {
    const rect = three.canvas.getBoundingClientRect();
    return {
      x: rect.left + Math.min(1, Math.max(0, pointer.x)) * rect.width,
      y: rect.top + Math.min(1, Math.max(0, pointer.y)) * rect.height
    };
  }

  function raycastAtClient(clientX, clientY) {
    if (!three) return null;
    const rect = three.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const camera = activeCamera();
    camera.updateMatrixWorld();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const hidden = [];
    const meshes = [];
    for (const record of records.values()) {
      record.group.updateMatrixWorld(true);
      if (!record.mesh.visible) {
        record.mesh.visible = true;
        hidden.push(record.mesh);
      }
      meshes.push(record.mesh);
    }
    try {
      const hits = raycaster.intersectObjects(meshes, false);
      return hits.length ? hits[0].object.userData.objectId || null : null;
    } finally {
      for (const mesh of hidden) mesh.visible = false;
    }
  }

  function setGestureHover(id) {
    if (gestureSession) return;
    const next = id || null;
    if (state.hoverId === next) return;
    state.hoverId = next;
    updateHoverVisuals();
    requestRender();
  }

  function worldToClient(world) {
    const rect = three.canvas.getBoundingClientRect();
    const projected = world.clone().project(activeCamera());
    return {
      x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height
    };
  }

  function gestureHandleHit(record, client) {
    if (!record || !record.handle || !record.handle.visible) return false;
    record.handle.updateWorldMatrix(true, false);
    const grip = new THREE.Vector3(0, HANDLE_LENGTH, 0).applyMatrix4(record.handle.matrixWorld);
    const screen = worldToClient(grip);
    const rect = three.canvas.getBoundingClientRect();
    const radius = Math.max(HANDLE_GRIP_RADIUS, Math.min(rect.width, rect.height) * 0.04);
    return Math.hypot(client.x - screen.x, client.y - screen.y) <= radius;
  }

  function sculptHandleHit(record, client) {
    if (!record || !record.sculptRig || !record.sculptRig.group.visible || sculptSession || gestureSession) return null;
    const rig = record.sculptRig;
    const temp = new THREE.Vector3();
    let best = null;
    let bestDist = Infinity;
    for (const kind of ['stretch', 'bend', 'twist']) {
      const mesh = rig.grips[kind];
      if (!mesh) continue;
      mesh.updateWorldMatrix(true, false);
      mesh.getWorldPosition(temp);
      const p = worldToClient(temp);
      const dist = Math.hypot(client.x - p.x, client.y - p.y);
      if (dist <= 34 && dist < bestDist) { best = kind; bestDist = dist; }
    }
    return best;
  }

  function startSculptSession(object, kind, client, { gesture = false } = {}) {
    if (!object || !isSculptType(object.type) || !kind) return false;
    const bendAxis = object.deform && object.deform.bend && object.deform.bend.axis === 'y' ? 'y' : 'x';
    sculptSession = {
      kind,
      gesture,
      id: object.id,
      startClient: { ...client },
      start: { deform: cloneDeform(object.deform), position: { ...object.position }, size: { ...object.size } },
      startHeight: actualHeight(object),
      changed: false,
      bendAxis
    };
    state.hoverId = null;
    if (!gesture && three) {
      activeOrbit().enabled = false;
      if (typeof state.pointerId === 'number') {
        try { three.canvas.setPointerCapture(state.pointerId); } catch (err) { /* optional */ }
      }
    }
    updateHoverVisuals();
    setStatus(`塑形拖动 · ${kind === 'stretch' ? 'Z 方向拉伸与真实高度' : kind === 'bend' ? `${bendAxis.toUpperCase()} 轴弯曲` : '水平扭转'} · 松手写入历史`, 'idle');
    requestRender();
    return true;
  }

  function previewSculptState(id, patch) {
    const result = applyModelCommand(state, { type: 'update', id, patch });
    if (!result.ok) return false;
    state.project = result.project;
    state.selectedId = result.selectedId;
    syncSceneObjects();
    updateInspectorValues();
    updateEmptyState();
    updateHistoryUi();
    requestRender();
    return true;
  }

  function updateSculptSession(client, pointer = false) {
    const session = sculptSession;
    if (!session) return;
    let object = state.project.objects.find((item) => item.id === session.id);
    if (!object) { finishSculptSession(false, '构件已不存在'); return; }
    const dx = client.x - session.startClient.x;
    const dy = client.y - session.startClient.y;
    if (session.kind === 'stretch') {
      const delta = -dy * (state.snap ? 3.2 : 1.8);
      let height = session.startHeight + delta;
      height = state.snap ? Math.round(height / SNAP_MM) * SNAP_MM : Math.round(height);
      height = Math.min(200000, Math.max(100, height));
      if (Math.abs(height - actualHeight(object)) < 0.5) return;
      if (!previewSculptState(session.id, { size: { height }, targetHeight: height })) return;
      session.changed = true;
      object = state.project.objects.find((item) => item.id === session.id) || object;
      setStatus(`塑形拖动 · ${object.name} · 实际高度 ${formatNumber(actualHeight(object))} mm`, 'idle');
    } else if (session.kind === 'bend') {
      let angle = session.start.deform.bend.angle + dx * 0.42;
      angle = state.snap ? Math.round(angle / 5) * 5 : Math.round(angle * 10) / 10;
      angle = Math.min(75, Math.max(-75, angle));
      if (angle === object.deform.bend.angle) return;
      if (!previewSculptState(session.id, { deform: { bend: { axis: session.bendAxis, angle } } })) return;
      session.changed = true;
      object = state.project.objects.find((item) => item.id === session.id) || object;
      setStatus(`塑形拖动 · ${object.name} · 沿 ${session.bendAxis.toUpperCase()} 轴弯曲 ${angle}°`, 'idle');
    } else if (session.kind === 'twist') {
      let angle = session.start.deform.twist.angle + dx * 0.75;
      angle = state.snap ? Math.round(angle / 5) * 5 : Math.round(angle * 10) / 10;
      angle = Math.min(180, Math.max(-180, angle));
      if (angle === object.deform.twist.angle) return;
      if (!previewSculptState(session.id, { deform: { twist: { angle } } })) return;
      session.changed = true;
      object = state.project.objects.find((item) => item.id === session.id) || object;
      setStatus(`塑形拖动 · ${object.name} · 扭转 ${angle}°`, 'idle');
    }
    if (pointer) setGestureReadout(`塑形 · ${object.name} · ${session.kind === 'stretch' ? `${formatNumber(actualHeight(object))} mm` : session.kind === 'bend' ? `${formatNumber(object.deform.bend.angle)}°` : `${formatNumber(object.deform.twist.angle)}°`}`);
  }

  function finishSculptSession(commit, reason = '') {
    const session = sculptSession;
    if (!session) return false;
    sculptSession = null;
    if (!session.gesture && three) activeOrbit().enabled = true;
    if (!commit) {
      const restored = applyModelCommand(state, {
        type: 'update',
        id: session.id,
        patch: {
          deform: session.start.deform,
          size: session.start.size,
          position: session.start.position,
          solveHeight: false,
          anchor: false
        }
      });
      if (restored.ok) {
        state.project = restored.project;
        state.selectedId = restored.selectedId;
        syncSceneObjects();
      }
      setStatus(`塑形操作已取消${reason ? ` · ${reason}` : ''} · 已恢复原始形变`, 'idle');
      if (state.gestureActive) { setGestureReadout(defaultGestureReadout()); setGestureHudText('手势已取消 · 形变已恢复'); }
    } else if (session.changed) {
      const object = state.project.objects.find((item) => item.id === session.id);
      pushHistory();
      if (object) {
        setStatus(`塑形完成 · ${object.name} · H ${formatNumber(actualHeight(object))} mm · 弯曲 ${formatNumber(object.deform.bend.angle)}° · 扭转 ${formatNumber(object.deform.twist.angle)}° · 已写入撤销历史`, 'ok');
      }
      if (state.gestureActive) { setGestureReadout(defaultGestureReadout()); setGestureHudText('塑形完成 · 已写入历史'); }
    } else {
      const object = state.project.objects.find((item) => item.id === session.id);
      setStatus(`塑形操作未改变${object ? ` · ${object.name}` : ''}`, 'idle');
      if (state.gestureActive) { setGestureReadout(defaultGestureReadout()); setGestureHudText('塑形未改变'); }
    }
    syncSceneObjects();
    renderTree();
    renderInspector({ force: true });
    updateHistoryUi();
    updateActionStates();
    updateEmptyState();
    updateHint();
    requestRender();
    return true;
  }

  function startMoveGesture(object, client) {
    if (!object) return;
    gestureSession = {
      kind: 'move',
      id: object.id,
      start: { position: { ...object.position }, size: { ...object.size } },
      startClient: { ...client },
      changed: false
    };
    state.hoverId = null;
    updateHoverVisuals();
    requestRender();
    setGestureReadout(`编辑 · 拖动移动 ${object.name}`);
    setGestureHudText('捏合拖动中 · 松开写入历史');
  }

  function startResizeGesture(object, client) {
    if (!object) return;
    const record = records.get(object.id);
    if (!record || !record.handle) return;
    record.handle.updateWorldMatrix(true, true);
    const base = new THREE.Vector3(0, 0, 0).applyMatrix4(record.handle.matrixWorld);
    const tip = new THREE.Vector3(0, HANDLE_LENGTH, 0).applyMatrix4(record.handle.matrixWorld);
    const a = worldToClient(base);
    const b = worldToClient(tip);
    gestureSession = {
      kind: 'resize',
      id: object.id,
      start: { position: { ...object.position }, size: { ...object.size }, deform: isSculptType(object.type) ? cloneDeform(object.deform) : null },
      startHeight: actualHeight(object),
      startClient: { ...client },
      axisX: b.x - a.x,
      axisY: b.y - a.y,
      axisLenSq: (b.x - a.x) ** 2 + (b.y - a.y) ** 2,
      changed: false
    };
    state.hoverId = null;
    updateHoverVisuals();
    requestRender();
    setGestureReadout(`编辑 · Z 轴改高 ${object.name}`);
    setGestureHudText('捏住控制柄 · 沿竖直轴改高');
  }

  function previewGestureState(id, patch) {
    const result = applyModelCommand(state, { type: 'update', id, patch });
    if (!result.ok) return false;
    state.project = result.project;
    state.selectedId = result.selectedId;
    syncSceneObjects();
    updateInspectorValues();
    updateEmptyState();
    updateHistoryUi();
    requestRender();
    return true;
  }

  function gestureMoveForScreenDelta(object, dxPx, dyPx) {
    const record = records.get(object.id);
    if (!record || !three) return { x: 0, y: 0 };
    const camera = activeCamera();
    camera.updateMatrixWorld();
    const rect = three.canvas.getBoundingClientRect();
    if (rect.height < 1) return { x: 0, y: 0 };
    let unitsPerPixel = 1;
    if (camera.isPerspectiveCamera) {
      const view = record.group.position.clone().applyMatrix4(camera.matrixWorldInverse);
      const distance = Math.max(1, Math.abs(view.z));
      unitsPerPixel = (2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / rect.height;
    } else {
      unitsPerPixel = ((camera.top - camera.bottom) / Math.max(0.0001, camera.zoom)) / rect.height;
    }
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    const delta = right.multiplyScalar(dxPx * unitsPerPixel).addScaledVector(up, -dyPx * unitsPerPixel);
    // Constrain gesture movement to the engineering ground plane (X/Y).
    return { x: delta.x, y: -delta.z };
  }

  function updateGestureMove(pointer) {
    if (!gestureSession || gestureSession.kind !== 'move') return;
    const session = gestureSession;
    const object = state.project.objects.find((item) => item.id === session.id);
    if (!object) {
      finishGestureSession(false, '构件已不存在');
      return;
    }
    const client = gesturePointerClient(pointer);
    const dxPx = client.x - session.startClient.x;
    const dyPx = client.y - session.startClient.y;
    const delta = gestureMoveForScreenDelta(object, dxPx, dyPx);
    const limit = 10000000;
    let x = session.start.position.x + delta.x;
    let y = session.start.position.y + delta.y;
    if (state.snap) {
      x = Math.round(x / SNAP_MM) * SNAP_MM;
      y = Math.round(y / SNAP_MM) * SNAP_MM;
    } else {
      x = Math.round(x);
      y = Math.round(y);
    }
    x = Math.min(limit, Math.max(-limit, x));
    y = Math.min(limit, Math.max(-limit, y));
    if (x === object.position.x && y === object.position.y) return;
    if (!previewGestureState(session.id, { position: { x, y } })) return;
    session.changed = true;
    setGestureReadout(`编辑 · 移动 ${object.name} · X ${formatNumber(x)} / Y ${formatNumber(y)} mm`);
    setStatus(`手势移动中 · ${object.name} · X ${formatNumber(x)} / Y ${formatNumber(y)} mm`, 'idle');
  }

  function updateGestureResize(pointer) {
    if (!gestureSession || gestureSession.kind !== 'resize') return;
    const session = gestureSession;
    const object = state.project.objects.find((item) => item.id === session.id);
    if (!object) {
      finishGestureSession(false, '构件已不存在');
      return;
    }
    const client = gesturePointerClient(pointer);
    const dxPx = client.x - session.startClient.x;
    const dyPx = client.y - session.startClient.y;
    let deltaHeight;
    if (session.axisLenSq >= 36) {
      deltaHeight = ((dxPx * session.axisX + dyPx * session.axisY) / session.axisLenSq) * HANDLE_LENGTH;
    } else {
      // Looking straight down the handle makes the axis degenerate; use a
      // vertical screen fallback so the grip still remains operable.
      deltaHeight = -dyPx * 8;
    }
    let height = session.startHeight + deltaHeight;
    height = state.snap ? Math.round(height / SNAP_MM) * SNAP_MM : Math.round(height);
    height = Math.min(200000, Math.max(100, height));
    if (Math.abs(height - actualHeight(object)) < 0.5) return;
    if (!previewGestureState(session.id, { size: { height } })) return;
    session.changed = true;
    setGestureReadout(`编辑 · 改高 ${object.name} · H ${formatNumber(height)} mm`);
    setStatus(`手势 Z 轴改高中 · ${object.name} · 高度 ${formatNumber(height)} mm`, 'idle');
  }

  function finishGestureSession(commit, reason = '') {
    const session = gestureSession;
    if (!session) {
      state.hoverId = null;
      updateHoverVisuals();
      if (state.gestureActive) setGestureReadout(defaultGestureReadout());
      setGestureHudText(state.gestureActive ? '摄像头就绪 · 等待手部' : '摄像头关闭');
      requestRender();
      return;
    }
    gestureSession = null;
    if (!commit) {
      const restorePatch = { size: { ...session.start.size }, position: { ...session.start.position } };
      if (session.start.deform) Object.assign(restorePatch, { deform: session.start.deform, solveHeight: false, anchor: false });
      const restored = applyModelCommand(state, {
        type: 'update',
        id: session.id,
        patch: restorePatch
      });
      if (restored.ok) {
        state.project = restored.project;
        state.selectedId = restored.selectedId;
        syncSceneObjects();
        renderTree();
        renderInspector({ force: true });
        updateHistoryUi();
        updateActionStates();
        updateEmptyState();
        updateTransformAttachment();
      }
      state.hoverId = null;
      if (state.gestureActive) setGestureReadout(defaultGestureReadout());
      setGestureHudText(state.gestureActive ? '手势已取消 · 参数已恢复' : '摄像头关闭');
      setStatus(`手势操作已取消${reason ? ` · ${reason}` : ''} · 已恢复原始参数`, 'idle');
      requestRender();
      return;
    }
    const object = state.project.objects.find((item) => item.id === session.id) || null;
    if (session.changed) {
      pushHistory();
      renderTree();
      renderInspector({ force: true });
      updateHistoryUi();
      updateActionStates();
      updateEmptyState();
      updateTransformAttachment();
      const detail = object
        ? session.kind === 'resize'
          ? `高度 ${formatNumber(actualHeight(object))} mm`
          : `X ${formatNumber(object.position.x)} / Y ${formatNumber(object.position.y)} mm`
        : '';
      setStatus(`${session.kind === 'resize' ? '手势改高' : '手势移动'}完成${object ? ` · ${object.name} · ${detail}` : ''} · 已写入撤销历史`, 'ok');
    }
    updateHoverVisuals();
    if (state.gestureActive) setGestureReadout(defaultGestureReadout());
    setGestureHudText(state.gestureActive ? '摄像头就绪 · 等待手部' : '摄像头关闭');
    requestRender();
  }

  function abortGestureInteraction(reason = '操作已接管') {
    if (gestureSession) finishGestureSession(false, reason);
    if (sculptSession) finishSculptSession(false, reason);
    const cancelled = gestureTracker.cancel(reason);
    if (cancelled) {
      state.hoverId = null;
      updateHoverVisuals();
      if (state.gestureActive) setGestureReadout(defaultGestureReadout());
      requestRender();
    }
  }

  function handleGestureHover(pointer) {
    if (gestureSession || !three) return;
    const client = gesturePointerClient(pointer);
    const id = raycastAtClient(client.x, client.y);
    setGestureHover(id);
  }

  function handleGestureStart(pointer) {
    if (!three) return;
    const client = gesturePointerClient(pointer);
    state.hoverId = null;
    if (state.gestureEdit && state.mode === 'sculpt') {
      const selected = currentObject();
      const selectedRecord = selected ? records.get(selected.id) : null;
      const kind = sculptHandleHit(selectedRecord, client);
      if (selected && kind) {
        startSculptSession(selected, kind, client, { gesture: true });
        return;
      }
      const hitId = raycastAtClient(client.x, client.y);
      if (hitId) selectObject(hitId, { quiet: true });
      updateHoverVisuals();
      requestRender();
      const hitObject = hitId ? state.project.objects.find((item) => item.id === hitId) : null;
      setGestureReadout(hitId
        ? hitObject && !isSculptType(hitObject.type)
          ? `塑形编辑 · ${objectName(hitId)} 是结构构件 · 切回「结构」模式后可编辑`
          : `塑形编辑 · 已选择 ${objectName(hitId)} · 捏住 Z↑ / X→ / ◯ 控制柄塑形`
        : '塑形编辑 · 请捏合预选雕塑或拖动荧光控制柄');
      return;
    }
    if (state.gestureEdit) {
      const selected = currentObject();
      const selectedRecord = selected ? records.get(selected.id) : null;
      if (selected && gestureHandleHit(selectedRecord, client)) {
        startResizeGesture(selected, client);
        return;
      }
      const hitId = raycastAtClient(client.x, client.y);
      if (!hitId) {
        updateHoverVisuals();
        setGestureReadout(`编辑 · 未命中构件 · 请对准构件或顶部 Z 轴控制柄`);
        return;
      }
      if (hitId !== state.selectedId) {
        selectObject(hitId, { quiet: true });
        updateHoverVisuals();
        setGestureReadout(`编辑 · 已选择 ${objectName(hitId)} · 再次捏合并拖动来移动`);
        return;
      }
      startMoveGesture(currentObject(), client);
      return;
    }
    const hitId = raycastAtClient(client.x, client.y);
    selectObject(hitId, { quiet: true });
    updateHoverVisuals();
    setGestureReadout(hitId ? `观察 · 已选择 ${objectName(hitId)}` : '观察 · 已取消选择');
    setGestureHudText(hitId ? `已选择 · ${objectName(hitId)}` : '观察 · 仅选择，不移动');
    requestRender();
  }

  function handleGestureLandmarks(hands) {
    if (!state.gestureActive || !three) return;
    const first = Array.isArray(hands) && hands.length ? hands[0] : null;
    if (state.gesturePreview) drawGesturePreview(first ? [first] : []);
    const result = gestureTracker.update(first && first.length >= 21 ? first : null, performance.now());
    for (const event of result.events) {
      if (event.type === 'hover') handleGestureHover(event.pointer);
      else if (event.type === 'start') handleGestureStart(event.pointer);
      else if (event.type === 'move') {
        if (sculptSession) updateSculptSession(gesturePointerClient(event.pointer), true);
        else if (gestureSession && gestureSession.kind === 'move') updateGestureMove(event.pointer);
        else if (gestureSession && gestureSession.kind === 'resize') updateGestureResize(event.pointer);
      } else if (event.type === 'end') {
        if (sculptSession) finishSculptSession(true);
        else finishGestureSession(true);
      }
      else if (event.type === 'cancel') {
        if (sculptSession) finishSculptSession(false, event.reason === 'lost' ? '追踪丢失' : '手势取消');
        else finishGestureSession(false, event.reason === 'lost' ? '追踪丢失' : '手势取消');
        state.hoverId = null;
        updateHoverVisuals();
        setGestureHudText('追踪丢失 · 已取消当前操作');
        requestRender();
      }
    }
    if (!gestureSession && !sculptSession) {
      if (result.pointer) {
        const hoveredName = state.hoverId ? objectName(state.hoverId) : '';
        if (hoveredName) setGestureReadout(`${gestureModeName()} · 预选 ${hoveredName}${gestureTracker.pinching ? ' · 捏合' : ''}`);
        else setGestureReadout(`${gestureModeName()} · 指针 ${Math.round(result.pointer.x * 100)}% / ${Math.round(result.pointer.y * 100)}%`);
        if (ui.gestureHudLabel) {
          if (hoveredName) setGestureHudText(`${gestureModeName()} · 预选 ${hoveredName}`);
          else setGestureHudText(`${gestureModeName()} · 食指定位中`);
        }
      } else if (result.phase === 'open') {
        setGestureReadout(defaultGestureReadout());
        setGestureHudText('等待手部进入画面');
      }
    }
  }

  function gestureStateErrorText(code) {
    if (code === 'no-camera' || code === 'unsupported') return '手势不可用 · 未检测到摄像头或不支持媒体设备';
    if (code === 'denied' || code === 'not-allowed') return '手势不可用 · 摄像头权限被拒绝';
    return '手势不可用 · 识别模块初始化失败，请重试或使用鼠标键盘';
  }

  function handleGestureState(snapshot) {
    if (!state.gestureActive || !snapshot) return;
    const phase = snapshot.state;
    if (phase === 'active') {
      if (!gestureSession) setGestureReadout(defaultGestureReadout());
      if (!gestureSession && !state.hoverId) setGestureHudText('摄像头就绪 · 等待手部');
    } else if (phase === 'requesting') {
      setGestureReadout('等待摄像头授权…');
      setGestureHudText('等待摄像头授权');
    } else if (phase === 'loading') {
      setGestureReadout('正在加载手势识别模块…');
      setGestureHudText('识别模块加载中');
    } else if (phase === 'error' || phase === 'no-camera' || phase === 'unsupported' || phase === 'denied') {
      const token = gestureLoadToken;
      const code = phase === 'error' ? 'error' : phase;
      window.setTimeout(() => {
        if (token === gestureLoadToken && state.gestureActive) failGesture(gestureStateErrorText(code));
      }, 0);
    }
  }

  function disposeGestureController() {
    const current = gesture;
    gesture = null;
    gestureLastLandmarkAt = 0;
    if (current) {
      try { current.disable(); } catch (err) { /* noop */ }
      try { current.dispose(); } catch (err) { /* noop */ }
    }
  }

  function failGesture(message) {
    gestureLoadToken += 1;
    state.gestureActive = false;
    state.gestureEdit = false;
    state.hoverId = null;
    gestureSession = null;
    sculptSession = null;
    gestureTracker.reset();
    disposeGestureController();
    updateGestureButtons();
    updateHoverVisuals();
    updateTransformAttachment();
    updateHint();
    setStatus(message, 'error');
    setGestureReadout('摄像头关闭');
    setGestureHudText('摄像头关闭');
    failed(message);
    requestRender();
  }

  async function setGestureEnabled(want) {
    want = !!want;
    if (want === state.gestureActive) return;
    if (!want) {
      abortGestureInteraction('手势已关闭');
      state.gestureActive = false;
      state.gestureEdit = false;
      state.hoverId = null;
      sculptSession = null;
      gestureTracker.reset();
      gestureLoadToken += 1;
      disposeGestureController();
      updateGestureButtons();
      updateHoverVisuals();
      updateTransformAttachment();
      updateHint();
      setGestureReadout('摄像头关闭');
      setStatus('手势已关闭 · 摄像头与识别资源已释放 · 鼠标键盘保持可用', 'idle');
      requestRender();
      return;
    }
    state.gestureActive = true;
    state.gestureEdit = false;
    state.hoverId = null;
    gestureTracker.reset();
    const token = ++gestureLoadToken;
    updateGestureButtons();
    setGestureReadout('正在按需加载手势识别模块…');
    setGestureHudText('识别模块加载中');
    let seen = false;
    try { seen = window.localStorage.getItem(GUIDE_STORAGE_KEY) === '1'; } catch (err) { /* storage unavailable */ }
    if (!seen) showGuide(true);
    try {
      if (!GestureControllerClass) {
        const mod = await import('../particle-lab/gesture-controller.js');
        GestureControllerClass = mod.GestureController;
      }
      if (token !== gestureLoadToken || !state.gestureActive) return;
      if (gesture) {
        try { gesture.dispose(); } catch (err) { /* replaced */ }
        gesture = null;
      }
      gesture = new GestureControllerClass({
        video: ui.gestureVideo,
        onState: (snapshot) => { if (token === gestureLoadToken) handleGestureState(snapshot); },
        onLandmarks: (hands) => { if (token === gestureLoadToken) handleGestureLandmarks(hands); }
      });
      const started = await gesture.enable();
      if (token !== gestureLoadToken) return;
      if (!started) {
        const stateCode = gesture && typeof gesture.getState === 'function' ? gesture.getState().state : 'error';
        failGesture(gestureStateErrorText(stateCode));
        return;
      }
      setGestureReadout(defaultGestureReadout());
      setGestureHudText('摄像头就绪 · 等待手部');
      setStatus('手势模块已就绪 · 默认观察模式（仅预选与选择）· 点击「观察」切换编辑', 'ok');
    } catch (err) {
      if (token !== gestureLoadToken) return;
      failGesture('手势不可用 · 识别模块加载失败，请重试或使用鼠标键盘');
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Picking & events                                                        */
  /* ---------------------------------------------------------------------- */

  function pickAt(clientX, clientY) {
    if (!three || state.isDragging) return;
    const canvas = three.canvas;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
    const camera = activeCamera();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const hidden = [];
    const meshes = [];
    for (const record of records.values()) {
      record.group.updateMatrixWorld(true);
      if (!record.mesh.visible) {
        record.mesh.visible = true;
        hidden.push(record.mesh);
      }
      meshes.push(record.mesh);
    }
    let hitId = null;
    try {
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length) hitId = hits[0].object.userData.objectId || null;
    } finally {
      for (const mesh of hidden) mesh.visible = false;
    }
    selectObject(hitId);
  }

  function onCanvasPointerDown(event) {
    if (event.button !== 0 || !three) return;
    state.pointerId = event.pointerId;
    if (state.mode === 'sculpt' && state.tool === 'select' && !sculptSession && !(state.gestureActive && !state.gestureEdit)) {
      const object = currentObject();
      const record = object ? records.get(object.id) : null;
      const kind = sculptHandleHit(record, { x: event.clientX, y: event.clientY });
      if (kind && startSculptSession(object, kind, { x: event.clientX, y: event.clientY })) {
        pointerStart = null;
        event.preventDefault();
        return;
      }
    }
    if (three.transform.dragging || three.transform.axis !== null) {
      pointerStart = null;
      return;
    }
    pointerStart = { x: event.clientX, y: event.clientY };
  }

  function onCanvasPointerMove(event) {
    if (!sculptSession || sculptSession.gesture) return;
    updateSculptSession({ x: event.clientX, y: event.clientY });
  }

  function onCanvasPointerUp(event) {
    if (event.button !== 0) return;
    if (sculptSession && !sculptSession.gesture) {
      pointerStart = null;
      finishSculptSession(true);
      return;
    }
    const start = pointerStart;
    pointerStart = null;
    if (!start || !three || three.transform.dragging) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
    pickAt(event.clientX, event.clientY);
  }

  function onClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const add = target.closest('[data-model-add]');
    if (add) { createPrimitive(add.dataset.modelAdd); return; }
    const mode = target.closest('[data-model-mode]');
    if (mode) { setMode(mode.dataset.modelMode); return; }
    const tool = target.closest('[data-model-tool]');
    if (tool) { setTool(tool.dataset.modelTool); return; }
    const view = target.closest('[data-model-view]');
    if (view) { setView(view.dataset.modelView); return; }
    const display = target.closest('[data-model-display]');
    if (display) { setDisplay(display.dataset.modelDisplay); return; }
    const color = target.closest('[data-model-color]');
    if (color) { onColorChange(color.dataset.modelColor); return; }
    const select = target.closest('[data-model-select]');
    if (select) { selectObject(select.dataset.modelSelect); return; }
    if (target.closest('[data-gesture-toggle]')) { setGestureEnabled(!state.gestureActive); return; }
    if (target.closest('[data-gesture-edit]')) { setGestureEdit(!state.gestureEdit); return; }
    if (target.closest('[data-gesture-guide]')) { showGuide(true); return; }
    if (target.closest('[data-gesture-preview-toggle]')) { toggleGesturePreview(); return; }
    if (target.closest('[data-gesture-preview-close]')) {
      if (state.gesturePreview) toggleGesturePreview();
      return;
    }
    if (target.closest('[data-guide-close]')) { showGuide(false); return; }
    if (target.closest('[data-voice-toggle]')) { toggleVoice(); return; }
    if (target.closest('[data-command-confirm]')) { executePendingCommand(); return; }
    if (target.closest('[data-command-cancel]')) { cancelPendingCommand(); return; }
    if (target.closest('[data-model-exit]')) {
      if (typeof onExit === 'function') onExit();
      return;
    }
    const action = target.closest('[data-model-action]');
    if (!action || action.disabled) return;
    switch (action.dataset.modelAction) {
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'duplicate': duplicateSelected(); break;
      case 'delete': deleteSelected(); break;
      case 'new': newBlank(); break;
      case 'example': loadExample(); break;
      case 'import': if (ui.importInput) { ui.importInput.value = ''; ui.importInput.click(); } break;
      case 'save': saveLocal(); break;
      case 'export-json': exportJson(); break;
      case 'export-dae': exportDae(); break;
      case 'toggle-left': togglePanel('left'); break;
      case 'toggle-right': togglePanel('right'); break;
      case 'immersive': toggleImmersive(); break;
      case 'toggle-immersive': toggleImmersive(false); break;
      case 'sculpt-reset': {
        const object = currentObject();
        if (!object || !isSculptType(object.type)) break;
        const result = dispatch({ type: 'update', id: object.id, patch: { deform: cloneDeform(null) } }, { label: '' });
        if (result.ok) setStatus(`塑形已重置 · ${object.name} · 拉伸 1× / 弯曲 0° / 扭转 0°，恢复基础外形，底面标高保持不变`, 'ok');
        break;
      }
      default: break;
    }
  }

  function onChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('[data-model-snap]')) {
      state.snap = !!target.checked;
      updateSnapUi();
      setStatus(state.snap ? `网格吸附已开启 · 平移 ${SNAP_MM} mm / 旋转 ${ROTATION_SNAP_DEG}°` : '网格吸附已关闭 · 自由变换', 'ok');
      requestRender();
      return;
    }
    if (target === ui.projectName) {
      renameProjectName(target.value);
      return;
    }
    if (target === ui.importInput) {
      const file = target.files && target.files[0];
      target.value = '';
      if (file) importFile(file);
      return;
    }
    if (target.matches('[data-model-field]')) {
      onFieldChange(target);
      return;
    }
    if (target === ui.commandInput) {
      if (pendingCommand && target.value.trim() !== pendingCommand.text) {
        clearPendingCommand();
        setCommandResult('命令内容已修改 · 请重新解析或确认', 'idle');
      }
    }
  }

  function onSubmit(event) {
    if (event.target !== ui.commandForm) return;
    event.preventDefault();
    submitCommandInput();
  }

  function onKeyDown(event) {
    if (!root.isConnected || root.hidden) return;
    const panel = root.closest('#panel-studio');
    if (panel && panel.hidden) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    const typing = !!target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
    const mod = event.ctrlKey || event.metaKey;
    const key = (event.key || '').toLowerCase();

    if (sculptSession || gestureSession) {
      if (event.key === 'Escape') {
        event.preventDefault();
        abortGestureInteraction('Esc');
      }
      return;
    }
    if (target === ui.commandInput) {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitCommandInput();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        if (pendingCommand) cancelPendingCommand();
        else target.blur();
        return;
      }
    }
    if (typing && event.key === 'Enter' && target.matches('[data-model-field],[data-model-project-name]')) {
      event.preventDefault();
      target.blur();
      return;
    }
    if (mod && event.key === '\\') {
      event.preventDefault();
      toggleImmersive();
      return;
    }
    if (mod && key === 's') {
      event.preventDefault();
      saveLocal();
      return;
    }
    if (typing) return;
    if (mod && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if (mod && key === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    if (mod && key === 'd') {
      event.preventDefault();
      duplicateSelected();
      return;
    }
    if (mod || event.altKey) return;

    switch (key) {
      case 'v': setTool('select'); break;
      case 'g': if (state.mode === 'sculpt') setMode('structure'); setTool('translate'); break;
      case 'r': if (state.mode === 'sculpt') setMode('structure'); setTool('rotate'); break;
      case 'f': if (three) { fitView(); setStatus('视图已适配全部可见几何', 'ok'); } break;
      case '1': setView('persp'); break;
      case '2': setView('top'); break;
      case '3': setView('front'); break;
      case '4': setView('side'); break;
      case 'delete': case 'backspace':
        if (state.selectedId) {
          event.preventDefault();
          deleteSelected();
        }
        break;
      case 'escape':
        if (state.isDragging) return;
        if (ui.guideOpened) showGuide(false);
        else if (pendingCommand) cancelPendingCommand();
        else if (state.immersive) toggleImmersive(false);
        else selectObject(null);
        break;
      default: break;
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState !== 'hidden') return;
    if (gestureSession || sculptSession) abortGestureInteraction('页面隐藏');
    if (saveQueued || !state.saveError) saveLocal({ quiet: true });
  }

  function bindUi() {
    root.addEventListener('click', onClick, { signal });
    root.addEventListener('change', onChange, { signal });
    if (ui.commandForm) ui.commandForm.addEventListener('submit', onSubmit, { signal });
    window.addEventListener('keydown', onKeyDown, { signal });
    document.addEventListener('fullscreenchange', onFullscreenChange, { signal });
    document.addEventListener('visibilitychange', onVisibilityChange, { signal });
    window.addEventListener('pagehide', () => {
      if (gestureSession || sculptSession) abortGestureInteraction('页面离开');
      if (saveQueued) saveLocal({ quiet: true });
    }, { signal });
    window.addEventListener('blur', () => {
      if (sculptSession && !sculptSession.gesture) abortGestureInteraction('窗口失焦');
    }, { signal });
  }

  let onExit = null;

  /* ---------------------------------------------------------------------- */
  /* Boot                                                                     */
  /* ---------------------------------------------------------------------- */

  let viewportReady = false;
  bindUi();
  viewportReady = initViewport();
  if (three) {
    three.canvas.addEventListener('pointerdown', onCanvasPointerDown, { signal });
    three.canvas.addEventListener('pointermove', onCanvasPointerMove, { signal });
    three.canvas.addEventListener('pointerup', onCanvasPointerUp, { signal });
    three.canvas.addEventListener('pointercancel', (event) => {
      if (sculptSession && !sculptSession.gesture) finishSculptSession(false, '指针取消');
    }, { signal });
    three.canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  }
  renderProjectName();
  setTool('select');
  setDisplay('shaded');
  setMode('structure');
  // setView sets active button styling and frames with the current aspect.
  state.view = 'front'; // force the next call to update state from a known value
  setView('persp');
  updateSnapUi();
  applyPanelState();
  updateGestureButtons();
  updateVoiceUi();
  updateSavedUI();
  selectVisualRefresh();
  updateHistoryUi();
  if (viewportReady) {
    if (state.loadWarning) setStatus(`${state.loadWarning} · 本地保存后可恢复`, 'error');
    else setStatus('就绪 · 框架示例含 9 个可编辑构件 · 所有尺寸单位 mm', 'idle');
  } else {
    setStatus('WebGL 不可用：无法预览三维视口，可导出 JSON / DAE', 'error');
  }

  const controller = {
    destroy() {
      gestureLoadToken += 1;
      if (gestureSession || sculptSession) abortGestureInteraction('离开工作区');
      state.gestureActive = false;
      state.gestureEdit = false;
      state.hoverId = null;
      gestureSession = null;
      sculptSession = null;
      gestureTracker.reset();
      disposeGestureController();
      stopVoice();
      if (gesturePreviewRaf) window.cancelAnimationFrame(gesturePreviewRaf);
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      if (document.fullscreenElement === root && typeof document.exitFullscreen === 'function') {
        try {
          const pending = document.exitFullscreen();
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch (err) { /* already left */ }
      }
      if (saveQueued || !state.saveError) saveLocal({ quiet: true });
      window.clearTimeout(saveTimer);
      saveTimer = 0;
      saveQueued = false;
      window.clearTimeout(toastTimer);
      window.clearTimeout(toastHideTimer);
      abort.abort();
      disposeViewport();
      root.hidden = true;
      root.innerHTML = '';
    },
    execute(command) {
      return dispatch(command || {}, { record: true, label: '' });
    },
    select(id) {
      selectObject(id);
    },
    getState() {
      return { project: cloneProject(state.project), selectedId: state.selectedId, tool: state.tool, view: state.view, display: state.display, snap: state.snap };
    },
    setExitHandler(handler) {
      onExit = typeof handler === 'function' ? handler : null;
    },
    getInteractionState() {
      return {
        gestureActive: state.gestureActive,
        gestureEdit: state.gestureEdit,
        hoverId: state.hoverId,
        voiceListening: state.voiceListening,
        leftCollapsed: state.leftCollapsed,
        rightCollapsed: state.rightCollapsed,
        immersive: state.immersive
      };
    }
  };
  return controller;
}

let activeController = null;

/** Called by resources-page.js after the lazy import resolves. */
export function mountSpatialModel(options = {}) {
  if (activeController) return activeController;
  const root = document.querySelector('[data-model-root]');
  if (!root) return null;
  try {
    root.hidden = false;
    activeController = createModelWorkspace(root);
    if (activeController && typeof options.onExit === 'function') activeController.setExitHandler(options.onExit);
    return activeController;
  } catch (err) {
    activeController = null;
    root.hidden = true;
    root.innerHTML = '';
    console.error('[ SPATIAL STUDIO ] mount failed', err);
    throw err;
  }
}

/** Destroy renderer, controls, observers, timers and DOM; called when leaving. */
export function unmountSpatialModel() {
  if (!activeController) return;
  const controller = activeController;
  activeController = null;
  controller.destroy();
}
