// Busca, filtros, ordenação, validade do preço e cópia do link. O site funciona sem isto.
(() => {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

  // Preço vencido sai da tela mesmo que o site não tenha sido refeito.
  document.querySelectorAll('.etiqueta[data-ate]').forEach((e) => {
    if (e.dataset.ate < hoje) { e.textContent = 'Preço no Mercado Livre'; e.classList.add('sem-preco'); }
  });
  document.querySelectorAll('.conferido[data-ate]').forEach((e) => { if (e.dataset.ate < hoje) e.remove(); });
  document.querySelectorAll('.data-preco[data-ate]').forEach((e) => { if (e.dataset.ate < hoje) e.textContent = 'Veja o valor no anúncio'; });
  document.querySelectorAll('[data-validade]').forEach((e) => {
    if (e.dataset.validade < hoje) { e.dataset.preco = ''; e.dataset.desconto = '0'; }
  });

  document.querySelectorAll('[data-copiar]').forEach((b) => {
    if (!navigator.clipboard) return;
    b.hidden = false;
    const rotulo = b.textContent;
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Link copiado'; }
      catch { b.textContent = 'Não deu para copiar'; }
      setTimeout(() => { b.textContent = rotulo; }, 2200);
    });
  });

  const grade = document.getElementById('grade');
  if (!grade) return;
  const $ = (id) => document.getElementById(id);
  const busca = $('busca'), ofertas = $('f-ofertas'), preco = $('f-preco'), ordem = $('f-ordem');
  const cartoes = [...grade.children];
  const limpo = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const num = (c) => (c.dataset.preco === '' ? null : Number(c.dataset.preco));
  const novo = (a, b) => b.dataset.novo.localeCompare(a.dataset.novo);
  const porPreco = (s) => (a, b) => {
    const x = num(a), y = num(b);
    if (x === null || y === null) return (x === null) - (y === null); // sem preço vai para o fim
    return s * (x - y);
  };
  const ordens = {
    ofertas: (a, b) => b.dataset.desconto - a.dataset.desconto || b.dataset.destaque - a.dataset.destaque || novo(a, b),
    novidades: novo, menor: porPreco(1), maior: porPreco(-1),
  };

  function aplicar() {
    const q = busca ? limpo(busca.value) : '';
    const termos = q.split(/\s+/).filter(Boolean);
    const teto = Number(preco.value) || 0;
    let n = 0;
    cartoes.sort(ordens[ordem.value]).forEach((c) => {
      const v = num(c);
      const ok = termos.every((t) => c.dataset.busca.includes(t)) &&
        (!ofertas.checked || Number(c.dataset.desconto) > 0) && (!teto || (v !== null && v <= teto));
      c.hidden = !ok;
      if (ok) n++;
      grade.append(c);
    });
    $('contagem').textContent = `${n} ${n === 1 ? 'achado' : 'achados'}${q ? ` para “${busca.value.trim()}”` : ''}`;
    $('vazio').hidden = n > 0;
    const u = new URL(location.href);
    const por = (k, v) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
    por('q', busca ? busca.value.trim() : '');
    por('ofertas', ofertas.checked ? '1' : '');
    por('ate', preco.value);
    por('ordem', ordem.value === 'ofertas' ? '' : ordem.value);
    if (u.href !== location.href) history.replaceState(null, '', u);
  }

  const params = new URLSearchParams(location.search);
  const tem = (s, v) => [...s.options].some((o) => o.value === v);
  if (busca && params.get('q')) busca.value = params.get('q');
  ofertas.checked = params.get('ofertas') === '1';
  if (tem(preco, params.get('ate'))) preco.value = params.get('ate');
  if (tem(ordem, params.get('ordem'))) ordem.value = params.get('ordem');

  // Só anima a entrada dos cartões depois que a pessoa mexe nos filtros.
  const mudou = () => { grade.classList.add('filtrada'); aplicar(); };
  $('filtros').addEventListener('change', mudou);
  $('filtros').addEventListener('submit', (e) => e.preventDefault());
  $('limpar').addEventListener('click', () => {
    if (busca) busca.value = '';
    ofertas.checked = false; preco.value = '';
    aplicar();
    (busca || ordem).focus();
  });
  if (busca) {
    busca.addEventListener('input', mudou);
    busca.form.addEventListener('submit', (e) => { e.preventDefault(); aplicar(); $('catalogo').scrollIntoView(); busca.blur(); });
  }
  aplicar();
  if (params.get('q') && !location.hash) $('catalogo').scrollIntoView({ behavior: 'instant' });
})();
