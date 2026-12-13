/**
 * V6.0a 版本校验回归：新海报必须等于当前 V5_VERSION，历史合法 V5 版本仍可读；
 * 缺失标记、错误版本、模拟天气、不完整海报都不能通过当日完整性校验。
 * 用法：node scripts/version_guard_test.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { V5_VERSION } from './v5/engine.mjs';
import {
  isLegalV5Version, posterVersionErrors, posterContentErrors, validateDayArchive,
} from './generate_daily.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
let failed = 0;
function ok(name, fn) {
  try { fn(); passed += 1; console.log('  ok   ' + name); } catch (e) {
    failed += 1; console.log('  FAIL ' + name + ' — ' + (e && e.message)); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
}
function truthy(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

const HEALTHY = [
  '<!doctype html><html lang="zh-CN" data-engine="__VER__" data-wx-ready="1"',
  ' data-weather-source="open-meteo" data-score="92">',
  '<body>湿度 72% · 体感 6°C · 高 9°C · 低 3°C</body></html>',
].join('');

function healthy(version) { return HEALTHY.replace('__VER__', version || V5_VERSION); }

const TODAY = '2026-12-13';
const manifest = JSON.parse(readFileSync(join(ROOT, 'archive', 'manifest.json'), 'utf8'));

ok('engine version is a legal V5 version', () => {
  truthy(isLegalV5Version(V5_VERSION), 'V5_VERSION=' + V5_VERSION);
  eq(isLegalV5Version('5.0.2'), true, 'historical 5.0.2 must stay legal');
  eq(isLegalV5Version('4.9.9'), false);
  eq(isLegalV5Version('5.3'), false);
  eq(isLegalV5Version(''), false);
  eq(isLegalV5Version(null), false);
});

ok('healthy poster passes version + content checks', () => {
  eq(posterVersionErrors(healthy(), { engine: V5_VERSION }, V5_VERSION).length, 0);
  eq(posterContentErrors(healthy()).length, 0);
});

ok('missing engine marker is rejected', () => {
  const errs = posterVersionErrors('<html data-wx-ready="1"></html>', null, V5_VERSION);
  truthy(errs.some(e => /缺少 V5 引擎标记/.test(e)), errs.join(' | '));
});

ok('wrong engine version is rejected for new posters', () => {
  const errs = posterVersionErrors(healthy('5.0.2'), { engine: '5.0.2' }, V5_VERSION);
  truthy(errs.some(e => /与当前 .* 不一致/.test(e)), errs.join(' | '));
  const bad = posterVersionErrors(healthy('4.9.9'), null, V5_VERSION);
  truthy(bad.some(e => /不是合法 V5/.test(e)), bad.join(' | '));
});

ok('manifest engine must equal the HTML marker', () => {
  const errs = posterVersionErrors(healthy(), { engine: '5.0.2' }, V5_VERSION);
  truthy(errs.some(e => /manifest engine .* 不一致/.test(e)), errs.join(' | '));
});

ok('simulated weather is rejected', () => {
  const errs = posterContentErrors(healthy().replace('open-meteo', 'lab-simulated'));
  truthy(errs.some(e => /天气来源不是真实接口/.test(e)), errs.join(' | '));
});

ok('incomplete poster is rejected', () => {
  const noClose = healthy().replace('</html>', '');
  truthy(posterContentErrors(noClose).some(e => /未完整闭合/.test(e)));
  const pending = healthy().replace('data-score="92"', 'data-score="pending"');
  truthy(posterContentErrors(pending).some(e => /评分未落盘/.test(e)));
  const dry = healthy().replace('data-wx-ready="1"', 'data-wx-ready="0"');
  truthy(posterContentErrors(dry).some(e => /天气未就绪/.test(e)));
});

ok('missing slots / manifest entries are rejected', () => {
  const r = validateDayArchive(TODAY, [{ date: TODAY, file: 'poster_20261213.html', style: 'minimalism' }]);
  eq(r.ok, false);
  truthy(r.errors.some(e => /manifest 缺少当日记录/.test(e)), r.errors.join(' | '));
});

ok('latest current-version archive day passes the current-version gate', () => {
  const dated = (manifest.entries || []).filter(e => e && e.engine === V5_VERSION && e.date);
  if (!dated.length) {
    /* 尚无当前版本归档（首次 V5.4 发布前）：此检查待到首日归档后再发挥作用 */
    return;
  }
  const latestDate = dated.map(e => e.date).sort().pop();
  const files = dated.filter(e => e.date === latestDate && (e.module || 'WEATHER') === 'WEATHER')
    .sort((a, b) => Number(a.slot || 1) - Number(b.slot || 1));
  eq(files.length, 3, latestDate + ' should have 3 current-version posters');
  for (const entry of files) {
    const f = entry.file;
    const p = join(ROOT, 'archive', f);
    truthy(existsSync(p), 'missing local poster ' + f);
    const html = readFileSync(p, 'utf8');
    const m = /data-engine="([^"]+)"/.exec(html);
    eq(m && m[1], V5_VERSION, f + ' engine');
    eq(entry.engine, V5_VERSION, f + ' manifest engine');
    eq(posterVersionErrors(html, entry, V5_VERSION).length, 0, f + ' version check');
    eq(posterContentErrors(html).length, 0, f + ' content check');
  }
  const day = validateDayArchive(latestDate, manifest.entries || []);
  eq(day.ok, true, day.errors.join(' | '));
  eq(day.files.length, 3);
  eq(day.styles.length, 3);
});

ok('historical 5.0.x posters remain readable legacy V5', () => {
  const old = (manifest.entries || []).find(e => e && e.engine && e.engine !== V5_VERSION);
  truthy(old, 'expected a historical 5.0.x entry');
  truthy(isLegalV5Version(old.engine), old.engine);
  const p = join(ROOT, 'archive', old.file);
  truthy(existsSync(p), 'historical poster missing ' + old.file);
  const m = /data-engine="([^"]+)"/.exec(readFileSync(p, 'utf8'));
  eq(m && m[1], old.engine, old.file + ' html/manifest engine');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
