// node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerar, medidas } from '../ferramentas/gerar.mjs';
import { hojeBrasil, lerJson, linkDoMercadoLivre, validar } from '../ferramentas/validar.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = lerJson(join(RAIZ, 'dados/site.json'));
const reais = lerJson(join(RAIZ, 'dados/produtos.json'));
const base = new URL(site.url).pathname;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Pasta temporária com produtos de teste; nada disto toca o catálogo real.
const tmp = mkdtempSync(join(tmpdir(), 'achados-'));
mkdirSync(join(tmp, 'fotos'));
writeFileSync(join(tmp, 'fotos/teste.png'), PNG);
const LINK = 'https://mercadolivre.com/sec/AbC123?matt_word=Thomás%20X&matt_tool=1&amp;a="b"#f&copy=1'.replace(/"/g, '%22');
const produto = (extra = {}) => ({
  id: 'teste-a', status: 'publicado', destaque: true, nome: 'Teste "A" <b>', categoria: 'casa', resumo: 'Resumo de teste',
  linkAfiliado: LINK, preco: 80, precoAnterior: 100, descontoConfirmado: true, precoVerificadoEm: '2026-12-20',
  foto: { arquivo: 'teste.png', origem: 'teste', alt: 'Foto de teste', licencaConfirmada: true }, adicionadoEm: '2026-12-01', ...extra,
});
let n = 0;
const montar = (produtos, { previa = false, raiz = tmp, hoje = raiz === tmp ? '2026-12-22' : hojeBrasil() } = {}) => {
  const saida = join(tmp, 'saida' + n++);
  gerar({ site, produtos, raiz, saida, previa, hoje });
  return { saida, ler: (c) => readFileSync(join(saida, c), 'utf8') };
};
const erros = (extra) => validar(site, [produto(extra)], tmp, '2026-12-22').erros;
const desfazer = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const htmls = (d, pre = '') => readdirSync(join(d, pre)).flatMap((f) => {
  const c = join(pre, f);
  return statSync(join(d, c)).isDirectory() ? htmls(d, c) : f.endsWith('.html') ? [c] : [];
});

test('o catálogo real é válido', () => assert.deepEqual(validar(site, reais, RAIZ).erros, []));

test('o link de afiliado sai idêntico ao do JSON, em todas as páginas', () => {
  const { saida } = montar([produto()]);
  let vistos = 0;
  for (const f of htmls(saida)) for (const [, href] of readFileSync(join(saida, f), 'utf8').matchAll(/<a class="botao" href="([^"]+)" target="_blank" rel="sponsored noopener"/g)) {
    assert.equal(desfazer(href), LINK); vistos++;
  }
  assert.ok(vistos >= 4, `só ${vistos} botões`);
});

test('nenhum script mexe no link de afiliado', () => {
  assert.doesNotMatch(readFileSync(join(RAIZ, 'origem/site.js'), 'utf8'), /\.href\s*=|sponsored|utm_|mercadoli/);
});

test('rascunho não chega ao site público', () => {
  const { saida, ler } = montar([produto({ status: 'rascunho', notaInterna: 'SEGREDO' })]);
  assert.ok(!existsSync(join(saida, 'produto')));
  for (const f of [...htmls(saida), 'sitemap.xml']) assert.doesNotMatch(ler(f), /teste-a|SEGREDO|Thomás%20X/);
});

