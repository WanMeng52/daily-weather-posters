const url = 'https://cdn.jsdelivr.net/npm/aplayer@1.10.0/dist/APlayer.min.js';
const t = await (await fetch(url)).text();
for (const key of ['aplayer-narrow', 'offsetWidth']) {
  let i = -1, n = 0;
  while ((i = t.indexOf(key, i + 1)) !== -1 && n < 4) {
    console.log(`--- ${key} @${i} ---`);
    console.log(t.slice(Math.max(0, i - 220), i + 260));
    n++;
  }
}
console.log('len', t.length);
