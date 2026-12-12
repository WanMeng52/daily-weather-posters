import fs from 'node:fs';

const buf = fs.readFileSync('index.html');
const s = buf.toString('utf8');
const lines = s.split('\n');
for (const n of [2843, 3097, 3144, 3145, 3212, 3233]) {
  const line = lines[n - 1] || '';
  const tail = [...line.slice(-6)].map((c) => c.codePointAt(0).toString(16));
  console.log(n, JSON.stringify(line.slice(-12)), 'tailCodes', tail.join(','));
}
const crlf = (s.match(/\r\n/g) || []).length;
const lfOnly = (s.match(/(?<!\r)\n/g) || []).length;
console.log('CRLF', crlf, 'LF-only', lfOnly);
