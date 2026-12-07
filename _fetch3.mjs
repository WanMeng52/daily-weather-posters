const ap = await (await fetch('https://cdn.jsdelivr.net/npm/aplayer@1.10.0/dist/APlayer.min.js')).text();
for (const key of ['mini:', 'options.mini', '.mini', 'setMode(']) {
  let i = -1, n = 0;
  console.log(`\n##### ${key}`);
  while ((i = ap.indexOf(key, i + 1)) !== -1 && n < 6) {
    console.log(`@${i}: ` + ap.slice(Math.max(0, i - 180), i + 220));
    n++;
  }
}
const mt = await (await fetch('https://unpkg.com/meting@2/dist/Meting.min.js')).text();
console.log('\n===== METING INIT =====');
console.log(mt.slice(0, 2700));
