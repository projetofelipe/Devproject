/* Scripts do painel "Panorama de Ocorrências". Cada bloco roda de novo sempre que a aba é aberta. */
window.PAINEL_SCRIPTS = [
function (dash, claude) {
window.OC = (function () {
  const loc = d3.formatLocale({decimal: ',', thousands: '.', grouping: [3], currency: ['R$ ', '']});
  const fi = loc.format(',d'), f2 = loc.format('.2f'), f1 = loc.format('.1f'), f0 = loc.format(',.0f');
  return {
    int: (v) => fi(Math.round(Number(v) || 0)),
    pct: (v) => (v == null || !isFinite(v)) ? '—' : f2(v) + '%',
    pct1: (v) => (v == null || !isFinite(v)) ? '—' : f1(v) + '%',
    curto: (v) => v >= 1000 ? f0(v / 1000) + ' mil' : fi(v),
    MES: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
    MESF: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
    CATS: [
      {k: 'devolucoes', nome: 'Devoluções', cor: '#ff1f1f'},
      {k: 'cancelamentos', nome: 'Cancelamentos', cor: '#1e5bff'},
      {k: 'procon', nome: 'PROCON', cor: '#ff8a00'},
      {k: 'processos', nome: 'Processos', cor: '#a23cff'},
      {k: 'reclameAqui', nome: 'Reclame Aqui', cor: '#ffe100'}
    ]
  };
})();

dash.calc('mensal', {
  inputs: ['ocorrencias'],
  title: 'Meses no filtro, com totais',
  description: 'Cada mês do Ano e Mês escolhidos, com o total de ocorrências e o % delas sobre as vendas.',
  fn: (ocorrencias) => {
    const p = dash.params();
    const n = (v) => { const x = Number(v); return isFinite(x) ? x : 0; };
    return (ocorrencias || []).map((r) => {
      const o = {id: r.id, ano: n(r.ano), mes: n(r.mes), vendas: n(r.vendas), cancelamentos: n(r.cancelamentos), devolucoes: n(r.devolucoes), procon: n(r.procon), processos: n(r.processos), reclameAqui: n(r.reclameAqui)};
      o.total = o.cancelamentos + o.devolucoes + o.procon + o.processos + o.reclameAqui;
      o.pct = o.vendas ? 100 * o.total / o.vendas : null;
      return o;
    }).filter((r) => (!p.ano || String(r.ano) === String(p.ano)) && (!p.mes || String(r.mes) === String(p.mes)))
      .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
  }
});

dash.calc('resumo', {
  inputs: ['mensal'],
  title: 'Totais do filtro',
  description: 'Soma dos meses no filtro; % das vendas e % de cada tipo dentro do total de ocorrências.',
  fn: (mensal) => {
    const rows = mensal || [];
    const s = {meses: rows.length};
    for (const k of ['vendas', 'cancelamentos', 'devolucoes', 'procon', 'processos', 'reclameAqui', 'total']) s[k] = d3.sum(rows, (r) => r[k]);
    s.pct = s.vendas ? 100 * s.total / s.vendas : null;
    for (const k of ['cancelamentos', 'devolucoes', 'procon', 'processos', 'reclameAqui']) {
      s['pct_' + k] = s.vendas ? 100 * s[k] / s.vendas : null;
      s['dist_' + k] = s.total ? 100 * s[k] / s.total : null;
    }
    return [s];
  }
});
},
function (dash, claude) {
dash.draw('res', (el) => {
  const d = dash.data('resumo');
  if (d.status === 'loading') { el.classList.add('dash-skeleton'); return; }
  el.classList.remove('dash-skeleton');
  if (d.status !== 'ok' || !d.data || !d.data.length) { el.textContent = '—'; return; }
  const v = d.data[0][el.dataset.field];
  el.textContent = el.dataset.fmt === 'pct' ? OC.pct(v) : OC.int(v);
});

dash.draw('periodo', (el) => {
  const d = dash.data('mensal');
  const r = d.status === 'ok' && d.data ? d.data : [];
  if (!r.length) { el.textContent = '—'; return; }
  const f = (x) => OC.MESF[x.mes - 1] + '/' + x.ano;
  el.textContent = r.length === 1 ? f(r[0]) : f(r[0]) + ' a ' + f(r[r.length - 1]);
});

dash.draw('anoSel', (sel) => {
  const d = dash.data('ocorrencias');
  const anos = [...new Set((d.status === 'ok' ? d.data : []).map((r) => Number(r.ano)).filter(Boolean))].sort((a, b) => a - b);
  sel.replaceChildren(new Option('Todos', ''), ...anos.map((a) => new Option(String(a), String(a))));
  sel.value = String(dash.params().ano ?? '');
  sel.onchange = () => dash.setParams({ano: sel.value});
});

dash.draw('tabela', (tb) => {
  const d = dash.data('mensal');
  tb.replaceChildren();
  const rows = d.status === 'ok' && d.data ? d.data : [];
  if (!rows.length) {
    const td = tb.insertRow().insertCell();
    td.colSpan = 9;
    td.textContent = d.status === 'loading' ? 'Carregando…' : d.status === 'error' ? 'Não foi possível carregar os dados.' : 'Nenhum mês neste filtro. Use “+ Adicionar mês” para incluir um.';
    return;
  }
  const cols = [['vendas', ''], ['cancelamentos', ''], ['devolucoes', 'c-dev'], ['procon', 'c-pro'], ['processos', 'c-prc'], ['reclameAqui', 'c-ra'], ['total', ''], ['pct', '']];
  for (const r of rows) {
    const tr = tb.insertRow();
    tr.dataset.key = r.id;
    tr.title = 'Clique para editar este mês';
    tr.insertCell().textContent = OC.MESF[r.mes - 1] + '/' + r.ano;
    for (const [k, cl] of cols) {
      const td = tr.insertCell();
      if (cl) td.className = cl;
      td.textContent = k === 'pct' ? OC.pct(r[k]) : OC.int(r[k]);
    }
    tr.addEventListener('click', () => { if (OC.editar) OC.editar(r.ano, r.mes); });
  }
});

dash.draw('grafico', {
  mount(el) {
    const svg = d3.select(el).append('svg').attr('role', 'img');
    const tip = document.createElement('div');
    tip.className = 'oc-tip';
    tip.hidden = true;
    el.appendChild(tip);
    return {svg, tip};
  },
  update(el, m) {
    const d = dash.data('mensal');
    const svg = m.svg, tip = m.tip;
    tip.hidden = true;
    el.classList.toggle('dash-skeleton', d.status === 'loading');
    const rows = d.status === 'ok' && d.data ? d.data : [];
    const W = Math.max(280, el.clientWidth || 600);
    const H = Math.round(Math.max(240, Math.min(340, W * 0.42)));
    svg.attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).selectAll('*').remove();
    if (!rows.length) {
      svg.attr('aria-label', 'Gráfico sem dados');
      svg.append('text').attr('x', W / 2).attr('y', H / 2).attr('text-anchor', 'middle').style('font-size', '13px')
        .text(d.status === 'error' ? 'Não foi possível carregar o gráfico.' : d.status === 'loading' ? '' : 'Sem dados neste filtro.');
      return;
    }
    svg.attr('aria-label', `Barras de vendas e linha do % de ocorrências sobre vendas, ${rows.length} meses`);
    const mg = {t: 34, r: 50, b: 28, l: 50};
    const x = d3.scaleBand().domain(rows.map((r) => r.id)).range([mg.l, W - mg.r]).padding(0.22);
    const yV = d3.scaleLinear().domain([0, (d3.max(rows, (r) => r.vendas) || 1) * 1.25]).nice().range([H - mg.b, mg.t]);
    const yP = d3.scaleLinear().domain([0, (d3.max(rows, (r) => r.pct) || 1) * 1.1]).nice().range([mg.t + (H - mg.t - mg.b) * 0.5, mg.t + 14]);
    const bw = x.bandwidth(), cx = (r) => x(r.id) + bw / 2;
    const gr = svg.append('defs').append('linearGradient').attr('id', 'ocBar').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    gr.append('stop').attr('offset', '0').attr('stop-color', '#ff2a2a');
    gr.append('stop').attr('offset', '1').attr('stop-color', '#8a0000');
    svg.append('g').selectAll('line').data(yV.ticks(5)).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', yV).attr('y2', yV).style('stroke', '#2b2b2b');
    svg.append('g').selectAll('text').data(yV.ticks(5)).join('text').attr('x', mg.l - 6).attr('y', (v) => yV(v) + 4).attr('text-anchor', 'end').text(OC.curto);
    svg.append('g').selectAll('text').data(yP.ticks(3)).join('text').attr('x', W - mg.r + 6).attr('y', (v) => yP(v) + 4).text(OC.pct1);
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(r.id)).attr('width', bw).attr('y', (r) => yV(r.vendas)).attr('height', (r) => yV(0) - yV(r.vendas)).attr('rx', 2).style('fill', 'url(#ocBar)');
    if (bw >= 42) {
      svg.append('g').selectAll('text').data(rows).join('text').attr('x', cx)
        .attr('y', (r) => (yV(0) - yV(r.vendas) > 20) ? yV(0) - 6 : yV(r.vendas) - 4)
        .attr('text-anchor', 'middle').style('font-weight', '700').style('fill', '#fff').text((r) => OC.int(r.vendas));
    }
    const ln = d3.line().defined((r) => r.pct != null).x(cx).y((r) => yP(r.pct));
    svg.append('path').datum(rows).attr('d', ln).style('fill', 'none').style('stroke', '#fff').style('stroke-width', 2);
    const pts = rows.filter((r) => r.pct != null);
    svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', cx).attr('cy', (r) => yP(r.pct)).attr('r', 4).style('fill', '#fff');
    if (x.step() >= 52) {
      const pill = svg.append('g').selectAll('g').data(pts).join('g').attr('transform', (r) => `translate(${cx(r)},${Math.max(12, yP(r.pct) - 16)})`);
      pill.append('rect').attr('x', -23).attr('y', -9).attr('width', 46).attr('height', 18).attr('rx', 5).style('fill', '#1a0000').style('stroke', '#ff1f1f');
      pill.append('text').attr('text-anchor', 'middle').attr('y', 4).style('fill', '#fff').style('font-weight', '700').text((r) => OC.pct(r.pct));
    }
    const every = Math.max(1, Math.ceil(44 / x.step()));
    svg.append('g').selectAll('text').data(rows.filter((r, i) => i % every === 0)).join('text').attr('x', cx).attr('y', H - 8).attr('text-anchor', 'middle')
      .text((r) => OC.MES[r.mes - 1] + '/' + String(r.ano).slice(2));
    const pad = (x.step() - bw) / 2;
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(r.id) - pad).attr('width', x.step()).attr('y', mg.t).attr('height', H - mg.t - mg.b)
      .style('fill', 'transparent').style('pointer-events', 'all')
      .on('pointerenter pointermove', (ev, r) => {
        tip.replaceChildren();
        const linha = (t, b) => { const e = document.createElement(b ? 'b' : 'div'); e.textContent = t; tip.appendChild(e); };
        linha(OC.MESF[r.mes - 1] + '/' + r.ano, true);
        linha('Vendas: ' + OC.int(r.vendas));
        linha('Ocorrências: ' + OC.int(r.total));
        linha('% sobre vendas: ' + OC.pct(r.pct));
        tip.hidden = false;
        const [px, py] = d3.pointer(ev, el);
        const tw = tip.offsetWidth;
        tip.style.left = Math.max(0, Math.min(px + 12, el.clientWidth - tw)) + 'px';
        tip.style.top = Math.max(0, py - 70) + 'px';
      })
      .on('pointerleave', () => { tip.hidden = true; });
  }
});

