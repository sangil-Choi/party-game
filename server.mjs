import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/views.js': ['views.js', 'text/javascript; charset=utf-8'],
  '/model.js': ['model.js', 'text/javascript; charset=utf-8'],
  '/content.js': ['content.js', 'text/javascript; charset=utf-8'],
  '/holiday-tree.jpg': ['holiday-tree.jpg', 'image/jpeg'],
};
const port = Number(process.env.PORT || 4173);
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = files[pathname];
  if (!Array.isArray(file)) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(new URL('./public/' + file[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    response.end(body);
  } catch {
    response.writeHead(500).end('Could not read preview asset');
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log('Party board preview: http://127.0.0.1:' + server.address().port);
});
