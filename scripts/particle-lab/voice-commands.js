/* HJ.FORM V1.2 — deterministic local commands for the particle decomposition
   view. No network, no model, no paid service: the same normalized string is
   accepted from the microphone or the text input. Display only; the Studio
   project geometry is never touched here. */

const PART_ALIASES = {
  '屋面': ['屋顶', '顶棚', '折板', '屋盖', '曲线肋骨', '肋骨'],
  '结构框架': ['框架', '刚架', '门架', '建筑结构', '结构柱', '立柱', '支撑柱'],
  '竖向墙体': ['墙体', '格栅', '侧墙', '百叶'],
  '基座平台': ['基座', '台地', '平台', '底座', '基底'],
  '核心筒': ['核心', '设备核', '圆筒', '展陈平台', '展陈台', '内部空间'],
  '阶梯': ['台阶', '楼梯', '踏步'],
  '等高线': ['轮廓线', '等高'],
  '气象流': ['气象', '气流'],
  '低地体素': ['低地'],
  '高地层': ['高地'],
  '海洋底网': ['底网', '海洋'],
  '陆地轮廓': ['陆地'],
  '海岸亮线': ['海岸'],
  '城市光晕': ['光晕'],
  '腹地网格': ['腹地'],
  '行政边界': ['边界'],
  '城市标点': ['标点'],
  '基底线': ['基底'],
  '山体': ['山坡'],
  '水系': ['水面', '河流'],
  '建筑体量': ['楼群', '建筑'],
  '路网': ['道路'],
  '桥梁': ['桥'],
  '原生岛': ['洲岛', '岛']
};

/* Small, deterministic percent reader for spoken/typed amounts such as
   "分解 60%" or "分解百分之六十". Returns null when no explicit amount is
   present, so "分解模型" keeps meaning the complete 100% decomposition. */
function percentAmount(text) {
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const parseCn = (s) => {
    if (/^\d{1,3}$/.test(s)) return Number(s);
    if (s === '一百' || s === '百') return 100;
    const ten = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
    if (ten) return (ten[1] ? digits[ten[1]] : 1) * 10 + (ten[2] ? digits[ten[2]] : 0);
    if (s.length === 1 && Object.prototype.hasOwnProperty.call(digits, s)) return digits[s];
    return NaN;
  };
  const match = text.match(/百分之([零〇一二两三四五六七八九十百\d]{1,3})|(\d{1,3})(?:%|％)/);
  if (!match) return null;
  const value = parseCn(match[1] || match[2]);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value / 100 : null;
}

const ASCII_PARTS = {
  roof: '屋面', frame: '结构框架', wall: '竖向墙体', plinth: '基座平台',
  core: '核心筒', stairs: '阶梯', steps: '阶梯', contours: '等高线',
  buildings: '建筑体量', network: '路网', bridge: '桥梁', water: '水系',
  island: '原生岛', terrain: '山体'
};

function compact(input) {
  return String(input == null ? '' : input)
    .toLowerCase()
    .replace(/[，。,.!?！？、;；:："'“”‘’（）()\[\]【】]/g, ' ')
    .replace(/\s+/g, '');
}

export function spatialPartIndex(text, labels) {
  const s = compact(text);
  if (!s || !Array.isArray(labels)) return -1;
  let best = -1;
  let bestLen = 0;
  for (let i = 0; i < labels.length; i += 1) {
    const label = String(labels[i] || '');
    const words = [label].concat(PART_ALIASES[label] || []);
    for (const word of words) {
      if (word && s.includes(word) && word.length > bestLen) {
        best = i;
        bestLen = word.length;
      }
    }
  }
  if (best >= 0) return best;
  for (const token of Object.keys(ASCII_PARTS)) {
    if (s.includes(token)) {
      const idx = labels.indexOf(ASCII_PARTS[token]);
      if (idx >= 0) return idx;
    }
  }
  return -1;
}

/** Returns a spatial command for the current decomposition profile, or null
    when the utterance belongs to the existing particle command vocabulary. */
export function parseSpatialVoiceCommand(input, info) {
  const text = compact(input);
  if (!text || !info || info.profile === 'none' || !Array.isArray(info.labels) || !info.labels.length) return null;
  const labels = info.labels;

  if (/取消独显|退出独显|关闭独显|取消隔离|结束独显|取消单独显示/.test(text)) {
    return { kind: 'spatial', action: 'isolateOff', message: '取消独显 · 保留当前高亮' };
  }
  if (/显示全部|全部显示|显示所有|显示一切/.test(text)) {
    return { kind: 'spatial', action: 'clear', message: '显示全部构件 · 清除高亮与独显' };
  }
  if (/取消选择|清除选择|取消高亮|清除高亮|清除部件|取消部件/.test(text)) {
    return { kind: 'spatial', action: 'clear', message: '清除部件高亮' };
  }
  if (/重置分解|重置部件|完全恢复|恢复原状|重新开始/.test(text)) {
    return { kind: 'spatial', action: 'reset', message: '重置分解视图 · 完整装配' };
  }
  if (/重组|重新聚合|重新组装|聚合|复原|还原|合拢|合上|拼合|组装|恢复模型|模型恢复/.test(text)) {
    return { kind: 'spatial', action: 'assemble', message: '重组模型 · 恢复完整装配' };
  }
  if (/分解|拆解|解构|展开|分离/.test(text)) {
    const amount = percentAmount(text);
    return {
      kind: 'spatial',
      action: 'explode',
      amount: amount == null ? 1 : amount,
      message: (amount == null ? '分解模型' : '分解模型至 ' + Math.round(amount * 100) + '%') + ' · 保持原有空间关系'
    };
  }

  const wantsIsolate = /独显|隔离|单独显示|仅显示|只显示|只看/.test(text);
  const wantsFocus = /显示|展示|查看|高亮|突出|聚焦|选中|选择|定位/.test(text);
  if (wantsIsolate || wantsFocus) {
    const part = spatialPartIndex(text, labels);
    if (part < 0) return { kind: 'spatial', action: 'error', message: '未识别到该构件，请使用命令栏列出的构件名称' };
    const label = labels[part];
    return {
      kind: 'spatial',
      action: wantsIsolate ? 'isolate' : 'focus',
      part,
      message: wantsIsolate ? '独显 · ' + label : '高亮 · ' + label + '（自动展开）'
    };
  }
  return null;
}