test('na prévia, rascunho sem link aparece com botão desligado e fora do Google', () => {
  const { ler } = montar([produto({ status: 'rascunho', linkAfiliado: '' })], { previa: true });
  const h = ler('produto/teste-a/index.html');
  assert.match(h, /<button class="botao" type="button" disabled>Ver oferta no Mercado Livre/);
  assert.doesNotMatch(h, /<a class="botao" href="https/);
  assert.match(h, /name="robots" content="noindex"/);
  assert.match(ler('robots.txt'), /Disallow: \//);
});

test('preço, desconto e validade', () => {
  const pag = (p, o) => montar([produto(p)], o).ler('produto/teste-a/index.html');
  assert.match(pag(), /R\$\s80,00/);
  assert.match(pag(), /20% menos/);
  assert.match(pag(), /conferido em 20\/12\/2026/);
  assert.doesNotMatch(pag({ descontoConfirmado: false }), /% menos|R\$\s100,00/);
  assert.match(pag({}, { hoje: '2026-12-27' }), /R\$\s80,00/);
  const vencido = pag({}, { hoje: '2026-12-28' });
  assert.doesNotMatch(vencido, /R\$\s80,00|"Product"/);
  assert.match(vencido, /Preço no Mercado Livre/);
});

test('publicar exige link, foto autorizada e resumo', () => {
  assert.ok(erros({ linkAfiliado: '' }).length);
  assert.ok(erros({ foto: null }).length);
  for (const l of [false, undefined, 'true', 1]) assert.ok(erros({ foto: { arquivo: 'teste.png', origem: 'x', alt: 'x', licencaConfirmada: l } }).some((e) => e.includes('licença')), String(l));
  assert.ok(erros({ foto: { arquivo: 'teste.png', alt: 'x' } }).some((e) => e.includes('autorizou')));
  assert.ok(erros({ foto: { arquivo: 'nao-existe.jpg', alt: 'x', origem: 'x' } }).length);
  assert.ok(erros({ resumo: '' }).length);
  assert.ok(erros({ preco: '80' }).length);
  assert.ok(erros({ precoVerificadoEm: '2026-12-31' }).length);
  assert.ok(erros({ precoVerificadoEm: null }).length);
  assert.ok(erros({ precoVerificadoEm: '2026-02-31' }).length);
  assert.ok(erros({ precoAnterior: 50 }).length);
  assert.ok(erros({ categoria: 'xyz' }).length);
  assert.deepEqual(erros({}), []);
});

test('só aceita endereço do Mercado Livre', () => {
  for (const ok of ['https://meli.la/abc', 'https://mercadolivre.com/sec/1x', 'https://produto.mercadolivre.com.br/MLB-1']) assert.ok(linkDoMercadoLivre(ok), ok);
  for (const ruim of ['http://meli.la/a', 'https://mercadolivre.com.br.golpe.com/a', 'https://xmercadolivre.com/a', 'https://mercadolivre.com@golpe.com/', 'javascript:alert(1)', ' https://meli.la/a', 'COLE AQUI']) assert.ok(!linkDoMercadoLivre(ruim), ruim);
});

test('links internos, títulos, Open Graph e endereços canônicos', () => {
  for (const r of [montar(reais, { previa: true, raiz: RAIZ }), montar([produto()]), montar([])]) {
    const titulos = new Set();
    for (const f of htmls(r.saida)) {
      const h = r.ler(f);
      const t = h.match(/<title>(.*?)<\/title>/)[1];
      assert.ok(!titulos.has(t), `título repetido: ${t}`); titulos.add(t);
      assert.equal(h.match(/<h1/g)?.length, 1, `${f}: precisa de um h1`);
      for (const k of ['og:title', 'og:description', 'og:url', 'og:image']) assert.match(h, new RegExp(`property="${k}" content="[^"]+`));
      assert.match(h, /Posso receber comissão/);
      for (const [, d] of h.matchAll(/ld\+json">(.*?)<\/script>/g)) JSON.parse(d);
      const ids = [...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(new Set(ids).size, ids.length, `${f}: id repetido`);
      for (const [, u] of h.matchAll(/(?:href|src|action)="([^"]+)"/g)) {
        if (/^https:/.test(u)) continue;
        if (u.startsWith('#')) { assert.ok(ids.includes(u.slice(1)), `${f}: ${u}`); continue; }
        assert.ok(u.startsWith(base), `${f}: ${u} fora da base`);
        let alvo = join(r.saida, u.slice(base.length).split(/[?#]/)[0]);
        if (existsSync(alvo) && statSync(alvo).isDirectory()) alvo = join(alvo, 'index.html');
        assert.ok(existsSync(alvo), `${f}: link quebrado ${u}`);
      }
    }
  }
});

test('compartilhar leva para a página do produto, com o texto certo', () => {
  const h = montar([produto({ nome: 'Café & Cia' })]).ler('produto/teste-a/index.html');
  const pag = `${site.url}produto/teste-a/`;
  const wa = new URL(desfazer(h.match(/href="(https:\/\/wa\.me[^"]+)"/)[1]));
  assert.equal(wa.searchParams.get('text'), `Olha este achado: Café & Cia\n${pag}`);
  const tg = new URL(desfazer(h.match(/href="(https:\/\/t\.me[^"]+)"/)[1]));
  assert.equal(tg.searchParams.get('url'), pag);
  assert.equal(tg.searchParams.get('text'), 'Olha este achado: Café & Cia');
});

test('sitemap lista só páginas que existem e podem ser indexadas', () => {
  const { saida, ler } = montar([produto()]);
  const locs = [...ler('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.includes(`${site.url}produto/teste-a/`));
  assert.ok(!locs.some((l) => l.includes('categoria/moda')));
  for (const l of locs) {
    const f = l.slice(site.url.length) + 'index.html';
    assert.ok(existsSync(join(saida, f)));
    assert.ok(ler(f).includes(`<link rel="canonical" href="${l}">`));
  }
});

test('lê as medidas da foto', () => assert.deepEqual(medidas(PNG), [1, 1]));

test('contatos: vazios somem do site público, preenchidos saem certos', () => {
  const com = (contato, previa = false) => {
    const saida = join(tmp, 'saida' + n++);
    gerar({ site: { ...site, contato }, produtos: [produto()], raiz: tmp, saida, previa, hoje: '2026-12-22' });
    return readFileSync(join(saida, 'index.html'), 'utf8');
  };
  const vazio = { whatsapp: '', instagram: '', mercadoLivre: '' };
  assert.doesNotMatch(com(vazio), /Fale comigo/);
  assert.doesNotMatch(com(vazio, true), /Fale comigo/);
  const soMl = com({ ...vazio, mercadoLivre: 'https://www.mercadolivre.com.br/social/exemplo' });
  assert.match(soMl, /Mais indicações/);
  assert.doesNotMatch(soMl, /Fale comigo|instagram\.com|wa\.me\/\d/);
  const perfil = 'https://www.mercadolivre.com.br/social/exemplo?matt_tool=1&x=2';
  const h = com({ whatsapp: '5500999990000', instagram: 'https://www.instagram.com/exemplo/', mercadoLivre: perfil });
  assert.match(h, /https:\/\/wa\.me\/5500999990000\?text=Oi!/);
  assert.match(h, /href="https:\/\/www\.instagram\.com\/exemplo\/"/);
  assert.ok(desfazer(h).includes(`href="${perfil}"`));
  for (const ruim of [{ whatsapp: '(87) 99999-0000' }, { instagram: '@exemplo' }, { mercadoLivre: 'meu@email.com' }])
    assert.ok(validar({ ...site, contato: { ...vazio, ...ruim } }, [], tmp).erros.length);
});

test('na prévia, rascunho com link tem botão ativo para testar', () => {
  const h = montar([produto({ status: 'rascunho' })], { previa: true }).ler('produto/teste-a/index.html');
  assert.ok(desfazer(h).includes(`<a class="botao" href="${LINK}"`));
});

test('catálogo real: foto sem licença aparece na prévia sem aviso na tela, trava a publicação e não vai ao site público', () => {
  const pre = montar(reais, { previa: true, raiz: RAIZ });
  const pub = montar(reais, { raiz: RAIZ });
  for (const p of reais.filter((p) => p.foto && p.foto.licencaConfirmada !== true)) {
    const src = `src="${base}fotos/${p.foto.arquivo}"`;
    assert.ok(existsSync(join(pre.saida, 'fotos', p.foto.arquivo)));
    for (const f of ['index.html', `categoria/${p.categoria}/index.html`, `produto/${p.id}/index.html`]) assert.ok(pre.ler(f).includes(src), `${f}: ${src}`);
    for (const f of htmls(pre.saida)) assert.doesNotMatch(pre.ler(f), /licen[çc]a|autoriza|notaInterna/i, f);
    assert.ok(!existsSync(join(pub.saida, 'fotos', p.foto.arquivo)));
    assert.throws(() => montar([{ ...p, status: 'publicado' }], { raiz: RAIZ }), /licença da foto não foi confirmada/);
  }
});

test('sem foto, só publica com ilustração assumida e sinalizada', () => {
  const p = { foto: null, ilustracao: 'monitor' };
  assert.ok(erros(p).some((e) => e.includes('usarIlustracao')));
  assert.deepEqual(erros({ ...p, usarIlustracao: true }), []);
  assert.ok(erros({ ...p, ilustracao: 'nao-existe', usarIlustracao: true }).length);
  assert.ok(erros({ usarIlustracao: true }).some((e) => e.includes('escolha um só')));
  assert.match(montar([produto({ ...p, usarIlustracao: true })]).ler('produto/teste-a/index.html'), /Ilustração, não é a foto/);
});
