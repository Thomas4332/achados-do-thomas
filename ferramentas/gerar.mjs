// Gera o site estático a partir de dados/*.json.
//   node ferramentas/gerar.mjs            -> publico/ (só produtos publicados)
//   node ferramentas/gerar.mjs --docs     -> docs/    (o mesmo, na pasta que o GitHub Pages lê)
//   node ferramentas/gerar.mjs --previa   -> previa/  (inclui rascunhos, fora do Google)
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hojeBrasil, lerJson, somarDias, validar } from './validar.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reais = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (d) => d.split('-').reverse().join('/');
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Lê largura e altura do arquivo para reservar o espaço da foto antes de ela carregar.
export function medidas(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.length > 30 && b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (t === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1]; }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  throw new Error('A foto não é um JPG, PNG ou WebP válido.');
}

export function gerar({ site, produtos, raiz = RAIZ, saida, previa = false, hoje = hojeBrasil() }) {
  const { erros, avisos } = validar(site, produtos, raiz, hoje);
  if (erros.length) throw new Error('O catálogo precisa de correção:\n- ' + erros.join('\n- '));

  const base = new URL(site.url).pathname;
  const origem = join(RAIZ, 'origem');
  const css = readFileSync(join(origem, 'estilo.css'), 'utf8').replaceAll('{{BASE}}', base);
  const js = readFileSync(join(origem, 'site.js'), 'utf8');
  const versao = createHash('sha1').update(css + js).digest('hex').slice(0, 8);
  const visiveis = produtos.filter((p) => previa || p.status === 'publicado');
  const cat = Object.fromEntries(site.categorias.map((c) => [c.id, c]));

  rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });
  const gravar = (caminho, texto) => {
    const alvo = join(saida, caminho);
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, texto);
  };

  /* ---------- peças ---------- */
  const url = (c = '') => base + c;
  const absoluta = (c = '') => site.url + c;
  const urlProduto = (p) => `produto/${p.id}/`;

  // Preço só vale enquanto a conferência é recente; desconto só com confirmação.
  const precoDe = (p) => {
    if (p.preco == null) return null;
    const ate = somarDias(p.precoVerificadoEm, site.validadePrecoDias);
    if (ate < hoje) return null;
    const desconto = p.precoAnterior && p.descontoConfirmado === true ? Math.floor((p.precoAnterior - p.preco) * 100 / p.precoAnterior + 1e-6) : 0;
    return { valor: p.preco, ate, desconto, anterior: desconto > 0 ? p.precoAnterior : null };
  };

  const etiqueta = (p) => {
    const v = precoDe(p);
    if (!v) return `<p class="etiqueta sem-preco">${p.status === 'rascunho' ? 'Preço a verificar' : 'Preço no Mercado Livre'}</p>`;
    return `<p class="etiqueta" data-ate="${v.ate}"><span class="valor">${reais(v.valor)}</span>${v.anterior ? `<span class="antes"><span class="so-leitor">Antes </span><s>${reais(v.anterior)}</s></span><span class="desconto">${v.desconto}% menos</span>` : ''}</p>`;
  };
  const conferido = (p) => {
    const v = precoDe(p);
    return v ? `<p class="conferido" data-ate="${v.ate}">Preço conferido em ${dataBR(p.precoVerificadoEm)}. Pode ter mudado desde então.</p>` : '';
  };

  const dataCurta = (p) => {
    const v = precoDe(p);
    return `<p class="data-preco"${v ? ` data-ate="${v.ate}"` : ''}>${v ? `Conferido em ${dataBR(p.precoVerificadoEm)}` : 'Veja o valor no anúncio'}</p>`;
  };

  // Rascunho com link ganha botão ativo, mas só existe na prévia: serve para testar o link antes de publicar.
  // O link de afiliado sai exatamente como está no JSON (só com o escape que o HTML exige).
  const botao = (p) => p.linkAfiliado
    ? `<a class="botao" href="${esc(p.linkAfiliado)}" target="_blank" rel="sponsored noopener">Ver oferta no Mercado Livre<span class="so-leitor">: ${esc(p.nome)} (abre em nova aba)</span></a>`
    : `<button class="botao" type="button" disabled>Ver oferta no Mercado Livre</button><p class="pendente">Aguardando o link de afiliado</p>`;

  const imagem = (p, prioridade) => {
    if (p.foto) {
      const [l, a] = medidas(readFileSync(join(raiz, 'fotos', p.foto.arquivo)));
      return `<img src="${url('fotos/' + p.foto.arquivo)}" width="${l}" height="${a}" alt="${esc(p.foto.alt)}" ${prioridade ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}>${p.foto.ilustrativa ? '<span class="foto-pendente">Imagem ilustrativa gerada por IA</span>' : ''}`;
    }
    const arq = join(origem, 'ilustracoes', `${p.ilustracao}.svg`);
    const svg = p.ilustracao && existsSync(arq) ? readFileSync(arq, 'utf8').trim().replace('<svg', '<svg aria-hidden="true"') : '';
    return `${svg}<span class="foto-pendente">${p.usarIlustracao ? 'Ilustração, não é a foto' : 'Desenho provisório'}</span>`;
  };

  const cartao = (p, h = 'h3') => {
    const v = precoDe(p);
    const busca = semAcento([p.nome, cat[p.categoria].nome, ...(p.palavras || [])].join(' '));
    return `<li class="cartao" data-busca="${esc(busca)}" data-preco="${v ? v.valor : ''}" data-desconto="${v ? v.desconto : 0}" data-novo="${p.adicionadoEm}" data-destaque="${p.destaque ? 1 : 0}"${v ? ` data-validade="${v.ate}"` : ''}>
<a class="cartao-foto" href="${url(urlProduto(p))}" tabindex="-1" aria-hidden="true">${imagem(p)}</a>
<${h}><a href="${url(urlProduto(p))}">${esc(p.nome)}</a></${h}>
${etiqueta(p)}
${dataCurta(p)}
<div class="cartao-pe">${botao(p)}</div>
</li>`;
  };

  const pendurado = (p, i) => `<li class="pendurado" style="--i:${i}"><div class="ficha">
<a class="ficha-foto" href="${url(urlProduto(p))}" tabindex="-1" aria-hidden="true">${imagem(p, i === 0)}</a>
<h2><a href="${url(urlProduto(p))}">${esc(p.nome)}</a></h2>
${etiqueta(p)}
${dataCurta(p)}
${botao(p)}
</div></li>`;

  const buscaForm = (id) => `<form class="busca" role="search" action="${url()}" method="get">
<label class="so-leitor" for="${id}">Buscar produto</label>
<input id="${id}" name="q" type="search" placeholder="O que você procura?" autocomplete="off" enterkeyhint="search">
<button type="submit">Buscar</button>
</form>`;

  const catalogo = (lista, atual, titulo) => `<section class="catalogo" id="catalogo" aria-labelledby="t-catalogo">
<h2 id="t-catalogo">${titulo}</h2>
<nav class="categorias" aria-label="Categorias"><ul>
<li><a href="${url()}#catalogo"${atual ? '' : ' aria-current="page"'}>Todos</a></li>
${site.categorias.map((c) => `<li><a href="${url(`categoria/${c.id}/`)}"${atual === c.id ? ' aria-current="page"' : ''}>${esc(c.nome)}</a></li>`).join('\n')}
</ul></nav>
${lista.length ? `<form class="filtros" id="filtros">
<p class="contagem" id="contagem" role="status">${lista.length} ${lista.length === 1 ? 'achado' : 'achados'}</p>
<label class="marcar"><input type="checkbox" id="f-ofertas"> Só com desconto</label>
<label>Preço <select id="f-preco"><option value="">Qualquer</option><option value="100">Até R$ 100</option><option value="300">Até R$ 300</option><option value="1000">Até R$ 1.000</option></select></label>
<label>Ordenar <select id="f-ordem"><option value="ofertas">Ofertas</option><option value="novidades">Novidades</option><option value="menor">Menor preço</option><option value="maior">Maior preço</option></select></label>
</form>
<ul class="grade" id="grade">
${ordenarPadrao(lista).map((p) => cartao(p)).join('\n')}
</ul>
<div class="vazio" id="vazio" hidden><p>Nenhum achado com essa busca e esses filtros.</p><button type="button" class="botao claro" id="limpar">Limpar busca e filtros</button></div>`
    : `<div class="vazio"><p>${atual ? `Ainda não tem achado em ${esc(cat[atual].nome)}. Veja as outras categorias.` : 'Os primeiros achados ainda estão sendo conferidos. Volte em breve.'}</p></div>`}
</section>`;

  const ordenarPadrao = (l) => [...l].sort((a, b) =>
    (precoDe(b)?.desconto || 0) - (precoDe(a)?.desconto || 0) || (b.destaque ? 1 : 0) - (a.destaque ? 1 : 0) || b.adicionadoEm.localeCompare(a.adicionadoEm));

  const marca = `<svg class="marca-ficha" viewBox="0 0 40 52" aria-hidden="true"><path fill="var(--barbante)" d="M18.5 0h3v13h-3z"/><path fill="var(--manila)" fill-rule="evenodd" d="M11 7h18l9 10v35H2V17zM20 11.5a4 4 0 1 0 0 8 4 4 0 1 0 0-8z"/><path fill="var(--tinta)" d="M10 25h20v5h-7.300v16h-5.400V30H10z"/></svg>`;

  // Só aparece o contato que estiver preenchido.
  const { whatsapp, instagram, mercadoLivre } = site.contato || {};
  const icone = (n) => readFileSync(join(origem, 'contato', `${n}.svg`), 'utf8').trim();
  const telefone = (n) => n.replace(/^55(\d\d)(\d{4,5})(\d{4})$/, '($1) $2-$3');
  const arroba = (u) => '@' + new URL(u).pathname.replaceAll('/', '');
  const canais = [
    ['WhatsApp', whatsapp && `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Oi! Vim pelo site ${site.nome}.`)}`, 'noopener', () => [icone('whatsapp'), telefone(whatsapp)]],
    ['Instagram', instagram, 'noopener me', () => [icone('instagram'), arroba(instagram)]],
    ['Perfil no Mercado Livre', mercadoLivre, 'sponsored noopener', () => [icone('mercadolivre'), 'Meus produtos indicados']],
  ].filter(([, u]) => u);
  const contato = canais.length ? `<div class="contato"><h2>${whatsapp || instagram ? 'Fale comigo' : 'Mais indicações'}</h2>
