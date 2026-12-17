/**
 * HJ.FORM · SPATIAL STUDIO V1.1 — deterministic local command language.
 *
 * Pure text → intent parser. No speech, network, DOM or model access here:
 * voice recognition and the command bar both feed the same function.
 * Engineering lengths are millimetres; mm / cm / m are accepted on input.
 */

import { PRIMITIVE_DEFS, PRIMITIVE_TYPES } from './spatial-model.js';

const CN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNIT = { 十: 10, 百: 100, 千: 1000, 万: 10000, 亿: 100000000 };
const UNIT_MM = { mm: 1, 毫米: 1, cm: 10, 厘米: 10, m: 1000, 米: 1000 };
const NUMBER_TOKEN = '(?:负|-)?(?:\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百千万亿点]+)';
const UNIT_TOKEN = '(?:毫米|mm|厘米|cm|米|m)';
const DIM_MIN = 1;
const DIM_MAX = 200000;
const POS_LIMIT = 10000000;

const TYPE_WORDS = [
  ['cylinder', /圆柱体|圆柱|cylinder/],
  ['block', /矩形体块|长方体|立方体|体块|方块|box|block/],
  ['wall', /墙体|墙|wall/],
  ['column', /建筑柱|柱子|立柱|柱|column/],
  ['beam', /横梁|梁|beam/],
  ['slab', /楼板|地板|slab|板/]
];
// A size or coordinate phrase may mention a component type ("把墙高改为3米",
// "把柱移动到…"). Those are edits, not creations: require an explicit build
// verb before treating the sentence as a new primitive.
const CREATE_CUE = /(?:创建|新建|添加|新增|建立|生成|create|add|new|make|(?:建|加|做|造|放|来)(?:一|个|面|根|块|段|堵))/i;

function dimensionKey(label) {
  if (/^(长度|长|width|length)$/i.test(label)) return 'width';
  if (/^(宽度|宽|厚度|厚|进深|深|depth)$/i.test(label)) return 'depth';
  if (/^(高度|高|height)$/i.test(label)) return 'height';
  return null;
}

function chineseInteger(text) {
  if (!text) return NaN;
  if (/^\d+$/.test(text)) return Number(text);
  let total = 0;
  let section = 0;
  let number = 0;
  let saw = false;
  for (const ch of text) {
    if (ch in CN_DIGIT) {
      number = CN_DIGIT[ch];
      saw = true;
    } else if (ch in CN_UNIT) {
      const unit = CN_UNIT[ch];
      saw = true;
      if (unit >= 10000) {
        total += (section + number || 1) * unit;
        section = 0;
        number = 0;
      } else {
        section += (number || (unit === 10 ? 1 : 0)) * unit;
        number = 0;
      }
    } else {
      return NaN;
    }
  }
  return saw ? total + section + number : NaN;
}

/** Parse Arabic or Chinese numerals, including 两, 十二, 两千零五十, 点小数. */
export function parseNumberText(input) {
  const text = String(input == null ? '' : input).trim().replace(/\s+/g, '');
  if (!text) return NaN;
  const negative = text.startsWith('负') || text.startsWith('-');
  const body = negative ? text.replace(/^负|-/, '') : text;
  if (/^\d+(?:\.\d+)?$/.test(body)) {
    const n = Number(body);
    return negative ? -n : n;
  }
  const dot = body.indexOf('点');
  const whole = dot >= 0 ? body.slice(0, dot) : body;
  const fraction = dot >= 0 ? body.slice(dot + 1) : '';
  let value = chineseInteger(whole);
  if (!Number.isFinite(value) || (dot >= 0 && !fraction)) return NaN;
  if (fraction) {
    if (!/^[零〇一二三四五六七八九]+$/.test(fraction)) return NaN;
    let scale = 0.1;
    for (const ch of fraction) {
      value += CN_DIGIT[ch] * scale;
      scale /= 10;
    }
  }
  return negative ? -value : value;
}

function toMillimetres(numberText, unitText, tailDigit, defaultUnit = 'mm') {
  let value = parseNumberText(numberText);
  if (!Number.isFinite(value)) return NaN;
  const unit = String(unitText || defaultUnit).toLowerCase();
  if (!(unit in UNIT_MM)) return NaN;
  if (tailDigit) value += CN_DIGIT[tailDigit] / 10;
  return Math.round(value * UNIT_MM[unit] * 10000) / 10000;
}

