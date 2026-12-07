const ap = await (await fetch('https://cdn.jsdelivr.net/npm/aplayer@1.10.0/dist/APlayer.min.js')).text();
const mt = await (await fetch('https://unpkg.com/meting@2/dist/Meting.min.js')).text();
console.log('=== APlayer audio creation ===');
for (const key of ['createElement("audio")', 'new Audio', 'this.audio=', 'events.trigger("play")', 'trigger("pause")', 'trigger("ended")']) {
  let i = ap.indexOf(key);
  console.log(`\n[${key}] @${i}`);
  if (i >= 0) console.log(ap.slice(Math.max(0, i - 300), i + 400));
}
console.log('\n=== Meting config/mini ===');
for (const key of ['mini', 'fixed', 'narrow', 'new APlayer', 'this.aplayer']) {
  let i = -1, n = 0;
  while ((i = mt.indexOf(key, i + 1)) !== -1 && n < 3) {
    console.log(`\n[${key}] @${i}`);
    console.log(mt.slice(Math.max(0, i - 250), i + 300));
    n++;
  }
}
console.log('\nmt len', mt.length, 'ap len', ap.length);
