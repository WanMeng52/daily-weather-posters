/**
 * V5.2.1 气象定位回归：默认长沙、取消 IP 定位、城市记忆/定位回退、
 * 天气与 Three.js 场景共用同一城市数据。
 * 静态 + 纯函数测试，不访问网络、不启动浏览器。
 * 用法：node scripts/weather_location_test.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const W = require('../scripts/weather-location.js');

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

const INDEX = readFileSync(join(ROOT, 'index.html'), 'utf8');
const MAIN = readFileSync(join(ROOT, 'scripts/main.js'), 'utf8');
const GEN = readFileSync(join(ROOT, 'scripts/generate_daily.mjs'), 'utf8');
const PICKER = readFileSync(join(ROOT, 'scripts/city-picker.js'), 'utf8');

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

ok('default city is Changsha', () => {
  const c = W.defaultCity();
  eq(c.id, 'changsha');
  eq(c.zh, '长沙');
  eq(c.lat, 28.1941);
});

ok('no saved choice resolves to Changsha', () => {
  eq(W.resolveCity(memStore()).id, 'changsha');
});

ok('saved city is remembered across reads', () => {
  const s = memStore();
  W.saveCity(W.normalizeCity({ zh: '北京', en: 'Beijing', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' }), s);
  eq(W.resolveCity(s).id, 'beijing');
  eq(W.displayName(W.resolveCity(s)), '北京');
  eq(W.tabName(W.resolveCity(s)), 'BEIJING');
});

ok('legacy/custom coordinates still remembered (geolocation result)', () => {
  const s = memStore();
  s.setItem('hj-weather-city', JSON.stringify({ id: 'custom-x', zh: '湘潭', en: 'Xiangtan', lat: 27.83, lon: 112.94, tz: 'auto' }));
  const c = W.resolveCity(s);
  eq(c.zh, '湘潭');
  eq(c.tz, 'auto');
});

ok('corrupt or out-of-range saved data falls back to Changsha', () => {
  const s = memStore();
  s.setItem('hj-weather-city', '{not json');
  eq(W.resolveCity(s).id, 'changsha');
  s.setItem('hj-weather-city', JSON.stringify({ id: 'changsha', lat: 0, lon: 0 }));
  eq(W.resolveCity(s).id, 'changsha');
  s.setItem('hj-weather-city', JSON.stringify({ zh: 'bad', lat: 200, lon: 500 }));
  eq(W.resolveCity(s).lat, 28.1941);
});

ok('clearSaved removes the choice', () => {
  const s = memStore();
  W.saveCity(W.defaultCity(), s);
  W.clearSaved(s);
  eq(s.getItem('hj-weather-city'), null);
});

ok('normalizeCity clamps coordinates and slugs id', () => {
  const c = W.normalizeCity({ zh: '测试 城市', lat: 123, lon: -200 });
  eq(c.lat, 90);
  eq(c.lon, -180);
  truthy(/^[a-z0-9-]+$/.test(c.id), 'id should be slug: ' + c.id);
});

ok('nearestCity claims only the 80km neighbourhood', () => {
  eq(W.nearestCity(28.19, 112.98).id, 'changsha');
  eq(W.nearestCity(0, 0), null);
});

ok('weather URL carries city coordinates and auto timezone', () => {
  const u = W.weatherUrl(W.defaultCity());
  truthy(u.indexOf('latitude=28.1941') > 0, u);
  truthy(u.indexOf('longitude=112.9823') > 0, u);
  truthy(u.indexOf('timezone=auto') > 0, u);
  truthy(u.indexOf('current=') > 0, u);
});

ok('search + reverse mapping keep stable unique ids', () => {
  const items = W.mapSearch({ results: [
    { id: 1, name: '长沙', latitude: 28.19, longitude: 112.98, admin1: '湖南', country: '中国', timezone: 'Asia/Shanghai' },
    { id: 2, name: '长沙', latitude: 28.195, longitude: 112.985, admin1: '湖南', country: '中国', timezone: 'Asia/Shanghai' },
    { id: 3, name: '湘潭', latitude: 27.83, longitude: 112.94, admin1: '湖南', country: '中国', timezone: 'Asia/Shanghai' }
  ] });
  eq(items.length, 2);
  truthy(items[0].region.indexOf('湖南') === 0);
  const r = W.mapReverse({ city: '岳麓区', locality: '长沙', principalSubdivision: '湖南', timeZone: 'Asia/Shanghai' }, 28.2, 112.9);
  eq(r.zh, '岳麓区');
  eq(r.tz, 'Asia/Shanghai');
});

ok('home page defaults to Changsha and offers the switch entry', () => {
  truthy(/id="loc-switch"/.test(INDEX), 'loc-switch button missing');
  truthy(/data-i18n="loc_city">长沙</.test(INDEX), 'default label should be 长沙');
  truthy(INDEX.indexOf('scripts/weather-location.js') < INDEX.indexOf('scripts/city-picker.js'), 'weather-location must load before city-picker');
  truthy(INDEX.indexOf('scripts/city-picker.js') < INDEX.indexOf('scripts/main.js'), 'city-picker must load before main');
});

ok('IP geolocation is removed from the weather path', () => {
  truthy(MAIN.indexOf('ipwho.is') === -1, 'main.js still calls ipwho.is');
  truthy(MAIN.indexOf('get.geojs.io') === -1, 'main.js still calls geojs');
  truthy(MAIN.indexOf('bootCityWeather') > 0, 'main.js should boot city weather');
  truthy(MAIN.indexOf('hj:citychange') > 0, 'main.js should react to city changes');
  truthy(PICKER.indexOf('navigator.geolocation') > 0, 'picker should use browser geolocation');
  truthy(/fallbackToChangsha/.test(PICKER), 'picker must fall back to Changsha');
  truthy(/localStorage|HJ_WEATHER/.test(PICKER), 'picker must persist via weather-location');
});

ok('daily generator is pinned to Changsha coordinates and exports city env', () => {
  truthy(/const CITY = \{ id: 'changsha', zh: '长沙'/.test(GEN), 'CITY constant missing');
  truthy(GEN.indexOf('latitude=${CITY.lat}&longitude=${CITY.lon}') > 0, 'forecast URL not pinned to CITY');
  truthy(GEN.indexOf('api.open-meteo.com/v1/forecast') > 0);
  truthy(/city: CITY\.zh,[\s\S]{0,200}lat: CITY\.lat/.test(GEN), 'environment.json should carry city/lat/lon/timezone');
  truthy(GEN.indexOf('timezone: CITY.tz') > 0, 'environment.json should carry timezone');
  truthy(GEN.indexOf('ipwho.is') === -1, 'generator must not use IP geolocation');
});

ok('city change refreshes weather, timezone and the Three scene together', () => {
  truthy(/timezone: \(w && w\.timezone\) \|\| c\.tz/.test(MAIN), 'env should carry forecast timezone');
  truthy(/applyEnvironment\(env\)/.test(MAIN), 'city weather should reuse applyEnvironment');
  truthy(/hj:environment/.test(MAIN), 'Three scene subscribes to hj:environment');
  truthy(/engine\.setWeather/.test(readFileSync(join(ROOT, 'scripts/boot.js'), 'utf8')), 'scene must receive env');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
