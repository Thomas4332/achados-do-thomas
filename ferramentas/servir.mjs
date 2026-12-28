// Prévia local em http://127.0.0.1:4816 (só neste computador). Refaz o site a cada mudança.
//   node ferramentas/servir.mjs            -> com rascunhos
//   node ferramentas/servir.mjs --publico  -> exatamente o que iria ao ar
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerarDoDisco } from './gerar.mjs';
import { lerJson } from './validar.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const previa = !process.argv.includes('--publico');
const pasta = join(RAIZ, previa ? 'previa' : 'publico');
const base = new URL(lerJson(join(RAIZ, 'dados/site.json')).url).pathname;
const PORTA = previa ? 4816 : 4818;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };

const refazer = () => { try { const r = gerarDoDisco(previa); console.log(`${r.produtos} produto(s) na prévia`); } catch (e) { console.error(e.message); } };
refazer();
let espera;
for (const d of ['dados', 'origem', 'fotos']) if (existsSync(join(RAIZ, d)))
  watch(join(RAIZ, d), { recursive: true }, () => { clearTimeout(espera); espera = setTimeout(refazer, 200); });

createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/') { res.writeHead(302, { location: base }).end(); return; }
  let arq;
  if (p === '/testes/responsividade') arq = join(RAIZ, 'testes/responsividade.html');
  else if (p.startsWith(base)) {
    arq = resolve(pasta, p.slice(base.length));
    if (arq !== pasta && !arq.startsWith(pasta + sep)) arq = null;
    else if (existsSync(arq) && statSync(arq).isDirectory()) arq = join(arq, 'index.html');
  }
  const ok = arq && existsSync(arq);
  if (!ok) arq = join(pasta, '404.html');
  res.writeHead(ok ? 200 : 404, { 'content-type': TIPOS[extname(arq)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(existsSync(arq) ? readFileSync(arq) : 'Não encontrado');
}).listen(PORTA, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORTA}${base}`));