dash.draw('pizza', (el) => {
  el.replaceChildren();
  const d = dash.data('resumo');
  if (d.status === 'loading') { el.classList.add('dash-skeleton'); return; }
  el.classList.remove('dash-skeleton');
  if (d.status !== 'ok' || !d.data || !d.data.length) { el.textContent = d.status === 'error' ? 'Não foi possível carregar.' : '—'; return; }
  const s = d.data[0];
  const vals = OC.CATS.map((c) => ({...c, v: s[c.k] || 0}));
  const S = 240, R = S / 2 - 6;
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${S} ${S}`).attr('role', 'img').attr('aria-label', 'Pizza da distribuição das ocorrências por tipo');
  if (!s.total) { svg.append('text').attr('x', S / 2).attr('y', S / 2).attr('text-anchor', 'middle').style('font-size', '13px').text('Sem ocorrências'); return; }
  const g = svg.append('g').attr('transform', `translate(${S / 2},${S / 2})`);
  const arcs = d3.pie().sort(null).value((c) => c.v)(vals.filter((c) => c.v > 0));
  const arc = d3.arc().innerRadius(0).outerRadius(R);
  g.selectAll('path').data(arcs).join('path').attr('d', arc).style('fill', (a) => a.data.cor).style('stroke', '#0b0b0b').style('stroke-width', 1.5);
  const la = d3.arc().innerRadius(R * 0.6).outerRadius(R * 0.6);
  g.selectAll('text').data(arcs.filter((a) => a.data.v / s.total >= 0.04)).join('text')
    .attr('transform', (a) => `translate(${la.centroid(a)})`).attr('text-anchor', 'middle').attr('dy', '0.35em')
    .style('font-size', (a) => a.data.v / s.total > 0.3 ? '20px' : '13px')
    .style('fill', (a) => a.data.k === 'reclameAqui' ? '#111' : '#fff')
    .text((a) => OC.pct1(100 * a.data.v / s.total));
});
},
function (dash, claude) {
(function () {
  const Q = (s) => Array.from(document.querySelectorAll(s));
  const campo = (c) => document.querySelector(`.oc [data-campo='${c}']`);
  const CAMPOS = ['vendas', 'cancelamentos', 'devolucoes', 'procon', 'processos', 'reclameAqui'];
  const msg = (m) => { for (const p of Q('.oc [data-msg]')) p.hidden = p.dataset.msg !== m; };
  const confirmar = (on) => { for (const b of Q(`.oc [data-acao='confirmar']`)) b.hidden = !on; };
  const linhas = () => { const d = dash.data('ocorrencias'); return d.status === 'ok' && d.data ? d.data : []; };
  const atual = () => ({a: Number(campo('ano') ? campo('ano').value : NaN), m: Number(campo('mes') ? campo('mes').value : NaN)});
  const achar = (a, m) => linhas().find((r) => Number(r.ano) === a && Number(r.mes) === m);
  const caminho = (a, m) => `data/team/ocorrencias/${a}-${String(m).padStart(2, '0')}`;
  function preencher() {
    const {a, m} = atual();
    const r = achar(a, m);
    for (const c of CAMPOS) { const el = campo(c); if (el) el.value = r ? String(Number(r[c]) || 0) : ''; }
    for (const b of Q(`.oc [data-acao='excluir']`)) b.disabled = !r;
    confirmar(false);
    msg(r ? 'existente' : 'novo');
    for (const h of Q('.oc [data-titulo]')) h.hidden = h.dataset.titulo !== (r ? 'editar' : 'adicionar');
  }
  function abrir(on) {
    for (const s of Q('.oc #editor')) s.hidden = !on;
    for (const b of Q(`.oc [data-acao='editar']`)) b.setAttribute('aria-expanded', String(on));
  }
  OC.editar = (a, m) => {
    if (campo('ano')) campo('ano').value = String(a);
    if (campo('mes')) campo('mes').value = String(m);
    preencher();
    abrir(true);
    for (const s of Q('.oc #editor')) s.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  };
  for (const b of Q(`.oc [data-acao='editar']`)) b.addEventListener('click', () => {
    const ed = document.querySelector('.oc #editor');
    const abrindo = ed ? ed.hidden : true;
    if (abrindo) {
      const rs = linhas().slice().sort((x, y) => (x.ano - y.ano) || (x.mes - y.mes));
      const u = rs[rs.length - 1];
      if (u) { OC.editar(Number(u.ano), Number(u.mes)); return; }
      msg('novo');
    }
    abrir(abrindo);
  });
  for (const b of Q(`.oc [data-acao='adicionar']`)) b.addEventListener('click', () => {
    const rs = linhas().slice().sort((x, y) => (x.ano - y.ano) || (x.mes - y.mes));
    const u = rs[rs.length - 1];
    const hoje = new Date();
    let a = u ? Number(u.ano) : hoje.getFullYear();
    let m = u ? Number(u.mes) + 1 : hoje.getMonth() + 1;
    if (m > 12) { m = 1; a += 1; }
    while (achar(a, m)) { m += 1; if (m > 12) { m = 1; a += 1; } }
    OC.editar(a, m);
    const v = campo('vendas');
    if (v) v.focus();
  });
  for (const b of Q(`.oc [data-acao='fechar']`)) b.addEventListener('click', () => abrir(false));
  for (const c of ['ano', 'mes']) { const el = campo(c); if (el) el.addEventListener('change', preencher); }
  for (const f of Q(`.oc [data-form='editor']`)) f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const {a, m} = atual();
    if (!(Number.isInteger(a) && a >= 2000 && a <= 2100 && m >= 1 && m <= 12)) { msg('invalido'); return; }
    const row = {ano: a, mes: m};
    for (const c of CAMPOS) {
      const el = campo(c);
      const v = Number(el && el.value !== '' ? el.value : 0);
      if (!(v >= 0) || !Number.isFinite(v)) { msg('invalido'); return; }
      row[c] = Math.round(v);
    }
    try {
      const db = await claude.use('db');
      await db.doc(caminho(a, m)).set(row);
      for (const b of Q(`.oc [data-acao='excluir']`)) b.disabled = false;
      confirmar(false);
      msg('salvo');
    } catch (e) { msg('erro'); }
  });
  for (const b of Q(`.oc [data-acao='excluir']`)) b.addEventListener('click', () => { confirmar(true); msg('confirmar'); });
  for (const b of Q(`.oc [data-acao='confirmar']`)) b.addEventListener('click', async () => {
    const {a, m} = atual();
    try {
      const db = await claude.use('db');
      await db.doc(caminho(a, m)).delete();
      confirmar(false);
      for (const x of Q(`.oc [data-acao='excluir']`)) x.disabled = true;
      msg('excluido');
    } catch (e) { confirmar(false); msg('erro'); }
  });
  for (const sel of Q(`.oc [data-filtro='mes']`)) {
    sel.value = String(dash.params().mes ?? '');
    sel.addEventListener('change', () => dash.setParams({mes: sel.value}));
  }
  for (const b of Q(`.oc [data-acao='limpar']`)) b.addEventListener('click', () => {
    dash.resetParams();
    for (const sel of Q(`.oc [data-filtro='mes']`)) sel.value = '';
  });
})();
},
function (dash, claude) {
(function () {
  const L = d3.formatLocale({decimal: ',', thousands: '.', grouping: [3], currency: ['R$ ', '']});
  const m2 = L.format(',.2f');
  OC.num2 = (v) => (v == null || !isFinite(v)) ? '—' : m2(v);
  OC.brl = (v) => (v == null || !isFinite(v)) ? '—' : 'R$ ' + m2(v);
  OC.dm = (s) => (typeof s === 'string' && s.length >= 10) ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—';
  OC.dmy = (s) => (typeof s === 'string' && s.length >= 10) ? OC.dm(s) + '/' + s.slice(0, 4) : '—';
  OC.ICON = {
    calendario: `<rect x='3' y='5' width='18' height='16' rx='2'/><path d='M3 10h18M8 3v4M16 3v4M8 14h2M12 14h2M8 17h2'/><circle cx='17' cy='17' r='3'/><path d='M15.8 17l.8.8 1.6-1.6'/>`,
    pessoas: `<circle cx='9' cy='8' r='3'/><circle cx='17' cy='9' r='2.5'/><path d='M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 1.8 6 5'/>`,
    pessoa: `<circle cx='12' cy='8' r='4'/><path d='M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7'/>`,
    aperto: `<path d='M2 11l4-4 4 2 3-2 4 1 5 3'/><path d='M6 13l4 4c.6.6 1.4.6 2 0l5-5'/><path d='M9 15l2 2M11 13l2 2'/>`,
    grafico: `<path d='M4 20v-6M10 20V10M16 20V6M3 21h18'/><path d='M4 10l6-5 4 3 6-5'/>`,
    documento: `<path d='M6 2h9l5 5v15H6z'/><path d='M14 2v6h6M9 13h7M9 17h5'/>`,
    dinheiro: `<ellipse cx='10' cy='6' rx='6' ry='2.5'/><path d='M4 6v10c0 1.4 2.7 2.5 6 2.5M16 6v4M4 11c0 1.4 2.7 2.5 6 2.5'/><circle cx='17' cy='16' r='5'/><path d='M17 13.5v5'/>`,
    email: `<rect x='2' y='5' width='17' height='13' rx='2'/><path d='M2 7l8.5 6L19 7'/><circle cx='19' cy='17' r='4'/><path d='M17.5 17l1 1 2-2'/>`,
    reembolso: `<rect x='2' y='5' width='18' height='13' rx='2'/><path d='M14 9H6M8 7L6 9l2 2'/><circle cx='18' cy='17' r='4'/><circle cx='18' cy='17' r='1'/>`
  };
})();

dash.calc('hig_sel', {
  inputs: ['higienizacao'],
  title: 'Mês exibido em Higienização',
  description: 'O mês escolhido na lista; sem escolha, o mais recente.',
  fn: (higienizacao) => {
    const p = dash.params();
    const rows = (higienizacao || []).map((r) => ({id: r.id, ano: Number(r.ano), mes: Number(r.mes), leads: Number(r.leads) || 0, valor: Number(r.valor) || 0}))
      .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
    const r = rows.find((x) => x.id === p.higMes) || rows[rows.length - 1];
    return r ? [r] : [];
  }
});

dash.calc('ree_sel', {
  inputs: ['reembolso'],
  title: 'Competência exibida em Reembolso',
  description: 'A competência escolhida na lista; sem escolha, a mais recente.',
  fn: (reembolso) => {
    const p = dash.params();
    const rows = (reembolso || []).map((r) => ({id: r.id, inicio: String(r.inicio || ''), fim: String(r.fim || ''), valor: Number(r.valor) || 0, total: Number(r.total) || 0}))
      .sort((a, b) => a.inicio.localeCompare(b.inicio));
    const r = rows.find((x) => x.id === p.reeId) || rows[rows.length - 1];
    return r ? [r] : [];
  }
});

dash.draw('val', (el) => {
  const d = dash.data(el.dataset.source);
  if (d.status === 'loading') { el.classList.add('dash-skeleton'); return; }
  el.classList.remove('dash-skeleton');
  const r = d.status === 'ok' && d.data ? d.data[0] : null;
  if (!r) { el.textContent = d.status === 'ok' ? 'Sem registros — use “+ Adicionar”' : '—'; return; }
  const f = el.dataset.fmt, v = r[el.dataset.field];
  el.textContent = f === 'brl' ? OC.brl(v) : f === 'mes' ? OC.MESF[r.mes - 1] + ' de ' + r.ano : f === 'periodo' ? OC.dm(r.inicio) + ' a ' + OC.dm(r.fim) : OC.int(v);
});

dash.draw('higSel', (sel) => {
  const d = dash.data('higienizacao');
  const rows = (d.status === 'ok' ? d.data : []).slice().sort((a, b) => (b.ano - a.ano) || (b.mes - a.mes));
  sel.replaceChildren(...rows.map((r) => new Option(OC.MESF[Number(r.mes) - 1] + '/' + r.ano, r.id)));
  const s = dash.data('hig_sel');
  sel.value = s.status === 'ok' && s.data && s.data[0] ? s.data[0].id : '';
  sel.onchange = () => dash.setParams({higMes: sel.value});
});

dash.draw('reeSel', (sel) => {
  const d = dash.data('reembolso');
  const rows = (d.status === 'ok' ? d.data : []).slice().sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)));
  sel.replaceChildren(...rows.map((r) => new Option(OC.dmy(r.inicio) + ' a ' + OC.dmy(r.fim), r.id)));
  const s = dash.data('ree_sel');
  sel.value = s.status === 'ok' && s.data && s.data[0] ? s.data[0].id : '';
  sel.onchange = () => dash.setParams({reeId: sel.value});
});

function ocTabela(tb, ds, ordenar, celulas, abrir) {
  const d = dash.data(ds);
  tb.replaceChildren();
  const rows = (d.status === 'ok' ? d.data : []).slice().sort(ordenar);
  if (!rows.length) {
    const td = tb.insertRow().insertCell();
    td.colSpan = 3;
    td.textContent = d.status === 'loading' ? 'Carregando…' : d.status === 'error' ? 'Não foi possível carregar os dados.' : 'Nenhum registro ainda.';
    return;
  }
  for (const r of rows) {
    const tr = tb.insertRow();
    tr.dataset.key = r.id;
    tr.title = 'Clique para editar';
    for (const t of celulas(r)) tr.insertCell().textContent = t;
    tr.addEventListener('click', () => abrir(r));
  }
}

dash.draw('higTab', (tb) => ocTabela(tb, 'higienizacao', (a, b) => (b.ano - a.ano) || (b.mes - a.mes),
  (r) => [OC.MESF[Number(r.mes) - 1] + '/' + r.ano, OC.int(r.leads), OC.num2(Number(r.valor))], (r) => OC.forms.hig.carregar(r)));

dash.draw('reeTab', (tb) => ocTabela(tb, 'reembolso', (a, b) => String(b.inicio).localeCompare(String(a.inicio)),
  (r) => [OC.dmy(r.inicio) + ' a ' + OC.dmy(r.fim), OC.num2(Number(r.valor)), OC.num2(Number(r.total))], (r) => OC.forms.ree.carregar(r)));

dash.draw('atuLista', (ul) => {
  const d = dash.data('atualizacoes');
  ul.replaceChildren();
  const rows = (d.status === 'ok' ? d.data : []).slice().sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = d.status === 'loading' ? 'Carregando…' : d.status === 'error' ? 'Não foi possível carregar as atualizações.' : 'Nenhuma atualização. Use “+ Adicionar atualização”.';
    ul.appendChild(li);
    return;
  }
  for (const r of rows) {
    const li = document.createElement('li');
    li.dataset.key = r.id;
    li.title = 'Clique para editar';
    const ic = document.createElement('span');
    ic.className = 'oc-ic';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = OC.ICON[r.icone] || OC.ICON.documento;
    ic.appendChild(svg);
    const tri = document.createElement('span');
    tri.className = 'oc-tri';
    const txt = document.createElement('div');
    txt.className = 'txt';
    txt.textContent = String(r.texto || '');
    li.append(ic, tri, txt);
    li.addEventListener('click', () => OC.forms.atu.carregar(r));
    ul.appendChild(li);
  }
});
},
function (dash, claude) {
OC.form = function (sec, cfg) {
  const S = (q) => Array.from(document.querySelectorAll(`.oc #${sec} ${q}`));
  const F = (k) => S(`[data-f='${k}']`)[0];
  let atual = null;
  const msg = (m) => { for (const p of S('[data-m]')) p.hidden = p.dataset.m !== m; };
  const conf = (on) => { for (const b of S(`[data-a='confirmar']`)) b.hidden = !on; };
  const modo = (id) => {
    atual = id;
    for (const b of S(`[data-a='excluir']`)) b.disabled = !id;
    for (const h of S('[data-t]')) h.hidden = h.dataset.t !== (id ? 'editar' : 'adicionar');
    conf(false);
    msg(id ? 'existente' : 'novo');
  };
  const abrir = (on) => { for (const e of S('.oc-ed')) e.hidden = !on; };
  const linhas = () => { const d = dash.data(cfg.ds); return d.status === 'ok' && d.data ? d.data : []; };
  function carregar(r, novo) {
    for (const c of cfg.campos) { const el = F(c.k); if (el) el.value = r && r[c.k] != null ? String(r[c.k]) : ''; }
    modo(novo ? null : (r && r.id) || null);
    abrir(true);
    for (const e of S('.oc-ed')) e.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  }
  function ler(parcial) {
    const o = {};
    for (const c of cfg.campos) {
      const el = F(c.k);
      const raw = el ? el.value.trim() : '';
      let v = raw;
      if (c.t === 'int') v = raw === '' ? NaN : Number(raw);
      if (c.t === 'money') v = raw === '' ? NaN : Math.round(Number(raw) * 100) / 100;
      if (!parcial && ((c.t === 'int' && !(Number.isInteger(v) && v >= 0)) || (c.t === 'money' && !(v >= 0)) || (c.t === 'date' && raw.length !== 10) || (c.t === 'text' && !raw))) return null;
      o[c.k] = v;
    }
    return o;
  }
  for (const k of cfg.chaves || []) {
    const el = F(k);
    if (el) el.addEventListener('change', () => {
      const id = cfg.id(ler(true));
      const r = id && linhas().find((x) => x.id === id);
      if (r) carregar(r); else modo(null);
    });
  }
  for (const b of S(`[data-a='novo']`)) b.addEventListener('click', () => carregar(cfg.novo(linhas()), true));
  for (const b of S(`[data-a='fechar']`)) b.addEventListener('click', () => abrir(false));
  for (const b of S(`[data-a='excluir']`)) b.addEventListener('click', () => { conf(true); msg('confirmar'); });
  for (const b of S(`[data-a='confirmar']`)) b.addEventListener('click', async () => {
    if (!atual) return;
    try {
      const db = await claude.use('db');
      await db.doc(`${cfg.coll}/${atual}`).delete();
      modo(null);
      msg('excluido');
    } catch (e) { conf(false); msg('erro'); }
  });
  for (const f of S('form')) f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const row = ler(false);
    const id = row ? (cfg.id ? cfg.id(row) : atual) : null;
    if (!row || (cfg.id && !id)) { msg('invalido'); return; }
    try {
      const db = await claude.use('db');
      let salvoId = id;
      if (id) await db.doc(`${cfg.coll}/${id}`).set(row);
      else { const ref = await db.collection(cfg.coll).add(row); salvoId = ref && ref.id ? ref.id : null; }
      modo(salvoId);
      msg('salvo');
    } catch (e) { msg('erro'); }
  });
  return {carregar, novo: () => carregar(cfg.novo(linhas()), true)};
};