${canais.map(([nome, u, rel, extra]) => `<a class="canal" href="${esc(u)}" target="_blank" rel="${rel}">${extra()[0]}<span><strong>${nome}</strong> ${esc(extra()[1])}</span></a>`).join('\n')}
</div>` : '';

  const pagina = ({ caminho, titulo, descricao, corpo, imagem: img, indexar = true, dados = [], tipo = 'website', classe = '', inicio = false }) => {
    const og = img || { url: absoluta('og.png'), l: 1200, a: 630, alt: site.nome };
    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
${indexar && !previa ? `<link rel="canonical" href="${absoluta(caminho)}">` : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="${tipo}">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="${esc(site.nome)}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${absoluta(caminho)}">
<meta property="og:image" content="${og.url}">
<meta property="og:image:width" content="${og.l}">
<meta property="og:image:height" content="${og.a}">
<meta property="og:image:alt" content="${esc(og.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#14284b">
<link rel="icon" href="${url('icone.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${url('icone.png')}">
<link rel="preload" href="${url('fontes/archivo.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${url('estilo.css')}?v=${versao}">
<script src="${url('site.js')}?v=${versao}" defer></script>
${dados.map((d) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...d }).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body${classe ? ` class="${classe}"` : ''}>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
${previa ? '<p class="faixa-previa">Prévia local, com rascunhos</p>' : ''}
<header class="cabeca"><div class="topo">
<a class="marca" href="${url()}">${marca}<span>${esc(site.nome)}</span></a>
${buscaForm(inicio ? 'busca' : 'busca-topo')}
<nav class="menu" aria-label="Principal"><a href="${url()}#catalogo">Catálogo</a><a href="${url('como-funciona/')}">Como funciona</a></nav>
</div></header>
<p class="aviso-comissao"><span>${esc(site.avisoComissao)}</span></p>
<main id="conteudo">
${corpo}
</main>
<footer class="rodape"><div class="rodape-dentro">
${contato}
<p><strong>${esc(site.nome)}</strong> é uma vitrine independente, não uma página oficial do Mercado Livre. Pagamento, entrega e troca são feitos lá.</p>
<p>${esc(site.avisoComissao)} <a href="${url('como-funciona/')}">Veja como funciona</a></p>
</div></footer>
</body>
</html>
`;
  };

  const trilha = (itens) => ({
    '@type': 'BreadcrumbList',
    itemListElement: itens.map(([nome, c], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: absoluta(c) })),
  });

  /* ---------- páginas ---------- */
  const mapa = [];
  const maisRecente = (l) => l.map((p) => p.atualizadoEm || p.adicionadoEm).sort().at(-1);

  const destaques = visiveis.filter((p) => p.destaque).slice(0, 3);
  gravar('index.html', pagina({
    caminho: '', titulo: `${site.nome}: ofertas do Mercado Livre`, descricao: site.descricao, inicio: true, classe: 'inicio',
    dados: [{ '@type': 'WebSite', name: site.nome, url: site.url, inLanguage: 'pt-BR' }],
    corpo: `<section class="abertura${destaques.length ? '' : ' sem-varal'}">
<div class="abertura-texto">
<h1>Ofertas do Mercado Livre, escolhidas a dedo.</h1>
<p>Eu separo os produtos e anoto o preço com o dia em que conferi. Você escolhe aqui e compra direto lá.</p>
${visiveis.length ? `<a class="botao manila" href="#catalogo">${visiveis.length === 1 ? 'Ver o achado' : `Ver os ${visiveis.length} achados`}</a>` : ''}
${mercadoLivre ? `<p><a href="${esc(mercadoLivre)}" target="_blank" rel="sponsored noopener"><strong>Ver todos os meus achados ↗</strong></a><br><small>Lista oficial do Mercado Livre, atualizada com novas recomendações.</small></p>` : ''}
</div>
${destaques.length ? `<ul class="varal" aria-label="Destaques">${destaques.map(pendurado).join('\n')}</ul>` : ''}
</section>
${catalogo(visiveis, null, 'Todos os achados')}
<section class="regras" aria-labelledby="t-regras">
<h2 id="t-regras">Antes de clicar</h2>
<dl>
<div><dt>O preço tem data</dt><dd>Mostro o dia em que conferi. Ele pode mudar: vale o que estiver no anúncio.</dd></div>
<div><dt>A compra é no Mercado Livre</dt><dd>Pagamento, entrega e devolução acontecem lá. Aqui ninguém pede cartão.</dd></div>
<div><dt>Eu posso ganhar comissão</dt><dd>Se você comprar por um link daqui. <a href="${url('como-funciona/')}">Veja como funciona</a></dd></div>
</dl>
</section>`,
  }));
  mapa.push(['', maisRecente(visiveis)]);

  for (const c of site.categorias) {
    const lista = visiveis.filter((p) => p.categoria === c.id);
    const caminho = `categoria/${c.id}/`;
    gravar(caminho + 'index.html', pagina({
      caminho, titulo: `${c.nome} | ${site.nome}`, descricao: c.descricao, indexar: lista.length > 0,
      dados: [trilha([['Início', ''], [c.nome, caminho]])],
      corpo: `<h1 class="titulo-pagina">${esc(c.nome)}</h1>\n${catalogo(lista, c.id, 'Achados desta categoria')}`,
    }));
    if (lista.length) mapa.push([caminho, maisRecente(lista)]);
  }

  for (const p of visiveis) {
    const caminho = urlProduto(p), c = cat[p.categoria], v = precoDe(p);
    const link = absoluta(caminho);
    const texto = `Olha este achado: ${p.nome}`;
    const outros = ordenarPadrao(visiveis.filter((o) => o !== p)).sort((a, b) => (b.categoria === p.categoria) - (a.categoria === p.categoria)).slice(0, 4);
    let img;
    if (p.foto) { const [l, a] = medidas(readFileSync(join(raiz, 'fotos', p.foto.arquivo))); img = { url: absoluta('fotos/' + p.foto.arquivo), l, a, alt: p.foto.alt }; }
    const dados = [trilha([['Início', ''], [c.nome, `categoria/${c.id}/`], [p.nome, caminho]])];
    if (v && p.status === 'publicado') dados.push({
      '@type': 'Product', name: p.nome, description: p.resumo, ...(img && !p.foto?.ilustrativa && { image: img.url }),
      offers: { '@type': 'Offer', price: v.valor.toFixed(2), priceCurrency: 'BRL', priceValidUntil: v.ate, url: link },
    });
    gravar(caminho + 'index.html', pagina({
      caminho, titulo: `${p.nome} | ${site.nome}`, descricao: p.resumo || p.nome, imagem: img, dados,
      corpo: `<nav class="trilha" aria-label="Você está em"><ol><li><a href="${url()}">Início</a></li><li><a href="${url(`categoria/${c.id}/`)}">${esc(c.nome)}</a></li><li aria-current="page">${esc(p.nome)}</li></ol></nav>
<article class="produto">
<div class="produto-foto">${imagem(p, true)}</div>
<div class="produto-texto">
<h1>${esc(p.nome)}</h1>
<p class="resumo">${esc(p.resumo || '')}</p>
${p.foto?.ilustrativa ? '<p class="data-preco">Imagem ilustrativa gerada por IA. Confira a foto real no anúncio do Mercado Livre.</p>' : ''}
${etiqueta(p)}
${conferido(p)}
<div class="produto-acao">${botao(p)}</div>
<p class="nota-comissao">${esc(site.avisoComissao)}</p>
${p.conferir?.length ? `<h2>Confira no anúncio antes de comprar</h2>\n<ul class="conferir">${p.conferir.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
<div class="compartilhar"><h2>Mandar para alguém</h2>
<a class="botao claro" href="https://wa.me/?text=${encodeURIComponent(`${texto}\n${link}`)}" target="_blank" rel="noopener">WhatsApp</a>
<a class="botao claro" href="https://t.me/share/url?url=${encodeURIComponent(link)}&amp;text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Telegram</a>
<button class="botao claro" type="button" data-copiar="${esc(link)}" hidden>Copiar link</button>
</div>
</div>
</article>
${outros.length ? `<section class="outros"><h2>Outros achados</h2><ul class="grade">${outros.map((o) => cartao(o)).join('\n')}</ul></section>` : ''}`,
    }));
    mapa.push([caminho, p.atualizadoEm || p.adicionadoEm]);
  }

  gravar('como-funciona/index.html', pagina({
    caminho: 'como-funciona/', titulo: `Como funciona | ${site.nome}`,
    descricao: 'Como os produtos são escolhidos, como os preços são conferidos e como o site ganha comissão.',
    dados: [trilha([['Início', ''], ['Como funciona', 'como-funciona/']])],
    corpo: `<article class="texto">
<h1>Como funciona</h1>
<h2>O site ganha comissão</h2>
<p>Participo do programa de afiliados do Mercado Livre. Quando você entra por um link daqui e compra, posso receber uma comissão. É assim que o site se mantém.</p>
<h2>A compra é no Mercado Livre</h2>
<p>Aqui não tem carrinho nem pagamento. O botão “Ver oferta no Mercado Livre” abre o anúncio, e tudo acontece lá: pagamento, entrega, garantia e devolução. Nunca vou pedir seus dados de cartão.</p>
<h2>O preço tem data</h2>
<p>Cada preço mostra o dia em que foi conferido. Depois de ${site.validadePrecoDias} dias ele sai do ar até eu conferir de novo. Vale sempre o valor que aparece no Mercado Livre.</p>
<h2>Desconto só quando confirmado</h2>
<p>Um produto só aparece com desconto depois que eu confirmo o preço anterior. Sem confirmação, ele fica sem o aviso.</p>
<h2>Imagens</h2>
<p>As imagens identificadas como ilustrativas foram geradas por IA. Consulte a foto real do produto no anúncio oficial.</p>
<h2>Seus dados</h2>
<p>O site não usa cookies nem ferramentas de rastreamento. Ao abrir um anúncio, valem as regras de privacidade do Mercado Livre.</p>
</article>`,
  }));
  mapa.push(['como-funciona/', null]);

  gravar('404.html', pagina({
    caminho: '404.html', titulo: `Página não encontrada | ${site.nome}`, descricao: site.descricao, indexar: false,
    corpo: `<article class="texto"><h1>Esta ficha não está mais aqui</h1><p>O produto pode ter saído da vitrine ou o endereço está errado.</p><p><a class="botao" href="${url()}">Ver todos os achados</a></p></article>`,
  }));

  /* ---------- arquivos de apoio ---------- */
  gravar('estilo.css', css);
  gravar('site.js', js);
  gravar('.nojekyll', '');
  gravar('robots.txt', previa ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${absoluta('sitemap.xml')}\n`);
  gravar('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${mapa.map(([c, d]) => `<url><loc>${absoluta(c)}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  cpSync(join(origem, 'fontes'), join(saida, 'fontes'), { recursive: true });
  for (const f of ['icone.svg', 'icone.png', 'og.png']) cpSync(join(origem, f), join(saida, f));
  for (const p of visiveis) if (p.foto) {
    mkdirSync(join(saida, 'fotos'), { recursive: true });
    cpSync(join(raiz, 'fotos', p.foto.arquivo), join(saida, 'fotos', p.foto.arquivo));
  }
  return { avisos, paginas: mapa.length + 1, produtos: visiveis.length };
}

export function gerarDoDisco(previa, pasta = previa ? 'previa' : 'publico') {
  const site = lerJson(join(RAIZ, 'dados/site.json'));
  const produtos = lerJson(join(RAIZ, 'dados/produtos.json'));
  return gerar({ site, produtos, saida: join(RAIZ, pasta), previa });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const previa = process.argv.includes('--previa');
  try {
    const pasta = previa ? 'previa' : process.argv.includes('--docs') ? 'docs' : 'publico';
    const r = gerarDoDisco(previa, pasta);
    r.avisos.forEach((a) => console.warn('Aviso: ' + a));
    console.log(`Pronto: ${r.produtos} produto(s) em ${pasta}/`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
