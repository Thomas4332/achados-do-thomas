// Regras do catálogo. Rascunhos podem ficar incompletos; publicados, não.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ORIGEM = join(dirname(fileURLToPath(import.meta.url)), '..', 'origem');

const HOSTS_ML = ['mercadolivre.com.br', 'mercadolivre.com', 'meli.la'];
const DATA = /^\d{4}-\d{2}-\d{2}$/;

const dataValida = (d) => {
  if (typeof d !== 'string' || !DATA.test(d)) return false;
  const t = new Date(d + 'T00:00:00Z');
  return !isNaN(t) && t.toISOString().slice(0, 10) === d;
};
const precoValido = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

export function hojeBrasil() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function linkDoMercadoLivre(link) {
  if (typeof link !== 'string' || /\s/.test(link)) return false;
  try {
    const u = new URL(link);
    return u.protocol === 'https:' && !u.username && !u.port &&
      HOSTS_ML.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch { return false; }
}

// Links gerados na central de afiliados costumam ter um destes sinais.
export const pareceAfiliado = (link) => /meli\.la\/|\/sec\/|\/social\/|matt_/i.test(link);

export function lerJson(arquivo) {
  const texto = readFileSync(arquivo, 'utf8');
  try { return JSON.parse(texto); } catch (e) {
    throw new Error(`O arquivo ${arquivo} tem um erro de escrita (vírgula ou aspas faltando ou sobrando). Detalhe: ${e.message}`);
  }
}

export function validar(site, produtos, raiz, hoje = hojeBrasil()) {
  const erros = [], avisos = [];
  if (!/^https:\/\/.+\/$/.test(site.url || '')) erros.push('dados/site.json: "url" precisa começar com https:// e terminar com /');
  const { whatsapp, instagram, mercadoLivre } = site.contato || {};
  if (whatsapp && !/^55\d{10,11}$/.test(whatsapp)) erros.push('dados/site.json: "whatsapp" precisa ter só números, com 55 e DDD, como 5587999990000');
  if (instagram && !/^https:\/\/(www\.)?instagram\.com\/[\w.]+\/?$/.test(instagram)) erros.push('dados/site.json: "instagram" precisa ser como https://www.instagram.com/seu.perfil/');
  if (mercadoLivre && !linkDoMercadoLivre(mercadoLivre)) erros.push('dados/site.json: "mercadoLivre" precisa ser o endereço https público do seu perfil. Nunca coloque login ou senha aqui.');
  if (!Array.isArray(produtos)) return { erros: ['dados/produtos.json precisa ser uma lista entre [ e ]'], avisos };
  const cats = new Set(site.categorias.map((c) => c.id));
  const ids = new Set();

  produtos.forEach((p, i) => {
    const quem = `Produto ${i + 1} (${p.nome || p.id || 'sem nome'})`;
    const erro = (m) => erros.push(`${quem}: ${m}`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id || '')) erro('"id" só pode ter letras minúsculas sem acento, números e hífens');
    if (ids.has(p.id)) erro(`o id "${p.id}" está repetido`);
    ids.add(p.id);
    if (!['rascunho', 'publicado'].includes(p.status)) erro('"status" precisa ser "rascunho" ou "publicado"');
    if (!p.nome) erro('falta o nome');
    if (!cats.has(p.categoria)) erro(`categoria "${p.categoria}" não existe. Use: ${[...cats].join(', ')}`);
    if (!dataValida(p.adicionadoEm)) erro('"adicionadoEm" precisa estar no formato AAAA-MM-DD');
    if (p.atualizadoEm != null && !dataValida(p.atualizadoEm)) erro('"atualizadoEm" precisa estar no formato AAAA-MM-DD');
    if (p.conferir != null && !Array.isArray(p.conferir)) erro('"conferir" precisa ser uma lista entre [ e ]');

    if (p.linkAfiliado) {
      if (!linkDoMercadoLivre(p.linkAfiliado)) erro('"linkAfiliado" não é um endereço https do Mercado Livre (mercadolivre.com.br, mercadolivre.com ou meli.la)');
      else if (!pareceAfiliado(p.linkAfiliado)) avisos.push(`${quem}: o link parece ser o endereço comum do anúncio. Confira se ele saiu da central de afiliados.`);
    }
    if (p.preco != null) {
      if (!precoValido(p.preco)) erro('"preco" precisa ser um número como 129.90, sem aspas e com ponto');
      if (!dataValida(p.precoVerificadoEm)) erro('preço informado sem "precoVerificadoEm" (AAAA-MM-DD)');
      else if (p.precoVerificadoEm > hoje) erro('"precoVerificadoEm" está no futuro');
    }
    if (p.precoAnterior != null) {
      if (!precoValido(p.precoAnterior)) erro('"precoAnterior" precisa ser um número maior que zero');
      else if (!precoValido(p.preco) || p.precoAnterior <= p.preco) erro('"precoAnterior" precisa ser maior que "preco"');
      if (p.descontoConfirmado !== true) avisos.push(`${quem}: o desconto não aparece enquanto "descontoConfirmado" não for true.`);
    }
    if (p.foto) {
      const { arquivo, origem, alt } = p.foto;
      if (!/^[\w-]+\.(jpe?g|png|webp)$/i.test(arquivo || '')) erro('"foto.arquivo" precisa ser o nome de um JPG, PNG ou WebP, sem espaços nem acentos');
      else if (!existsSync(join(raiz, 'fotos', arquivo))) erro(`a foto fotos/${arquivo} não existe`);
      else if (statSync(join(raiz, 'fotos', arquivo)).size > 400_000) avisos.push(`${quem}: a foto passa de 400 KB e deixa o site mais lento.`);
      if (!origem) erro('falta "foto.origem": de onde veio a foto e quem autorizou');
      if (!alt) erro('falta "foto.alt": uma frase que descreve a foto');
    }
    if (p.status === 'publicado') {
      if (!p.linkAfiliado) erro('não dá para publicar sem "linkAfiliado"');
      if (p.foto && p.usarIlustracao === true) erro('escolha um só: "foto" ou "usarIlustracao"');
      if (!p.foto && p.usarIlustracao !== true) erro('não dá para publicar sem foto autorizada. Para usar o desenho, sinalizado como ilustração, ponha "usarIlustracao": true');
      else if (!p.foto && !existsSync(join(ORIGEM, 'ilustracoes', `${p.ilustracao}.svg`))) erro(`o desenho "${p.ilustracao}" não existe em origem/ilustracoes`);
      else if (!p.foto) { /* desenho próprio, sinalizado na página */ }
      else if (p.foto.licencaConfirmada !== true) erro('publicação bloqueada: a licença da foto não foi confirmada ("foto.licencaConfirmada")');
      if (!p.resumo) erro('não dá para publicar sem "resumo"');
      if (p.preco != null && dataValida(p.precoVerificadoEm) && somarDias(p.precoVerificadoEm, site.validadePrecoDias) < hoje)
        avisos.push(`${quem}: o preço foi conferido em ${p.precoVerificadoEm} e já venceu. O site mostra "Preço no Mercado Livre" até você conferir de novo.`);
    }
  });
  if (Array.isArray(produtos) && !produtos.some((p) => p.status === 'publicado'))
    avisos.push('Nenhum produto está publicado. O site público sairia com a vitrine vazia.');
  return { erros, avisos };
}

export function somarDias(data, dias) {
  const d = new Date(data + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