OC.forms = {};
OC.forms.hig = OC.form('higienizacao', {
  coll: 'data/team/higienizacao', ds: 'higienizacao', chaves: ['ano', 'mes'],
  campos: [{k: 'ano', t: 'int'}, {k: 'mes', t: 'int'}, {k: 'leads', t: 'int'}, {k: 'valor', t: 'money'}],
  id: (r) => (r && r.ano >= 2000 && r.ano <= 2100 && r.mes >= 1 && r.mes <= 12) ? `${r.ano}-${String(r.mes).padStart(2, '0')}` : null,
  novo: (rows) => {
    const rs = rows.map((r) => ({a: Number(r.ano), m: Number(r.mes)})).sort((x, y) => (x.a - y.a) || (x.m - y.m));
    const u = rs[rs.length - 1], hoje = new Date();
    let a = u ? u.a : hoje.getFullYear(), m = u ? u.m + 1 : hoje.getMonth() + 1;
    if (m > 12) { m = 1; a += 1; }
    return {ano: a, mes: m};
  }
});
OC.forms.ree = OC.form('reembolso', {
  coll: 'data/team/reembolso', ds: 'reembolso', chaves: ['inicio', 'fim'],
  campos: [{k: 'inicio', t: 'date'}, {k: 'fim', t: 'date'}, {k: 'valor', t: 'money'}, {k: 'total', t: 'money'}],
  id: (r) => (r && String(r.inicio).length === 10 && String(r.fim).length === 10 && r.inicio <= r.fim) ? `${r.inicio}_${r.fim}` : null,
  novo: (rows) => {
    const rs = rows.slice().sort((x, y) => String(x.fim).localeCompare(String(y.fim)));
    const u = rs[rs.length - 1];
    let ini = '';
    if (u && String(u.fim).length === 10) { const d = new Date(u.fim + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); ini = d.toISOString().slice(0, 10); }
    return {inicio: ini, total: u ? u.total : ''};
  }
});
OC.forms.atu = OC.form('atualizacoes', {
  coll: 'data/team/atualizacoes', ds: 'atualizacoes',
  campos: [{k: 'texto', t: 'text'}, {k: 'icone', t: 'text'}, {k: 'ordem', t: 'int'}],
  novo: (rows) => ({ordem: (d3.max(rows, (r) => Number(r.ordem)) || 0) + 1, icone: 'calendario'})
});