function normalise(raw) {
  return String(raw == null ? '' : raw).normalize('NFKC').trim()
    .replace(/[，、]/g, '，')
    .replace(/[。！？!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function primitiveFrom(text) {
  for (const [type, pattern] of TYPE_WORDS) {
    if (pattern.test(text)) return type;
  }
  return null;
}

/** Find explicit "长 / 宽 / 高 = amount" mentions. Returns a partial millimetre patch. */
function readDimensions(text) {
  const size = {};
  const re = new RegExp(
    `(长度|宽度|厚度|进深|高度|长|宽|厚|深|高|width|length|depth|height)\\s*(?:调整为|设置为|设为|修改为|改为|改成|调为|变更为|为|是|到|=|:|：)?\\s*(${NUMBER_TOKEN})\\s*(${UNIT_TOKEN})?(?:\\s*(${UNIT_TOKEN})\\s*([零〇一二三四五六七八九]))?`,
    'gi'
  );
  let match;
  let count = 0;
  while ((match = re.exec(text)) !== null && count < 12) {
    const label = match[1];
    const key = dimensionKey(label);
    if (!key) continue;
    const mm = toMillimetres(match[2], match[3] || match[4], match[5]);
    if (!Number.isFinite(mm)) continue;
    size[key] = mm;
    count += 1;
  }
  return size;
}

function parseCreate(text) {
  if (!CREATE_CUE.test(text)) return null;
  const primitive = primitiveFrom(text);
  if (!primitive) return null;
  let size = readDimensions(text);
  if (!Object.keys(size).length) {
    // Optional "4m × 3m × 2.8m" shorthand after the primitive name.
    const triple = new RegExp(
      `(${NUMBER_TOKEN})\\s*(${UNIT_TOKEN})?\\s*(?:×|x|乘|\\*)\\s*(${NUMBER_TOKEN})\\s*(${UNIT_TOKEN})?\\s*(?:×|x|乘|\\*)\\s*(${NUMBER_TOKEN})\\s*(${UNIT_TOKEN})?`,
      'i'
    ).exec(text);
    if (triple) {
      const a = toMillimetres(triple[1], triple[2]);
      const b = toMillimetres(triple[3], triple[4]);
      const c = toMillimetres(triple[5], triple[6]);
      if ([a, b, c].every(Number.isFinite)) size = { width: a, depth: b, height: c };
    }
  }
  const def = PRIMITIVE_DEFS[primitive];
  const finalSize = { ...def.size, ...size };
  for (const [key, value] of Object.entries(finalSize)) {
    if (!Number.isFinite(value) || value < DIM_MIN || value > DIM_MAX) {
      return { ok: false, error: `${key} 超出允许范围 ${DIM_MIN}–${DIM_MAX} mm` };
    }
  }
  return {
    ok: true,
    intent: { type: 'create', primitive, placement: { size: finalSize } },
    label: `创建 · ${def.label} · ${finalSize.width} × ${finalSize.depth} × ${finalSize.height} mm`
  };
}

function parseMove(text, context) {
  const axisEditCue = /(?<![a-z])[xyz]\s*(?:轴|方向|坐标)?\s*(?:调整为|设置为|设为|改为|改成|移动|移到|移至|到|为|是|=|:|：)/i;
  if (!/(移动到|移到|移动至|移至|移动\s*[到至]|坐标|平移|move|位置)/i.test(text) && !axisEditCue.test(text)) return null;
  if (!context.hasSelection) return { ok: false, error: '请先选择构件，再指定目标坐标' };
  if (/原点/.test(text)) return { ok: true, intent: { type: 'move', position: { x: 0, y: 0, z: 0 } }, label: '移动 · 原点 (0, 0, 0) mm' };
  const axes = {};
  const axisRe = new RegExp(
    `(?<![a-z])([xyz])(?![a-z])\\s*(?:轴|方向|坐标)?\\s*(?:移动到|移动\\s*[到至]|移到|移动至|移至|调整为|设置为|设为|改为|改成|到|为|是|=|:|：)?\\s*(${NUMBER_TOKEN})\\s*(${UNIT_TOKEN})?`,
    'gi'
  );
  let match;
  while ((match = axisRe.exec(text)) !== null) {
    const mm = toMillimetres(match[2], match[3]);
    if (Number.isFinite(mm)) axes[match[1].toLowerCase()] = mm;
  }
  if (Object.keys(axes).length) {
    for (const [axis, value] of Object.entries(axes)) {
      if (Math.abs(value) > POS_LIMIT) return { ok: false, error: `${axis.toUpperCase()} 坐标超出允许范围` };
    }
    const display = ['x', 'y', 'z'].filter((k) => k in axes).map((k) => `${k.toUpperCase()} ${axes[k]}`).join(' / ');
    return { ok: true, intent: { type: 'move', position: axes }, label: `移动 · ${display} mm` };
  }
  // Unlabelled coordinate list: "移到 (2, 3.5, 1.2) 米" or "移动到 2米 3米 1米".
  const body = text.replace(/^(?:请)?(?:把|将)?(?:所选构件|构件|对象|它)?(?:整体)?(?:移动到|移动\s*[到至]|移动至|移到|移至|移动|平移|move|to)?/i, '');
  // "(2, 3.5, 1.2) 米": a trailing unit applies to every coordinate in the list.
  const sharedUnitMatch = /[)）]?\s*(毫米|mm|厘米|cm|米|m)\s*$/.exec(text);
  const sharedUnit = sharedUnitMatch ? sharedUnitMatch[1] : '';
  const listRe = new RegExp(`(${NUMBER_TOKEN})\\s*(${UNIT_TOKEN})?`, 'gi');
  const values = [];
  while ((match = listRe.exec(body)) !== null && values.length < 5) {
    const mm = toMillimetres(match[1], match[2] || sharedUnit);
    if (Number.isFinite(mm)) values.push(mm);
  }
  if (values.length < 2 || values.length > 3) {
    return { ok: false, error: '未识别完整坐标 · 示例：移动到 X 2米 Y 3米 Z 1米' };
  }
  const position = { x: values[0], y: values[1] };
  if (values.length === 3) position.z = values[2];
  for (const value of Object.values(position)) {
    if (Math.abs(value) > POS_LIMIT) return { ok: false, error: '坐标超出允许范围' };
  }
  const display = Object.entries(position).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' / ');
  return { ok: true, intent: { type: 'move', position }, label: `移动 · ${display} mm` };
}

function parseResize(text, context) {
  if (!/(修改|调整|设置|设为|改为|改成|变成|改为|resize|set|change|尺寸|长|宽|高)/i.test(text)) return null;
  const size = readDimensions(text);
  if (!Object.keys(size).length) return null;
  if (!context.hasSelection) return { ok: false, error: '请先选择构件，再修改长宽高' };
  for (const [key, value] of Object.entries(size)) {
    if (!Number.isFinite(value) || value < DIM_MIN || value > DIM_MAX) {
      return { ok: false, error: `${key} 超出允许范围 ${DIM_MIN}–${DIM_MAX} mm` };
    }
  }
  const display = Object.entries(size).map(([k, v]) => `${({ width: '长', depth: '宽', height: '高' })[k]} ${v}`).join(' / ');
  return { ok: true, intent: { type: 'resize', size }, label: `尺寸 · ${display} mm` };
}

function parseDisplay(text) {
  if (/(粒子视图|粒子显示|粒子模式|粒子|particles?)/i.test(text) && /(切换|显示|视图|模式|打开|开启|粒子|particles?)/i.test(text)) {
    return { ok: true, intent: { type: 'display', mode: 'particles' }, label: '显示 · 建筑粒子' };
  }
  if (/(线框视图|线框显示|线框模式|线框|wireframe|wire)/i.test(text)) {
    return { ok: true, intent: { type: 'display', mode: 'wire' }, label: '显示 · 线框' };
  }
  if (/(实体视图|实体显示|实体模式|实体|着色|solid|shaded)/i.test(text)) {
    return { ok: true, intent: { type: 'display', mode: 'shaded' }, label: '显示 · 实体' };
  }
  return null;
}

function getContext(selectedOrContext) {
  if (selectedOrContext && typeof selectedOrContext === 'object') {
    return {
      hasSelection: !!selectedOrContext.hasSelection || !!selectedOrContext.selectedId,
      selectedId: selectedOrContext.selectedId || null
    };
  }
  return { hasSelection: !!selectedOrContext, selectedId: selectedOrContext || null };
}

/**
 * @param {string} raw Recognised or typed command.
 * @param {{selectedId?: string|null, hasSelection?: boolean}|string|null} selectedOrContext
 * @returns {{ok: boolean, intent?: object, label?: string, error?: string}}
 */
export function parseSpatialCommand(raw, selectedOrContext = null) {
  const text = normalise(raw);
  if (!text) return { ok: false, error: '请输入或说出命令' };
  const context = getContext(selectedOrContext);

  const display = parseDisplay(text);
  if (display) return display;

  const creating = parseCreate(text);
  if (creating) return creating;

  const move = parseMove(text, context);
  if (move) return move;

  const resize = parseResize(text, context);
  if (resize) return resize;

  if (PRIMITIVE_TYPES.length === 0) return { ok: false, error: '命令模块未初始化' };
  return { ok: false, error: '未识别该命令 · 可创建构件、修改长宽高、移动坐标或切换视图' };
}

/** Convert a parsed intent to the unified applyModelCommand contract. */
export function commandFromIntent(intent, selectedId = null) {
  if (!intent || typeof intent !== 'object') return null;
  if (intent.type === 'create') return { type: 'create', primitive: intent.primitive, placement: { ...(intent.placement || {}) } };
  if (intent.type === 'resize') return { type: 'update', id: selectedId, patch: { size: { ...intent.size } } };
  if (intent.type === 'move') return { type: 'update', id: selectedId, patch: { position: { ...intent.position } } };
  return null;
}

export const SPATIAL_COMMAND_EXAMPLES = Object.freeze([
  '创建 墙 长 4米 高 2.8米 厚 200毫米',
  '创建 建筑柱',
  '创建 梁',
  '创建 楼板',
  '创建 矩形体块',
  '高度改为 3.2米',
  '长 4.2米 宽 200毫米 高 2.8米',
  '移动到 X 2米 Y 3米 Z 1.5米',
  '切换到 粒子视图'
]);
