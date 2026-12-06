// ============================================================================
// 12 色环 × 12 月 × 四季 —— 单一色彩真源
// 季节象限：冬(12,1,2) 冷蓝紫 / 春(3,4,5) 黄绿青 / 夏(6,7,8) 青蓝洋红 / 秋(9,10,11) 紫红橙
// ink: 'dark' 深底浅字 / 'light' 浅底深字
// motif: 季节的几何隐喻，由对应 theme-<season>.css 实现
// ============================================================================

export const SEASONS = {
  winter: { en: 'WINTER', zh: '冬', status: 'COOLING', motif: 'contour' },
  spring: { en: 'SPRING', zh: '春', status: 'INIT', motif: 'diagonal' },
  summer: { en: 'SUMMER', zh: '夏', status: 'OVERLOAD', motif: 'cut' },
  autumn: { en: 'AUTUMN', zh: '秋', status: 'DECAY', motif: 'steel' },
};

// 12 个色相按月份相位排列，季节占据连续象限
export const WHEEL = [
  { m: 1,  en: 'JANUARY',   zh: '一月', season: 'winter', hex: '#7A5CF0', ink: 'dark',  name: 'VIOLET',      note: '静默 · 冷缩' },
  { m: 2,  en: 'FEBRUARY',  zh: '二月', season: 'winter', hex: '#3F7BFF', ink: 'dark',  name: 'COLD-BLUE',   note: '冻结 · 低功耗' },
  { m: 3,  en: 'MARCH',     zh: '三月', season: 'spring', hex: '#A9D93C', ink: 'light', name: 'CHARTREUSE',  note: '初始化 · 上行' },
  { m: 4,  en: 'APRIL',     zh: '四月', season: 'spring', hex: '#3FCB74', ink: 'light', name: 'GREEN',       note: '生长 · 分叉' },
  { m: 5,  en: 'MAY',       zh: '五月', season: 'spring', hex: '#1EC9B2', ink: 'light', name: 'TEAL',        note: '扩散 · 同步' },
  { m: 6,  en: 'JUNE',      zh: '六月', season: 'summer', hex: '#11C6DC', ink: 'dark',  name: 'CYAN',        note: '高能 · 充能' },
  { m: 7,  en: 'JULY',      zh: '七月', season: 'summer', hex: '#1F6BFF', ink: 'dark',  name: 'ELECTRIC',    note: '过载 · 峰值' },
  { m: 8,  en: 'AUGUST',    zh: '八月', season: 'summer', hex: '#E0409B', ink: 'dark',  name: 'MAGENTA',     note: '极限 · 报警' },
  { m: 9,  en: 'SEPTEMBER', zh: '九月', season: 'autumn', hex: '#A24ADC', ink: 'dark',  name: 'VIOLET-RED',  note: '衰减 · 卸载' },
  { m: 10, en: 'OCTOBER',   zh: '十月', season: 'autumn', hex: '#D2325A', ink: 'dark',  name: 'CRIMSON',     note: '警告 · 校准' },
  { m: 11, en: 'NOVEMBER',  zh: '十一月', season: 'autumn', hex: '#E8452B', ink: 'light', name: 'SIGNAL-RED', note: '余温 · 回收' },
  { m: 12, en: 'DECEMBER',  zh: '十二月', season: 'winter', hex: '#C0396E', ink: 'dark',  name: 'RED-VIOLET',  note: '冷却 · 归档' },
];

export const INK = {
  dark:  { bg: '#0B0B0C', ink: '#F5F6F4', mute: '#7E8489', line: 'rgba(245,246,244,.18)', panel: '#111214' },
  light: { bg: '#F8F9FA', ink: '#0B0B0C', mute: '#5F6469', line: 'rgba(11,11,12,.22)',    panel: '#ECEDEE' },
};

export function wheelFor(month) { return WHEEL[(month - 1 + 12) % 12]; }

/** 生成 <html style="..."> 上的内联变量串 */
export function cssVars(month) {
  const w = wheelFor(month), c = INK[w.ink];
  return `--bg:${c.bg};--ink:${c.ink};--mute:${c.mute};--line:${c.line};--panel:${c.panel};--accent:${w.hex}`;
}
