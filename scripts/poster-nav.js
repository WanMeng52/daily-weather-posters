/* POSTER-NAV · 在海报页左上角注入固定「返回画廊」按钮
   在详情查看器 iframe 内不注入（查看器自带返回按钮） */
(function () {
  'use strict';
  if (window.self !== window.top) return;

  var css = [
    '.pnav-back{position:fixed;top:16px;left:16px;z-index:9999;',
    'display:inline-flex;align-items:center;padding:8px 13px;',
    'font-family:"JetBrains Mono","SF Mono",Consolas,monospace;',
    'font-size:10px;letter-spacing:.08em;color:#F5F6F4;text-decoration:none;',
    'background:rgba(8,9,10,.66);border:1px solid rgba(245,246,244,.18);',
    'backdrop-filter:blur(7px);',
    'transition:border-color .25s,box-shadow .25s,transform .25s}',
    '.pnav-back:hover{border-color:#CCFF00;box-shadow:0 0 16px -6px #CCFF00;transform:translateY(-1px)}',
    '@media(max-width:768px){.pnav-back{top:10px;left:10px;padding:6px 10px;font-size:9px}}'
  ].join('');

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var inArchive = /\/archive\//.test(location.pathname);
  var a = document.createElement('a');
  a.className = 'pnav-back';
  a.href = inArchive ? '../index.html' : 'index.html';
  a.textContent = '← 返回画廊';
  document.body.appendChild(a);
})();
