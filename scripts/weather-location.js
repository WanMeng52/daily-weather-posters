/* ==========================================================================
   HJ-POSTER V5.2.1 · weather-location.js
   访客天气预报的唯一城市来源：
   - 默认固定长沙，不做 IP 地理定位；
   - 手动选择城市（内置城市 + Open-Meteo 免费地名检索）；
   - 浏览器授权定位（navigator.geolocation + 免费反向地理编码）；
   - localStorage 记忆选择；授权/网络失败回退长沙。
   纯 Vanilla，无密钥、无后端。Node 下只导出纯函数用于回归测试。
   ========================================================================== */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HJ_WEATHER = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var STORE_KEY = 'hj-weather-city';

  /* 默认城市：与每日海报生成器共用同一坐标与时区。 */
  var DEFAULT_CITY = {
    id: 'changsha',
    zh: '长沙',
    en: 'Changsha',
    lat: 28.1941,
    lon: 112.9823,
    tz: 'Asia/Shanghai'
  };

  /* 内置常用城市：离线也能切换，不依赖任何搜索接口。 */
  var CITIES = [
    DEFAULT_CITY,
    { id: 'beijing', zh: '北京', en: 'Beijing', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' },
    { id: 'shanghai', zh: '上海', en: 'Shanghai', lat: 31.2304, lon: 121.4737, tz: 'Asia/Shanghai' },
    { id: 'guangzhou', zh: '广州', en: 'Guangzhou', lat: 23.1291, lon: 113.2644, tz: 'Asia/Shanghai' },
    { id: 'shenzhen', zh: '深圳', en: 'Shenzhen', lat: 22.5431, lon: 114.0579, tz: 'Asia/Shanghai' },
    { id: 'hangzhou', zh: '杭州', en: 'Hangzhou', lat: 30.2741, lon: 120.1551, tz: 'Asia/Shanghai' },
    { id: 'chengdu', zh: '成都', en: 'Chengdu', lat: 30.5728, lon: 104.0668, tz: 'Asia/Shanghai' },
    { id: 'chongqing', zh: '重庆', en: 'Chongqing', lat: 29.5630, lon: 106.5516, tz: 'Asia/Shanghai' },
    { id: 'wuhan', zh: '武汉', en: 'Wuhan', lat: 30.5928, lon: 114.3055, tz: 'Asia/Shanghai' },
    { id: 'nanjing', zh: '南京', en: 'Nanjing', lat: 32.0603, lon: 118.7969, tz: 'Asia/Shanghai' },
    { id: 'xian', zh: '西安', en: "Xi'an", lat: 34.3416, lon: 108.9398, tz: 'Asia/Shanghai' },
    { id: 'tianjin', zh: '天津', en: 'Tianjin', lat: 39.3434, lon: 117.3616, tz: 'Asia/Shanghai' },
    { id: 'suzhou', zh: '苏州', en: 'Suzhou', lat: 31.2989, lon: 120.5853, tz: 'Asia/Shanghai' },
    { id: 'qingdao', zh: '青岛', en: 'Qingdao', lat: 36.0671, lon: 120.3826, tz: 'Asia/Shanghai' },
    { id: 'xiamen', zh: '厦门', en: 'Xiamen', lat: 24.4798, lon: 118.0894, tz: 'Asia/Shanghai' },
    { id: 'kunming', zh: '昆明', en: 'Kunming', lat: 25.0389, lon: 102.7183, tz: 'Asia/Shanghai' },
    { id: 'harbin', zh: '哈尔滨', en: 'Harbin', lat: 45.8038, lon: 126.5350, tz: 'Asia/Shanghai' },
    { id: 'urumqi', zh: '乌鲁木齐', en: 'Urumqi', lat: 43.8256, lon: 87.6168, tz: 'Asia/Shanghai' },
    { id: 'lhasa', zh: '拉萨', en: 'Lhasa', lat: 29.6520, lon: 91.1721, tz: 'Asia/Shanghai' },
    { id: 'haikou', zh: '海口', en: 'Haikou', lat: 20.0442, lon: 110.1999, tz: 'Asia/Shanghai' }
  ];

  var WHITELIST = CITIES.slice();

  function cloneCity(c) {
    return { id: c.id, zh: c.zh, en: c.en, lat: c.lat, lon: c.lon, tz: c.tz || 'Asia/Shanghai' };
  }

  function clampLat(v) {
    var n = Number(v);
    if (!isFinite(n)) return null;
    return Math.max(-90, Math.min(90, n));
  }

  function clampLon(v) {
    var n = Number(v);
    if (!isFinite(n)) return null;
    return Math.max(-180, Math.min(180, n));
  }

  /* 把任意来源（内置项 / 地理编码 / 反向编码 / 存档）规范成统一结构。 */
  function normalizeCity(input) {
    if (!input) return null;
    if (typeof input === 'string') {
      var hit = WHITELIST.filter(function (c) { return c.id === input; })[0];
      return hit ? cloneCity(hit) : null;
    }
    var lat = clampLat(input.lat != null ? input.lat : input.latitude);
    var lon = clampLon(input.lon != null ? input.lon : input.longitude);
    if (lat == null || lon == null) return null;
    var zh = String(input.zh || input.name || input.city || input.locality || '').trim();
    var en = String(input.en || input.nameEn || input.city || input.locality || '').trim();
    if (!zh && !en) return null;
    var id = String(input.id || en || zh).toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'point';
    return {
      id: id,
      zh: zh || en,
      en: en || zh,
      lat: Math.round(lat * 1e4) / 1e4,
      lon: Math.round(lon * 1e4) / 1e4,
      tz: String(input.tz || input.timezone || '').trim() || 'auto'
    };
  }

  function distanceKm(a, b) {
    if (!a || !b) return Infinity;
    var R = 6371;
    var toRad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toRad;
    var dLon = (b.lon - a.lon) * toRad;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad)
      * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  /* 反向地理编码失败时，用最近的内置城市兜底（80km 内才认领）。 */
  function nearestCity(lat, lon, limitKm) {
    var p = normalizeCity({ zh: 'point', en: 'point', lat: lat, lon: lon });
    if (!p) return null;
    var best = null;
    var bestD = Infinity;
    WHITELIST.forEach(function (c) {
      var d = distanceKm(p, c);
      if (d < bestD) { bestD = d; best = c; }
    });
    if (!best || bestD > (limitKm == null ? 80 : limitKm)) return null;
    return cloneCity(best);
  }

  function defaultCity() { return cloneCity(DEFAULT_CITY); }

  function getStorage(store) {
    if (store) return store;
    try { return root.localStorage || null; } catch (e) { return null; }
  }

  /* localStorage 先认白名单城市；定位得到的自定义城市只校验坐标范围，防止脏数据。 */
  function readSaved(store) {
    var s = getStorage(store);
    if (!s) return null;
    try {
      var raw = s.getItem(STORE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj) return null;
      if (obj.id) {
        var hit = WHITELIST.filter(function (c) { return c.id === obj.id; })[0];
        if (hit && Math.abs(hit.lat - Number(obj.lat)) < 0.01
          && Math.abs(hit.lon - Number(obj.lon)) < 0.01) return cloneCity(hit);
        /* 白名单 id 但坐标被改写 → 丢弃，回退长沙 */
        if (hit) return null;
      }
      var lat = Number(obj.lat);
      var lon = Number(obj.lon);
      if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return null;
      return normalizeCity(obj) || null;
    } catch (e) { return null; }
  }

  function saveCity(city, store) {
    var n = normalizeCity(city);
    if (!n) return null;
    var s = getStorage(store);
    if (s) {
      try { s.setItem(STORE_KEY, JSON.stringify(n)); } catch (e) { /* 隐私模式忽略 */ }
    }
    return n;
  }

  function clearSaved(store) {
    var s = getStorage(store);
    if (!s) return;
    try { s.removeItem(STORE_KEY); } catch (e) { /* 忽略 */ }
  }

  function resolveCity(store) { return readSaved(store) || defaultCity(); }

  function displayName(city) {
    var c = normalizeCity(city) || defaultCity();
    var zh = c.zh && /[^\x00-\x7f]/.test(c.zh) ? c.zh : '';
    return zh || c.en || c.zh;
  }

  function tabName(city) {
    var c = normalizeCity(city) || defaultCity();
    return String(c.en || c.zh).toUpperCase();
  }

  // Only verified Open-Meteo responses enter this cache. Never cache a UI preset.
  const pending = new Map();
  const snapshotKey = 'hj-weather-live-v1';
  function valid(json) {
    return Number.isFinite(json?.current?.temperature_2m);
  }
  function snapshot(city) {
    const url = weatherUrl(city);
    if (pending.has(url)) return pending.get(url);
    const store = getStorage();
    try {
      const saved = JSON.parse(store.getItem(snapshotKey));
      const age = Date.now() - saved.time;
      if (saved.url === url && age >= 0 && age < 300000 && valid(saved.json)) return Promise.resolve(saved);
    } catch (_) { /* Storage may be unavailable. */ }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const request = Promise.resolve().then(() => root.fetch(url, {
      cache: 'no-store', signal: controller.signal
    })).then(r => {
      if (!r.ok) throw Error('HTTP ' + r.status);
      return r.json();
    }).then(json => {
      if (!valid(json)) throw Error('Missing current temperature');
      const value = { url, json, time: Date.now() };
      try { if (weatherUrl(resolveCity()) === url) store.setItem(snapshotKey, JSON.stringify(value)); } catch (_) {}
      return value;
    }).finally(() => { clearTimeout(timer); pending.delete(url); });
    pending.set(url, request);
    return request;
  }

  function weatherUrl(city) {
    var c = normalizeCity(city) || defaultCity();
    return 'https://api.open-meteo.com/v1/forecast'
      + '?latitude=' + c.lat + '&longitude=' + c.lon
      + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,'
      + 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,precipitation,'
      + 'snowfall,visibility,weather_code'
      + '&hourly=temperature_2m'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,'
      + 'precipitation_probability_max,wind_speed_10m_max,snowfall_sum,wind_gusts_10m_max'
      + '&forecast_days=7&timezone=auto';
  }

  /* WMO 天气代码 → V4.6.8 / 粒子场共用的六种天气。 */
  function wxOf(code) {
    if (code == null || code === '') return 'clouds';
    var c = Number(code);
    if (!isFinite(c)) return 'clouds';
    if (c === 0) return 'clear';
    if (c <= 3) return 'clouds';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 51 && c <= 67) return 'rain';
    if (c >= 71 && c <= 77) return 'snow';
    if (c >= 80 && c <= 82) return 'rain';
    if (c >= 85 && c <= 86) return 'snow';
    if (c >= 95) return 'storm';
    return 'clouds';
  }

  /* Open-Meteo daily → 与 current 同构的七日预览（访客实时坐标）。 */
  function finiteOrNull(value) {
    if (value == null || value === '') return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function mapDailyForecast(json) {
    var d = (json && json.daily) || {};
    var dates = d.time || [];
    var codes = d.weather_code || [];
    var highs = d.temperature_2m_max || [];
    var lows = d.temperature_2m_min || [];
    var pops = d.precipitation_probability_max || [];
    var winds = d.wind_speed_10m_max || [];
    var snows = d.snowfall_sum || [];
    var gusts = d.wind_gusts_10m_max || [];
    var out = [];
    for (var i = 0; i < dates.length && i < 7; i++) {
      if (!dates[i]) continue;
      var code = finiteOrNull(codes[i]);
      var hi = finiteOrNull(highs[i]);
      var lo = finiteOrNull(lows[i]);
      out.push({
        date: String(dates[i]),
        code: code,
        wx: wxOf(code),
        hi: hi,
        lo: lo,
        temp: hi,
        precip: finiteOrNull(pops[i]),
        precipProb: finiteOrNull(pops[i]),
        snow: finiteOrNull(snows[i]),
        gust: finiteOrNull(gusts[i]),
        wind: finiteOrNull(winds[i])
      });
    }
    return out;
  }

  function searchUrl(query) {
    return 'https://geocoding-api.open-meteo.com/v1/search?name='
      + encodeURIComponent(String(query || '').slice(0, 60))
      + '&count=6&language=zh&format=json';
  }

  function reverseUrl(lat, lon) {
    return 'https://api.bigdatacloud.net/data/reverse-geocode-client'
      + '?latitude=' + encodeURIComponent(lat)
      + '&longitude=' + encodeURIComponent(lon)
      + '&localityLanguage=zh';
  }

  /* Open-Meteo 地理编码结果 → 城市。只接受真实坐标，拒绝空结果。 */
  function mapSearch(json) {
    var list = (json && json.results) || [];
    var out = [];
    list.forEach(function (r) {
      var c = normalizeCity({
        id: r.id != null ? 'g' + r.id : (r.name || ''),
        zh: r.name || '',
        en: r.name || '',
        lat: r.latitude, lon: r.longitude, tz: r.timezone
      });
      if (!c) return;
      var dup = out.some(function (o) {
        return o.id === c.id || distanceKm(o, c) < 1;
      });
      if (!dup) {
        c.region = [r.admin1, r.country].filter(Boolean).join(' · ');
        out.push(c);
      }
    });
    return out;
  }

  function mapReverse(json, lat, lon) {
    var j = json || {};
    var c = normalizeCity({
      zh: j.city || j.locality || j.principalSubdivision || '',
      en: j.city || j.locality || j.principalSubdivision || '',
      lat: lat, lon: lon,
      tz: j.timeZone || ''
    });
    if (c) c.label = [j.city || j.locality, j.principalSubdivision, j.countryName]
      .filter(Boolean).join(' · ');
    return c;
  }

  return {
    STORE_KEY: STORE_KEY,
    DEFAULT_CITY: DEFAULT_CITY,
    CITIES: CITIES,
    defaultCity: defaultCity,
    normalizeCity: normalizeCity,
    nearestCity: nearestCity,
    distanceKm: distanceKm,
    readSaved: readSaved,
    saveCity: saveCity,
    clearSaved: clearSaved,
    resolveCity: resolveCity,
    displayName: displayName,
    tabName: tabName,
    weatherUrl: weatherUrl,
    snapshot: snapshot,
    snapshotKey: snapshotKey,
    wxOf: wxOf,
    mapDailyForecast: mapDailyForecast,
    searchUrl: searchUrl,
    reverseUrl: reverseUrl,
    mapSearch: mapSearch,
    mapReverse: mapReverse
  };
});
