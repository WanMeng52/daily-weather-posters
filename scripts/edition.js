const $ = id => document.getElementById(id);
const gallery = $('gallery');
const picker = $('day');
const today = new Intl.DateTimeFormat('en-CA', {
  year:'numeric', month:'2-digit', day:'2-digit', timeZone:'Asia/Shanghai'
}).format(new Date());

// Only complete, already released sets from the site's own archive.
function editions(entries) {
  const groups = new Map();
  for (const {date, file, slot, ...meta} of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || ![1,2,3].includes(slot)) continue;
    if (file !== 'poster_' + date.replaceAll('-', '') + (slot === 1 ? '' : '-' + slot) + '.html') continue;
    if (!groups.has(date)) groups.set(date, new Map());
    groups.get(date).set(slot, {file, slot, ...meta});
  }
  return [...groups].filter(([,set]) => set.size === 3).sort(([a],[b]) => b.localeCompare(a));
}

// Keep the poster's original typography and aspect ratio at every screen size.
const resize = new ResizeObserver(records => {
  for (const {target, contentRect} of records) {
    target.firstChild.style.transform = 'scale(' + contentRect.width / 560 + ')';
  }
});
function work({file, slot, styleZh, styleName}) {
  const link = document.createElement('a');
  link.href = 'archive/' + file;
  const art = document.createElement('span');
  art.className = 'art';
  const frame = document.createElement('iframe');
  frame.width = 560;
  frame.height = 996;
  frame.tabIndex = -1;
  frame.title = styleZh || styleName || '海报 ' + slot;
  frame.setAttribute('aria-hidden','true');
  frame.setAttribute('sandbox','allow-same-origin');
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc || !doc.querySelector('.p,.xp')) {
      art.textContent = '打开原作 ↗';
      return;
    }
    const style = doc.createElement('style');
    style.textContent = `
      html,body,body.has-site-nav,.xstage{padding:0!important;margin:0!important;min-height:0!important;overflow:hidden!important}
      .site-nav{display:none!important}
      .p,.xp{width:560px!important;height:996px!important;border-radius:0!important}
      *,*::before,*::after{animation:none!important}
    `;
    doc.head.append(style);
    frame.classList.add('ready');
  });
  frame.src = link.href;
  art.append(frame);
  resize.observe(art);
  const caption = document.createElement('span');
  caption.className = 'caption';
  const num = document.createElement('span');
  num.textContent = '0' + slot;
  caption.append(num, frame.title);
  link.append(art, caption);
  return link;
}

function showSelection() {
  const center = gallery.clientWidth / 2;
  let closest = Infinity, active = 0;
  [...gallery.children].forEach((el,i) => {
    const rect = el.getBoundingClientRect();
    const distance = Math.abs(rect.left + rect.width/2 - center);
    if (distance < closest) { closest = distance; active = i; }
  });
  [...$('steps').children].forEach((b,i) => {
    if (i === active) b.setAttribute('aria-current','true');
    else b.removeAttribute('aria-current');
  });
}

function start(sets) {
  if (!sets.length) throw new Error('No complete set');
  sets.forEach(([d]) => picker.add(new Option(d,d)));
  function display(index, pin = true) {
    const [date, items] = sets[index];
    const festive = date.endsWith('-12-25');
    const title = festive ? '圣诞三联作' : '一日三作';
    document.body.classList.toggle('festive',festive);
    document.querySelector('h1').textContent = title;
    document.title = date + ' · ' + title + ' · HJ.FORM';
    picker.selectedIndex = index;
    $('older').disabled = index === sets.length - 1;
    $('newer').disabled = index === 0;
    const w = items.get(1).weather || {};
    $('weather').textContent = ['长沙', w.cond, Number.isFinite(w.temp) && w.temp+'°C',
      Number.isFinite(w.hum) && '湿度 '+w.hum+'%'].filter(Boolean).join('　');
    $('status').textContent = '';
    resize.disconnect();
    gallery.replaceChildren(...[1,2,3].map(i => work(items.get(i))));
    gallery.scrollLeft = 0;
    showSelection();
    if (pin) history.replaceState(null,'','?date=' + date);
  }
  for (let i=0; i<3; i++) {
    const step = document.createElement('button');
    step.textContent = '0' + (i+1);
    step.setAttribute('aria-label','查看第 ' + (i+1) + ' 张');
    step.onclick = () => gallery.children[i].scrollIntoView({
      block:'nearest',inline:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'
    });
    $('steps').append(step);
  }
  gallery.addEventListener('scroll',showSelection,{passive:true});
  window.addEventListener('resize',showSelection);
  $('older').onclick = () => display(picker.selectedIndex + 1);
  $('newer').onclick = () => display(picker.selectedIndex - 1);
  picker.onchange = () => display(picker.selectedIndex);
  $('copy').onclick = async () => {
    try {
      const url = new URL(location.href);
      url.searchParams.set('date',picker.value);
      await navigator.clipboard.writeText(url.href);
      $('status').textContent = '已复制本期链接';
    } catch {
      history.replaceState(null,'','?date=' + picker.value);
      $('status').textContent = '请复制地址栏中的链接';
    }
  };
  document.querySelector('.controls').hidden = false;
  const requested = new URLSearchParams(location.search).get('date');
  const index = sets.findIndex(([d]) => d === requested);
  display(Math.max(index,0),false);
  if (requested && index < 0) $('status').textContent = '该期暂未集齐，已显示最近一期。';
}

fetch('manifest.json',{cache:'no-cache'}).then(r => {
  if (!r.ok) throw new Error('Manifest unavailable');
  return r.json();
}).then(data => start(editions(data.entries))).catch(() => {
  $('weather').textContent = '暂时无法展示三联作，请稍后刷新或前往归档。';
});