for (const [sec, calc, f] of [['higienizacao', 'hig_sel', 'hig'], ['reembolso', 'ree_sel', 'ree']]) {
  for (const b of document.querySelectorAll(`.oc #${sec} [data-a='editarSel']`)) b.addEventListener('click', () => {
    const d = dash.data(calc);
    const r = d.status === 'ok' && d.data ? d.data[0] : null;
    if (r) OC.forms[f].carregar(r); else OC.forms[f].novo();
  });
}

(function () {
  const abas = Array.from(document.querySelectorAll('.oc [data-sec]'));
  const btns = Array.from(document.querySelectorAll('.oc [data-aba]'));
  function abrir(id, link) {
    if (!abas.some((s) => s.id === id)) id = 'panorama';
    for (const s of abas) s.hidden = s.id !== id;
    for (const b of btns) { const on = b.dataset.aba === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    if (link) dash.setLink(id);
  }
  for (const b of btns) b.addEventListener('click', () => abrir(b.dataset.aba, true));
  abrir((location.hash || '').slice(1), false);
  let antes = null;
  window.addEventListener('beforeprint', () => {
    if (antes) return;
    antes = abas.map((s) => s.hidden);
    abas.forEach((s, i) => { s.hidden = false; if (i) s.style.breakBefore = 'page'; });
  });
  window.addEventListener('afterprint', () => {
    if (!antes) return;
    abas.forEach((s, i) => { s.hidden = antes[i]; s.style.breakBefore = ''; });
    antes = null;
  });
})();
}
];
