/* Aba Apresentação: roda o painel "Panorama de Ocorrências" dentro da Central de Códigos.
   Faz o papel do ambiente do Claude: entrega os dados (guardados no Supabase)
   e grava o que for editado no próprio painel. */
(function () {
  const COLECOES = ['ocorrencias', 'higienizacao', 'reembolso', 'atualizacoes'];
  const CORES = ['#ff1f1f', '#1e5bff', '#ff8a00', '#a23cff', '#ffe100'];

  // os dados ficam no Supabase; as funções do banco conferem quem pode ver e editar
  async function chamar(rota, corpo) {
    const rpc = window.centralRpc;
    if (rota === 'painel') return { dados: await rpc('painel_dados') };
    if (rota === 'painel/salvar') return rpc('painel_salvar', { p_colecao: corpo.colecao, p_id: corpo.id ?? null, p_dados: corpo.dados });
    if (rota === 'painel/excluir') { await rpc('painel_excluir', { p_colecao: corpo.colecao, p_id: String(corpo.id ?? '') }); return { ok: 1 }; }
    throw new Error('Pedido inválido.');
  }

  window.montarPainel = function (raiz) {
    const st = { status: 'loading', msg: '', dados: {} };
    const calcs = {}, draws = {}, ouvintes = [];
    let params = {}, cache = {}, vivo = true;

    function data(id) {
      if (calcs[id]) {
        if (st.status !== 'ok') return { status: st.status, data: null, message: st.msg };
        if (!(id in cache)) {
          cache[id] = null;
          try { cache[id] = calcs[id].fn(...calcs[id].inputs.map((i) => data(i).data)); } catch (e) { console.error('Painel:', id, e); }
        }
        return { status: 'ok', data: cache[id] };
      }
      if (st.status !== 'ok') return { status: st.status, data: [], message: st.msg, columns: [] };
      const rows = st.dados[id];
      if (!rows) return { status: 'missing', data: [], columns: [] };
      return { status: 'ok', data: rows, columns: rows.length ? Object.keys(rows[0]) : [] };
    }

    function desenhar() {
      if (!vivo) return;
      if (!raiz.isConnected) { vivo = false; obs.disconnect(); return; }
      cache = {};
      for (const el of raiz.querySelectorAll('[data-draw]')) {
        const f = draws[el.dataset.draw]; if (!f) continue;
        try {
          if (typeof f === 'function') f(el);
          else { if (!el.__painel) el.__painel = f.mount ? f.mount(el) : {}; f.update(el, el.__painel); }
        } catch (e) { console.error('Painel: desenho', el.dataset.draw, e); }
      }
      for (const fn of ouvintes) { try { fn(); } catch (e) { console.error(e); } }
    }
    let pendente = 0;
    const agendar = () => { if (!pendente) pendente = requestAnimationFrame(() => { pendente = 0; desenhar(); }); };

    const dash = {
      data, colors: CORES,
      calc: (id, c) => { calcs[id] = { inputs: c.inputs || [], fn: c.fn }; },
      loader: () => {},
      draw: (nome, f) => { draws[nome] = f; },
      onData: (fn) => { ouvintes.push(fn); try { fn(); } catch (e) { console.error(e); } },
      params: () => ({ ...params }),
      setParams: (o) => { for (const [k, v] of Object.entries(o || {})) { if (v === '' || v == null) delete params[k]; else params[k] = v; } agendar(); },
      resetParams: () => { params = {}; agendar(); },
      setLink: () => {},
      refresh: () => carregar(),
    };

    // o painel salva em caminhos como "data/team/ocorrencias/2026-01"
    const partes = (p) => { const m = /^data\/team\/([a-z]+)(?:\/([\w-]+))?$/.exec(p); if (!m || !COLECOES.includes(m[1])) throw new Error('Caminho inválido.'); return { colecao: m[1], id: m[2] }; };
    function aplicar(colecao, id, row) {
      const lista = (st.dados[colecao] || []).filter((r) => r.id !== id);
      if (row) lista.push({ ...row, id });
      st.dados[colecao] = lista; agendar();
    }
    const db = {
      doc: (p) => ({
        set: async (row) => { const { colecao, id } = partes(p); const r = await chamar('painel/salvar', { colecao, id, dados: row }); aplicar(colecao, r.id, r.dados); },
        delete: async () => { const { colecao, id } = partes(p); await chamar('painel/excluir', { colecao, id }); aplicar(colecao, id, null); },
      }),
      collection: (p) => ({
        add: async (row) => { const { colecao } = partes(p); const r = await chamar('painel/salvar', { colecao, dados: row }); aplicar(colecao, r.id, r.dados); return { id: r.id }; },
      }),
    };
    const claude = { use: async (n) => { if (n === 'db') return db; throw new Error('Recurso indisponível: ' + n); } };

    async function carregar() {
      try { const r = await chamar('painel'); st.dados = r.dados; st.status = 'ok'; }
      catch (e) { st.status = 'error'; st.msg = e.message; }
      agendar();
    }

    for (const s of window.PAINEL_SCRIPTS) { try { s(dash, claude); } catch (e) { console.error('Painel: script', e); } }
    let larg = 0;
    const obs = new ResizeObserver(() => { const w = raiz.clientWidth; if (w !== larg) { larg = w; agendar(); } }); obs.observe(raiz);
    desenhar();
    carregar();
  };
})();
