import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const files = new Map([
  ['index.html', 'text/html'],
  ['styles.css', 'text/css'],
  ['app.mjs', 'text/javascript'],
  ['engine.mjs', 'text/javascript'],
  ['source-serif-4.woff2', 'font/woff2'],
]);

export function serve(port = 0) {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const file = path.replace(/^\/(?:experimento-cournot\/)?/, '') || 'index.html';
    if (!files.has(file)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(new URL('../docs/' + file, import.meta.url));
      const type = files.get(file);
      response.writeHead(200, { 'Content-Type': type.startsWith('text/') ? type + '; charset=utf-8' : type }).end(data);
    } catch {
      response.writeHead(500).end();
    }
  });
  return new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => done({
      server, url: 'http://127.0.0.1:' + server.address().port + '/experimento-cournot/',
    }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve(Number(process.argv[2] ?? 8080));
  console.log(url);
}
