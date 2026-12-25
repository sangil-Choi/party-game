// 로컬 개발 서버: public/ 정적 파일과 api/ 함수를 Vercel과 같은 모양으로 띄웁니다.
// Redis 환경 변수가 없으면 메모리에 저장하고, 마스터 비밀번호는 0000입니다(MASTER_CODE로 바꿀 수 있음).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon' };
const port = Number(process.env.PORT || 4173);

export const handle = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); };
  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5).replace(/[^a-z]/g, '');
    let mod;
    try { mod = await import(`./api/${name}.js`); } catch { return res.status(404).json({ error: 'Not found' }); }
    req.query = Object.fromEntries(url.searchParams);
    let raw = '';
    for await (const chunk of req) raw += chunk;
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    return mod.default(req, res);
  }
  const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^([\/])+/, '');
  if (path.includes('..')) return res.status(400).end();
  try {
    const body = await readFile(new URL('./public/' + path, import.meta.url));
    const head = { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
    // 음악은 브라우저가 나눠서 받아 가요(아이폰은 이게 안 되면 재생하지 않음)
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (m && +m[1] < body.length) {
      const from = +m[1], to = Math.min(m[2] ? +m[2] : Infinity, body.length - 1);
      return res.writeHead(206, { ...head, 'Content-Range': `bytes ${from}-${to}/${body.length}`, 'Content-Length': to - from + 1 }).end(body.subarray(from, to + 1));
    }
    res.writeHead(200, { ...head, 'Content-Length': body.length }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
};
// 직접 실행했을 때만 띄움(체험 서버 demo.mjs는 handle만 가져다 씀)
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) createServer(handle).listen(port, '127.0.0.1', () => console.log(`파티 보드 로컬 서버: http://127.0.0.1:${port}`));
