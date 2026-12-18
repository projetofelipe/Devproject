'use strict';
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
let eu = null, NOME = '';
const IC = {
  menu: 'M4 6h16M4 12h16M4 18h16', sair: 'M9 4H5v16h4M15 8l4 4-4 4M19 12H9', chave: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 14.500v2',
  incluir: 'M6 3h8l4 4v14H6zM12 10v7M8.5 13.5h7', limpar: 'M4 6h16M4 11h10M4 16h7M15 15l5 5M20 15l-5 5', mapa: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  usuario: 'M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M3 21c0-4 3-6 7-6 1.500 0 2.800.3 4 .9M18 14v7M14.500 17.500h7', subir: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4', apres: 'M3 4h18v12H3zM12 16v4M8 20h8M7 12l3-3 2 2 5-5', baixar: 'M12 4v12M7 11l5 5 5-5M4 20h16',
};
// el('div.classe', {atributos}, ...filhos): textos entram sempre como texto, nunca como HTML
function el(t, a, ...f) {
  const [tag, ...cl] = t.split('.'), e = document.createElement(tag);
  if (cl.length) e.className = cl.join(' ');
  for (const [k, v] of Object.entries(a || {})) { if (v === false || v == null) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v); }
  e.append(...f.flat().filter((x) => x != null && x !== false)); return e;
}
const NS = 'http://www.w3.org/2000/svg';
function sv(t, a, ...f) { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); e.append(...f); return e; }
const ic = (n) => sv('svg', { class: 'ic', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, sv('path', { d: IC[n] }));
const nf = (n) => Number(n).toLocaleString('pt-BR');
const pl = (n, um, mais) => `${nf(n)} ${n === 1 ? um : mais}`;
const data = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function avisar(t) { const d = el('div', {}, t); $('#aviso').replaceChildren(d); setTimeout(() => d.remove(), 4000); }

/* ---------- conexão com o Supabase ---------- */
const CFG = window.CONFIG || {};
const configurado = !!CFG.supabaseUrl && !/SEU-PROJETO|COLE-AQUI/.test(CFG.supabaseUrl + CFG.chavePublica);
const sb = configurado ? window.supabase.createClient(CFG.supabaseUrl, CFG.chavePublica, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
const emailDe = (login) => { const l = String(login ?? '').trim().toLowerCase(); return l.includes('@') ? l : `${l}@${CFG.dominioLogin}`; };
function traduz(error) {
  const m = String(error?.message || '');
  if (error?.code === 'P0001') {
    if (eu && /sessão terminou/.test(m)) { eu = null; telaEntrar(m); }
    return new Error(m);
  }
  if (error?.code === 'PGRST301' || error?.code === 'PGRST303' || /JWT|jwt/.test(m)) { if (eu) { eu = null; telaEntrar('Sua sessão terminou. Entre novamente.'); } return new Error('Sua sessão terminou. Entre novamente.'); }
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return new Error('Sem conexão com a internet. Confira a rede e tente de novo.');
  console.error(error);
  return new Error('Ocorreu um erro. Tente novamente.');
}
// chama uma função do banco (as regras de acesso ficam todas no Supabase)
async function rpc(nome, args) {
  let r; try { r = await sb.rpc(nome, args || {}); } catch (e) { throw traduz(e); }
  if (r.error) throw traduz(r.error);
  return r.data;
}
// criar usuário e trocar a senha de outra pessoa precisam da função "usuarios" do Supabase
async function funcaoUsuarios(corpo) {
  const { data, error } = await sb.functions.invoke('usuarios', { body: { ...corpo, dominio: CFG.dominioLogin } });
  if (error) {
    let m; try { m = (await error.context.json()).erro; } catch {}
    throw new Error(m || 'Não foi possível falar com a função "usuarios" do Supabase. Confira se ela foi publicada.');
  }
  return data;
}
async function entrar(login, senha) {
  const { error } = await sb.auth.signInWithPassword({ email: emailDe(login), password: String(senha ?? '') });
  if (!error) return;
  if (error.status === 429) throw new Error('Muitas tentativas. Aguarde alguns minutos.');
  if (error.status === 400) throw new Error('Usuário ou senha incorretos.');
  throw traduz(error);
}
// lê a planilha no próprio navegador: o arquivo não é enviado para lugar nenhum
async function lerPlanilha(arq) {
  let buf;
  try { buf = window.BufferP.from(await arq.arrayBuffer()); }
  catch { throw new Error('Não foi possível abrir o arquivo. Se ele foi alterado agora, selecione de novo.'); }
  try { return Planilha.abrir(buf, arq.name); }
  catch (e) { if (e instanceof Planilha.ErroPlanilha) throw e; console.error(e); throw new Error('Não foi possível ler a planilha.'); }
}
const nomeArquivo = (n) => String(n || 'planilha').replace(/[\x00-\x1f\\/:*?"<>|]/g, '_').slice(-150);
const partes = (lista, n) => { const o = []; for (let i = 0; i < lista.length; i += n) o.push(lista.slice(i, i + n)); return o; };
const espera = () => new Promise((ok) => setTimeout(ok, 0));
// executa uma ação de botão/formulário, travando o botão e mostrando o erro em "onde"
async function rodar(bt, onde, f, texto) {
  const antes = bt && [...bt.childNodes]; onde.replaceChildren();
  if (bt) { bt.disabled = true; if (texto) bt.replaceChildren(texto); }
  try { await f(); } catch (e) { onde.replaceChildren(el('div.msg.erro', { role: 'alert' }, e.message)); }
  finally { if (bt) { bt.disabled = false; if (texto) bt.replaceChildren(...antes); } }
}
const campo = (rot, a) => el('label.c', {}, rot, el('input', a));

/* ---------- entrada ---------- */
function porta(titulo, texto, campos, botao, enviar, msg) {
  const er = el('div'), bt = el('button.btn', { type: 'submit' }, botao);
  if (msg) er.append(el('div.msg', {}, msg));
  const f = el('form', { onsubmit: (ev) => { ev.preventDefault(); rodar(bt, er, () => enviar(Object.fromEntries(new FormData(f)))); } },
    el('img', { src: 'icone.svg', alt: '' }), el('h1', {}, titulo), el('p.sub', {}, texto), ...campos, bt, er);
  document.body.className = ''; app.replaceChildren(el('div.porta', {}, f)); $('input', f)?.focus();
}
const SENHA = { type: 'password', required: true, minLength: 8, maxLength: 72 };
const iguais = (d) => { if (d.senha !== d.senha2) throw new Error('As duas senhas não são iguais.'); };
function telaEntrar(msg) {
  porta(NOME, 'Entre com seu usuário e senha.', [campo('Usuário', { name: 'login', required: true, autocomplete: 'username', autocapitalize: 'none' }), campo('Senha', { name: 'senha', type: 'password', required: true, autocomplete: 'current-password' })],
    'Entrar', async (d) => { await entrar(d.login, d.senha); await iniciar(); }, msg);
}
const camposTroca = () => [campo('Senha atual', { name: 'atual', type: 'password', required: true, autocomplete: 'current-password' }), campo('Nova senha (mínimo 8 caracteres)', { name: 'senha', ...SENHA, autocomplete: 'new-password' }), campo('Repita a nova senha', { name: 'senha2', ...SENHA, autocomplete: 'new-password' })];
const trocar = async (d) => {
  iguais(d);
  if (d.atual === d.senha) throw new Error('A nova senha precisa ser diferente da atual.');
  if (d.senha.length > 72) throw new Error('A senha pode ter no máximo 72 caracteres.');
  const conf = await sb.auth.signInWithPassword({ email: emailDe(eu.login), password: d.atual });
  if (conf.error) throw new Error(conf.error.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos.' : 'A senha atual está incorreta.');
  const { error } = await sb.auth.updateUser({ password: d.senha });
  if (error) throw new Error(/different|same/i.test(error.message) ? 'A nova senha precisa ser diferente da atual.' : /weak|password/i.test(error.message) ? 'A senha não foi aceita. Use pelo menos 8 caracteres, misturando letras e números.' : traduz(error).message);
  await rpc('senha_trocada');
  avisar('Senha alterada.');
};

/* ---------- janelas ---------- */
function janela(titulo, filhos, botao, enviar) {
  const er = el('div'), bt = el('button.btn', { type: 'submit' }, botao);
  const f = el('form', { onsubmit: (ev) => { ev.preventDefault(); rodar(bt, er, async () => { await enviar(Object.fromEntries(new FormData(f))); d.close(); }); } },
    el('h2', {}, titulo), ...filhos, er, el('div.fim', {}, el('button.btn.sec', { type: 'button', onclick: () => d.close() }, 'Cancelar'), bt));
  const d = el('dialog', { onclose: () => d.remove() }, f); document.body.append(d); d.showModal();
}

/* ---------- estrutura ---------- */
const PAGINAS = {
  vendas: ['Vendas Região', 'mapa', pgVendas], limpar: ['Limpar Base', 'limpar', pgLimpar],
  codigos: ['Incluir Códigos', 'incluir', pgCodigos, 1], usuarios: ['Criar Usuário', 'usuario', pgUsuarios, 1],
  apresentacao: ['Apresentação', 'apres', pgApresentacao, 2],
};
const ORDEM = ['codigos', 'limpar', 'vendas', 'usuarios', 'apresentacao'];
// 1 = só administrador; 2 = só os administradores listados em "apresentacao" no config.json
const pode = (k) => !PAGINAS[k][3] || (PAGINAS[k][3] === 1 ? eu.perfil === 'admin' : !!eu.apresentacao);
function montar() {
  const itens = ORDEM.filter(pode);
  app.replaceChildren(
    el('header.topo', {}, el('div.marca', {}, el('img', { src: 'icone.svg', alt: '' }), NOME),
      el('button.bt', { 'aria-label': 'Mostrar ou esconder o menu', onclick: () => document.body.classList.toggle(innerWidth > 760 ? 'fechado' : 'aberto') }, ic('menu')),
      el('div.quem', {}, el('b', {}, eu.nome), eu.perfil === 'admin' ? 'Administrador' : 'Visão geral'),
      el('button.bt.sair', { title: 'Trocar minha senha', 'aria-label': 'Trocar minha senha', onclick: () => janela('Trocar minha senha', camposTroca(), 'Salvar', trocar) }, ic('chave')),
      el('button.bt', { onclick: async () => { try { await sb.auth.signOut(); } catch {} eu = null; telaEntrar(); } }, ic('sair'), 'Sair')),
    el('nav.menu', { 'aria-label': 'Menu principal' }, itens.map((k) => el('a', { href: '#' + k, 'data-k': k }, ic(PAGINAS[k][1]), PAGINAS[k][0]))),
    el('main', {}, el('div', { id: 'pg' })));
  rota();
}
function rota() {
  if (!eu || eu.trocar) return;
  let k = location.hash.slice(1); if (!PAGINAS[k] || !pode(k)) k = 'vendas';
  document.body.classList.remove('aberto');
  document.querySelectorAll('.menu a').forEach((a) => { const on = a.dataset.k === k; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  document.title = `${PAGINAS[k][0]} · ${NOME}`;
  const pg = el('div', { id: 'pg' }); $('#pg').replaceWith(pg); scrollTo(0, 0); PAGINAS[k][2](pg);
}
addEventListener('hashchange', rota);
const titulo = (t, s) => [el('h1', {}, t), el('p.sub', {}, s)];

/* ---------- envio de planilha (usado em Incluir e Limpar) ---------- */
function envio(extraAnalise, precisaRegiao, aoPronto) {
  const er = el('div'), passo = el('div'); let vez = 0;
  const nome = el('b', {}, 'Escolha a planilha ou arraste até aqui'), inp = el('input', { type: 'file', accept: '.xlsx,.xlsm,.csv,.txt' });
  const zona = el('label.solta', {}, inp, ic('subir'), nome, el('small', {}, 'Excel (.xlsx) ou CSV, até 80 MB'));
  for (const t of ['dragover', 'dragleave', 'drop']) zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.toggle('em', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0]) usar(e.dataTransfer.files[0]); });
  inp.addEventListener('change', () => { if (inp.files[0]) usar(inp.files[0]); inp.value = ''; });
  async function usar(arq) {
    const v = ++vez; nome.textContent = arq.name; passo.replaceChildren(el('div.msg', {}, 'Lendo a planilha…')); er.replaceChildren();
    if (arq.size > 80 * 1024 * 1024) { passo.replaceChildren(); er.replaceChildren(el('div.msg.erro', {}, 'O arquivo passa do limite de 80 MB.')); return; }
    try { await espera(); const doc = await lerPlanilha(arq); const r = { abas: Planilha.analisar(doc), ...(extraAnalise ? await extraAnalise() : {}) }; if (v === vez) colunas({ doc, nome: nomeArquivo(arq.name) }, r); }
    catch (e) { if (v === vez) { passo.replaceChildren(); er.replaceChildren(el('div.msg.erro', { role: 'alert' }, e.message)); } }
  }
  function colunas(arq, r) {
    const boas = r.abas.filter((a) => a.colunas.length);
    if (!boas.length) { passo.replaceChildren(); er.replaceChildren(el('div.msg.erro', {}, 'A planilha não tem dados.')); return; }
    const ini = boas.find((a) => a.codigo >= 0 && (!precisaRegiao || a.regiao >= 0)) || boas.find((a) => a.codigo >= 0) || boas[0];
    const corpo = el('div');
    const sAba = el('select', { onchange: () => cols(boas.find((a) => a.i === +sAba.value)) }, boas.map((a) => el('option', { value: String(a.i), selected: a === ini }, a.nome)));
    function cols(a) {
      const sel = (g) => el('select', {}, el('option', { value: '' }, 'Escolha…'), a.colunas.map((c) => el('option', { value: String(c.i), selected: c.i === g }, `${c.letra} · ${c.titulo || '(sem título)'}${c.exemplo ? ` (ex.: ${c.exemplo})` : ''}`)));
      const duas = precisaRegiao && a.codigo < 0 && a.colunas.length === 2;
      const sc = sel(duas ? a.colunas[0].i : a.codigo), sr = precisaRegiao && sel(duas ? a.colunas[1].i : a.regiao);
      const faltou = a.codigo < 0 || (precisaRegiao && a.regiao < 0);
      corpo.replaceChildren(el('div.linha', {}, boas.length > 1 && el('label.c', {}, 'Aba', sAba), el('label.c', {}, 'Coluna dos códigos', sc), sr && el('label.c', {}, 'Coluna da região', sr)),
        faltou ? el('div.msg', {}, precisaRegiao ? 'Não achei os títulos "Codigo" e "Regiao" nesta aba. Confira as colunas antes de continuar.' : 'Não achei uma coluna com o título "Codigo" nesta aba. Escolha a coluna certa.') : '',
        aoPronto({ arq, r, extra: () => {
          if (sc.value === '') throw new Error('Escolha a coluna dos códigos.'); if (sr && sr.value === '') throw new Error('Escolha a coluna da região.');
          return { aba: a.i, codigo: +sc.value, cabecalho: Math.max(0, a.cabecalho || 0), regiao: sr ? +sr.value : -1 };
        }, limpar: () => { passo.replaceChildren(); nome.textContent = 'Escolha a planilha ou arraste até aqui'; } }));
    }
    cols(ini); passo.replaceChildren(el('div', {}, el('br'), corpo));
  }
  return [zona, passo, er];
}

/* ---------- Incluir Códigos ---------- */
function pgCodigos(pg) {
  const res = el('div'), lista = el('div');
  pg.append(...titulo('Incluir Códigos', 'Importe uma planilha com uma coluna de códigos e outra de região. A região pode ser a sigla ou o nome do estado, ou uma das cinco regiões do Brasil.'),
    el('div.card', {}, envio(null, true, ({ arq, extra, limpar }) => {
      const er = el('div'), sub = el('input', { type: 'checkbox' }), bt = el('button.btn', { type: 'button' }, 'Importar códigos'); res.replaceChildren();
      bt.onclick = () => {
        if (sub.checked && !confirm('Todos os códigos já importados serão apagados e trocados pelos desta planilha. Não dá para desfazer. Continuar?')) return;
        rodar(bt, er, async () => {
          const r = await importar(arq, extra(), sub.checked, (t) => bt.replaceChildren(t)); limpar();
          res.replaceChildren(el('div.msg.bom', { role: 'status' }, el('b', {}, pl(r.novos, 'código novo importado', 'códigos novos importados') + '.'),
            el('ul', {}, r.atualizados > 0 && el('li', {}, pl(r.atualizados, 'código já estava na base; a região foi atualizada.', 'códigos já estavam na base; a região foi atualizada.')),
              r.repetidos > 0 && el('li', {}, pl(r.repetidos, 'linha repetida na planilha foi contada uma vez só.', 'linhas repetidas na planilha foram contadas uma vez só.')),
              r.vazias > 0 && el('li', {}, pl(r.vazias, 'linha sem código foi ignorada.', 'linhas sem código foram ignoradas.')))),
          r.totalSem > 0 && el('div.msg.erro', {}, pl(r.totalSem, 'código está com região não reconhecida', 'códigos estão com região não reconhecida') + '. Eles são usados em Limpar Base, mas não aparecem no mapa: ' + r.semRegiao.map(([v, n]) => `${v} (${nf(n)})`).join(', ') + '.'));
          carregar();
        }, 'Importando…');
      };
      return el('div', {}, el('label.chk', {}, sub, el('span', {}, 'Apagar os códigos atuais e ficar só com os desta planilha')), bt, er);
    })), res, el('br'), lista);
  async function carregar() {
    try {
      const r = await rpc('importacoes_lista');
      lista.replaceChildren(el('h2', {}, `Importações (${pl(r.total, 'código na base', 'códigos na base')})`), el('div.tab', {}, r.lista.length ? el('table', {}, el('thead', {}, el('tr', {}, ['Arquivo', 'Importado por', 'Data'].map((t) => el('th', {}, t)), el('th.num', {}, 'Novos'), el('th.num', {}, 'Atualizados'), el('th'))),
        el('tbody', {}, r.lista.map((i) => el('tr', {}, el('td', {}, i.arquivo), el('td', {}, i.usuario), el('td', {}, data(i.criado)), el('td.num', {}, nf(i.novos)), el('td.num', {}, nf(i.atualizados)),
          el('td', {}, el('div.acoes', {}, el('button.btn.sec.mini', { onclick: async () => {
            if (!confirm(`Excluir a importação "${i.arquivo}"? ${pl(i.na_base, 'código que entrou por ela sai', 'códigos que entraram por ela saem')} da base. Não dá para desfazer.`)) return;
            try { await rpc('importacao_excluir', { p_id: i.id }); avisar('Importação excluída.'); } catch (e) { avisar(e.message); } carregar();
          } }, 'Excluir'))))))) : el('div.vazio', {}, 'Nenhuma planilha importada ainda.')));
    } catch (e) { lista.replaceChildren(el('div.msg.erro', {}, e.message)); }
  }
  carregar();
}

// Lê a planilha aqui, reconhece as regiões e manda os códigos ao banco em partes.
// Eles só entram na base quando a última parte chega (tudo ou nada).
async function importar({ doc, nome }, o, substituir, progresso) {
  const { aba, codigo: cc, regiao: cr, cabecalho: cab } = o;
  if (cc === cr) throw new Error('Código e região precisam ser colunas diferentes.');
  const itens = new Map(); let lidas = 0, vazias = 0;
  for (const l of Planilha.linhas(doc, aba, [cc, cr])) {
    if (l.r <= cab) continue;
    const k = Planilha.chave(l.cels[cc]), reg = String(l.cels[cr] ?? '').trim();
    if (!k) { if (reg) vazias++; continue; }
    lidas++; itens.set(k, { codigo: String(l.cels[cc]).trim(), reg });
  }
  if (!itens.size) throw new Error('Nenhum código foi encontrado na coluna escolhida.');
  const ler = Regioes.criarLeitor(new Set([...itens.values()].map((i) => i.reg)));
  const sem = new Map(), linhas = [];
  for (const [k, i] of itens) {
    const g = ler(i.reg);
    if (!g) sem.set(i.reg || '(vazia)', (sem.get(i.reg || '(vazia)') || 0) + 1);
    linhas.push([k, i.codigo, g?.uf ?? null, g?.macro ?? null, i.reg]);
  }
  const lote = crypto.randomUUID(), pedacos = partes(linhas, 5000);
  for (let i = 0; i < pedacos.length; i++) {
    if (pedacos.length > 1) progresso(`Enviando… ${Math.round(i / pedacos.length * 100)}%`);
    await rpc('importar_parte', { p_lote: lote, p_itens: pedacos[i] });
  }
  progresso('Gravando…');
  const r = await rpc('importar_concluir', { p_lote: lote, p_arquivo: nome, p_substituir: !!substituir });
  return { novos: r.novos, atualizados: r.atualizados, repetidos: lidas - itens.size, vazias, semRegiao: [...sem].sort((a, b) => b[1] - a[1]).slice(0, 10), totalSem: [...sem.values()].reduce((a, b) => a + b, 0) };
}

/* ---------- Limpar Base ---------- */
function pgLimpar(pg) {
  const res = el('div');
  pg.append(...titulo('Limpar Base', 'Envie sua planilha. O sistema retira todas as linhas cujo código esteja na lista do Incluir Códigos e devolve o arquivo limpo. A sua planilha original não é alterada.'),
    el('div.card', {}, envio(() => rpc('base_info'), false, ({ arq, r, extra }) => {
      res.replaceChildren(); const er = el('div'), temBase = r.total > 0 || r.tem, bt = el('button.btn', { type: 'button', disabled: !temBase }, 'Limpar base');
      bt.onclick = () => rodar(bt, er, async () => { res.replaceChildren(); const x = await limparBase(arq, extra(), (t) => bt.replaceChildren(t)); mostrar(x); }, 'Limpando…');
      return el('div', {}, el('div.msg', {}, r.total ? `A lista tem ${pl(r.total, 'código', 'códigos')} para comparar.` : r.tem ? 'A lista de códigos está pronta para comparar.' : 'Ainda não há códigos importados. O administrador precisa usar "Incluir Códigos" primeiro.'), el('br'), bt, er);
    })), res);
  function mostrar(x) {
    res.replaceChildren(el('div.nums', {}, [['Linhas analisadas', x.linhas], ['Linhas retiradas', x.retiradas], ['Linhas restantes', x.restantes], ['Códigos encontrados', x.codigos]].map(([t, n]) => el('div', {}, el('span', {}, t), el('b', {}, nf(n))))),
      el('div.linha', {}, el('a.btn', { href: x.limpa, download: x.nomeLimpa }, ic('baixar'), 'Baixar planilha limpa'), x.fora && el('a.btn.sec', { href: x.fora, download: x.nomeFora }, ic('baixar'), 'Baixar linhas retiradas')),
      x.avisos.length ? el('div.msg', {}, el('ul', {}, x.avisos.map((a) => el('li', {}, a)))) : '', el('p.sub', {}, el('br'), 'Os arquivos ficam disponíveis enquanto esta página estiver aberta.'));
  }
}

// A planilha é limpa aqui no navegador. Só os códigos dela vão ao banco, que responde
// quais estão na base; a lista completa de códigos nunca sai do Supabase.
let arquivosGerados = [];
async function limparBase({ doc, nome }, o, progresso) {
  const { aba, codigo: cc, cabecalho: cab } = o;
  const lidas = [], chaves = new Set();
  for (const l of Planilha.linhas(doc, aba, [cc])) {
    if (l.r <= cab) continue;
    const k = Planilha.chave(l.cels[cc]); lidas.push([l.r, k]); if (k) chaves.add(k);
  }
  const base = new Set(), pedacos = partes([...chaves], 5000);
  for (let i = 0; i < pedacos.length; i++) {
    if (pedacos.length > 1) progresso(`Comparando… ${Math.round(i / pedacos.length * 100)}%`);
    for (const c of await rpc('codigos_na_base', { p_chaves: pedacos[i] })) base.add(c);
  }
  progresso('Gerando arquivos…'); await espera();
  const sai = new Set(), fica = new Set(), achados = new Set();
  for (const [r, k] of lidas) { if (k && base.has(k)) { sai.add(r); achados.add(k); } else fica.add(r); }
  const i = nome.lastIndexOf('.'), ext = i > 0 ? nome.slice(i) : '', bn = i > 0 ? nome.slice(0, i) : nome;
  for (const u of arquivosGerados) URL.revokeObjectURL(u); arquivosGerados = [];
  const url = (buf) => { const u = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' })); arquivosGerados.push(u); return u; };
  const limpa = Planilha.filtrar(doc, aba, sai);
  const r = { linhas: lidas.length, retiradas: sai.size, restantes: fica.size, codigos: achados.size, avisos: limpa.avisos, limpa: url(limpa.buf), nomeLimpa: `${bn} - limpa${ext}` };
  if (sai.size) { r.fora = url(Planilha.filtrar(doc, aba, fica).buf); r.nomeFora = `${bn} - linhas retiradas${ext}`; }
  return r;
}

/* ---------- Criar Usuário ---------- */
function pgUsuarios(pg) {
  const er = el('div'), lista = el('div'), bt = el('button.btn', { type: 'submit' }, 'Criar usuário');
  const perfil = (p) => el('select', { name: 'perfil' }, el('option', { value: 'geral', selected: p === 'geral' }, 'Visão geral'), el('option', { value: 'admin', selected: p === 'admin' }, 'Administrador'));
  const f = el('form.card', { autocomplete: 'off', onsubmit: (ev) => { ev.preventDefault(); rodar(bt, er, async () => { const d = Object.fromEntries(new FormData(f)); await funcaoUsuarios({ acao: 'criar', ...d }); f.reset(); er.replaceChildren(el('div.msg.bom', {}, `Usuário "${d.login.trim().toLowerCase()}" criado. Passe a senha provisória para ${d.nome}; no primeiro acesso o sistema pede uma nova.`)); carregar(); }); } },
    el('div.linha', {}, campo('Nome', { name: 'nome', required: true, maxLength: 80 }), campo('Usuário', { name: 'login', required: true, autocapitalize: 'none' }), campo('Senha provisória (mín. 8)', { name: 'senha', ...SENHA, autocomplete: 'new-password' }), el('label.c', {}, 'Perfil', perfil('geral')), bt), er);
  pg.append(...titulo('Criar Usuário', 'Visão geral acessa Limpar Base e Vendas Região. Administrador acessa tudo, inclusive a importação de códigos e os usuários.'), f, lista);
  const muda = async (d, ok) => { try { await rpc('usuario_alterar', { p_id: d.id, p_perfil: d.perfil ?? null, p_ativo: d.ativo ?? null }); avisar(ok); } catch (e) { avisar(e.message); } carregar(); };
  async function carregar() {
    try {
      const r = { lista: await rpc('usuarios_lista') };
      lista.replaceChildren(el('div.tab', {}, el('table', {}, el('thead', {}, el('tr', {}, ['Nome', 'Usuário', 'Perfil', 'Situação', 'Criado em', ''].map((t) => el('th', {}, t)))),
        el('tbody', {}, r.lista.map((u) => el('tr', {}, el('td', {}, u.nome), el('td', {}, u.login), el('td', {}, u.perfil === 'admin' ? 'Administrador' : 'Visão geral'),
          el('td', {}, el(u.ativo ? 'span.selo.bom' : 'span.selo.ruim', {}, u.ativo ? 'Ativo' : 'Desativado'), u.ativo && u.trocar ? ' aguardando 1º acesso' : ''), el('td', {}, data(u.criado)),
          el('td', {}, u.id === eu.id ? el('div.acoes', {}, 'Você') : el('div.acoes', {},
            el('button.btn.sec.mini', { onclick: () => janela(`Perfil de ${u.nome}`, [el('label.c', {}, 'Perfil', perfil(u.perfil))], 'Salvar', (d) => muda({ id: u.id, perfil: d.perfil }, 'Perfil alterado.')) }, 'Perfil'),
            el('button.btn.sec.mini', { onclick: () => janela(`Nova senha para ${u.nome}`, [el('p', {}, 'No próximo acesso o sistema pede para a pessoa trocar.'), campo('Senha provisória (mín. 8)', { name: 'senha', ...SENHA, autocomplete: 'new-password' })], 'Salvar', async (d) => { await funcaoUsuarios({ acao: 'senha', id: u.id, senha: d.senha }); avisar('Senha alterada.'); carregar(); }) }, 'Nova senha'),
            el('button.btn.sec.mini', { onclick: () => muda({ id: u.id, ativo: !u.ativo }, u.ativo ? 'Usuário desativado.' : 'Usuário ativado.') }, u.ativo ? 'Desativar' : 'Ativar')))))))));
    } catch (e) { lista.replaceChildren(el('div.msg.erro', {}, e.message)); }
  }
  carregar();
}

/* ---------- Vendas Região ---------- */
const RAMPA = ['#fbe3e1', '#f2b9b5', '#e28781', '#c9504e', '#a3201f', '#750d10'];
const FORA = { RN: [634, 152], PB: [634, 180], PE: [634, 208], AL: [634, 236], SE: [634, 264], ES: [572, 388], RJ: [548, 452] };
const AJUSTE = { GO: [362, 352], DF: [410.500, 318], MG: [462, 356], PA: [318, 165], MA: [448, 160], PI: [486, 208], AM: [140, 150], SP: [392, 430], AP: [347, 58] };
const CENTRO = { N: [215, 165], NE: [500, 215], CO: [318, 325], SE: [452, 385], S: [345, 515] };
function pgVendas(pg) {
  let modo = 'uf', sel = null, dados = null, filtro = '';
  const de = el('input', { type: 'date' }), ate = el('input', { type: 'date' }), sMac = el('select', {}, el('option', { value: '' }, 'Todo o Brasil'));
  const bUf = el('button', { type: 'button', onclick: () => troca('uf') }, 'Estados'), bMac = el('button', { type: 'button', onclick: () => troca('macro') }, 'Regiões');
  const nums = el('div.nums'), caixa = el('div'), nota = el('div'), rank = el('ol.rank'), tRank = el('h2');
  const dica = el('div', { id: 'dica', hidden: true });
  const fMac = el('label.c', {}, 'Região do Brasil', sMac);
  const adm = eu.perfil === 'admin'; // Visão geral vê só a %, sem a quantidade de códigos
  pg.append(...titulo('Vendas Região', (adm ? 'Quantidade de códigos importados em cada região.' : 'Participação de cada região nos códigos importados.') + ' Clique no mapa ou na lista para destacar.'),
    el('div.card', {}, el('div.linha', {}, el('div.seg', { role: 'group', 'aria-label': 'Agrupar por' }, bUf, bMac), fMac, el('label.c', {}, 'Importado de', de), el('label.c', {}, 'Importado até', ate),
      el('button.btn.sec', { type: 'button', onclick: () => { de.value = ate.value = sMac.value = filtro = ''; sel = null; buscar(); } }, 'Limpar filtros'))),
    nums, el('div.painel', {}, el('div.card', {}, caixa, nota), el('div.card', {}, tRank, rank)), dica);
  de.onchange = ate.onchange = () => buscar();
  sMac.onchange = () => { filtro = sMac.value; sel = null; desenhar(); };
  function troca(m) { modo = m; sel = null; filtro = sMac.value = ''; desenhar(); }
  let vez = 0;
  async function buscar(primeira) {
    const v = ++vez, t = (x, d) => { const [a, m, dd] = x.split('-').map(Number); return new Date(a, m - 1, dd + d).getTime(); };
    try {
      const r = { ...await rpc('vendas', { p_de: de.value ? t(de.value, 0) : 0, p_ate: ate.value ? t(ate.value, 1) : 0 }), macros: Regioes.MACRO, ufs: Regioes.UF }; if (v !== vez) return; dados = r;
      if (sMac.options.length === 1) for (const k in r.macros) sMac.append(el('option', { value: k }, r.macros[k]));
      if (primeira && r.grupos.some((g) => g.macro) && !r.grupos.some((g) => g.uf)) modo = 'macro';
      desenhar();
    } catch (e) { if (v === vez) nums.replaceChildren(el('div.msg.erro', {}, e.message)); }
  }
  function desenhar() {
    if (!dados) return; dica.hidden = true;
    bUf.setAttribute('aria-pressed', modo === 'uf'); bMac.setAttribute('aria-pressed', modo === 'macro'); fMac.hidden = modo === 'macro';
    const nomeDe = (k) => modo === 'uf' ? dados.ufs[k][0] : dados.macros[k], chaves = Object.keys(modo === 'uf' ? dados.ufs : dados.macros).filter((k) => !filtro || dados.ufs[k][1] === filtro);
    const n = Object.fromEntries(chaves.map((k) => [k, 0])); let semMapa = 0, soMacro = 0;
    for (const g of dados.grupos) { if (!g.macro) semMapa += g.n; else if (modo === 'uf' && !g.uf) { if (!filtro || g.macro === filtro) soMacro += g.n; } const k = g[modo]; if (k in n) n[k] += g.n; }
    const total = Object.values(n).reduce((a, b) => a + b, 0), ord = chaves.filter((k) => n[k]).sort((a, b) => n[b] - n[a] || a.localeCompare(b)), max = ord.length ? n[ord[0]] : 0;
    const nivel = (v) => !v ? -1 : adm && max <= 6 ? Math.min(5, Math.round((v / max) * 5)) : Math.min(5, Math.floor((v / max) * 6)), cor = (v) => v ? RAMPA[nivel(v)] : '#fff';
    const pct = (v) => total ? (v / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '0%';
    const qt = (v) => adm ? nf(v) : pct(v), qtd = (v) => adm ? `${pl(v, 'código', 'códigos')} · ${pct(v)}` : pct(v);
    const lideres = ord.filter((k) => n[k] === max);
    const cart = sel ? [...(adm ? [[nomeDe(sel), nf(n[sel])], ['Parte do total', pct(n[sel])]] : [[nomeDe(sel), pct(n[sel])]]), ['Posição', n[sel] ? `${ord.filter((k) => n[k] > n[sel]).length + 1}º` : 'Sem códigos']]
            : [...(adm ? [['Códigos no mapa', nf(total)]] : []), [modo === 'uf' ? 'Estado com mais códigos' : 'Região com mais códigos', !ord.length ? 'Nenhum' : lideres.length > 1 ? `${lideres.length} empatados` : nomeDe(ord[0])], [modo === 'uf' ? 'Estados com códigos' : 'Regiões com códigos', `${ord.length} de ${chaves.length}`]];
    nums.replaceChildren(...cart.map(([t, v]) => el('div', {}, el('span', {}, t), el('b', {}, v))));
    const escolher = (k) => { sel = sel === k ? null : k; desenhar(); };
    const s = sv('svg', { id: 'mapa', viewBox: '-4 -6 704 650', role: 'group', 'aria-label': 'Mapa do Brasil com a quantidade de códigos' }), formas = {}, textos = sv('g', {});
    for (const m of window.MAPA) {
      const k = modo === 'uf' ? m.uf : dados.ufs[m.uf][1], dentro = k in n;
      if (!formas[k]) {
        const g = formas[k] = sv('g', dentro ? { role: 'button', tabindex: '0', 'data-k': k, 'aria-pressed': String(sel === k), 'aria-label': `${nomeDe(k)}: ${qtd(n[k])}` } : {}); s.append(g);
        if (dentro) {
          const mostra = (x, y) => { dica.replaceChildren(el('b', {}, nomeDe(k)), qtd(n[k])); dica.hidden = false; dica.style.left = Math.min(x + 14, innerWidth - dica.offsetWidth - 8) + 'px'; dica.style.top = Math.min(y + 14, innerHeight - dica.offsetHeight - 8) + 'px'; };
          g.addEventListener('pointermove', (e) => mostra(e.clientX, e.clientY)); g.addEventListener('pointerleave', () => dica.hidden = true);
          g.addEventListener('focus', () => { if (!g.matches(':focus-visible')) return; const b = g.getBoundingClientRect(); mostra(b.x + b.width / 2, b.y + b.height / 2); }); g.addEventListener('blur', () => dica.hidden = true);
          g.addEventListener('click', () => escolher(k)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); escolher(k); $(`#mapa [data-k="${k}"]`)?.focus(); } });
        }
      }
      formas[k].append(sv('path', { d: m.d, class: 'uf' + (!dentro || (sel && sel !== k) ? ' fraco' : '') + (sel === k ? ' sel' : ''), fill: dentro ? cor(n[k]) : '#fff' }));
      if (modo === 'uf' && dentro) rotulo(m.uf, m.c);
    }
    if (modo === 'macro') for (const k in CENTRO) { const [x, y] = CENTRO[k]; const t = sv('text', { x, y, class: 'g' + (n[k] && nivel(n[k]) >= 3 && !(sel && sel !== k) ? ' cl' : '') }, k); if (n[k]) t.append(sv('tspan', { x, dy: 19, class: 'q' }, qt(n[k]))); textos.append(t); }
    function rotulo(k, c) {
      const f = FORA[k], [x, y] = f || AJUSTE[k] || c;
      if (f) { textos.append(sv('line', { x1: c[0], y1: c[1], x2: x - 3, y2: y - 4 })); const t = sv('text', { x, y, class: 'fora' }, k); if (n[k]) t.append(sv('tspan', { dx: 4, class: 'q' }, qt(n[k]))); textos.append(t); return; }
      const t = sv('text', { x, y: n[k] && k !== 'DF' ? y : y + 4, class: (k === 'DF' ? 'mini' : '') + (k !== 'DF' && nivel(n[k]) >= 3 && !(sel && sel !== k) ? ' cl' : '') }, k);
      if (k === 'DF' && nivel(n.GO ?? 0) >= 3 && !(sel && sel !== 'GO')) t.classList.add('cl');
      if (n[k]) t.append(k === 'DF' ? sv('tspan', {}, ' ' + qt(n[k])) : sv('tspan', { x, dy: 13, class: 'q' }, qt(n[k]))); textos.append(t);
    }
    s.append(textos);
    caixa.replaceChildren(s, el('div.leg', {}, 'Sem códigos', el('i'), 'Menos', el('span.esc', {}, RAMPA.map((c) => { const i = el('i'); i.style.background = c; return i; })), 'Mais'));
    nota.replaceChildren(...[!dados.grupos.length && 'Nenhum código neste período. O mapa é preenchido quando o administrador importa uma planilha em Incluir Códigos.',
      soMacro > 0 && `${adm ? pl(soMacro, 'código informa', 'códigos informam') : 'Alguns códigos informam'} só a região do Brasil, sem o estado. Veja em "Regiões".`,
      semMapa > 0 && (adm ? `${pl(semMapa, 'código está', 'códigos estão')} sem região reconhecida e não aparece${semMapa === 1 ? '' : 'm'} no mapa.` : 'Alguns códigos estão sem região reconhecida e não aparecem no mapa.')].filter(Boolean).map((t) => el('div.msg', {}, t)));
    tRank.textContent = modo === 'uf' ? 'Estados com mais códigos' : 'Regiões com mais códigos';
    rank.replaceChildren(...(ord.length ? ord.map((k) => { const i = el('i'); i.style.width = n[k] / max * 100 + '%'; return el('li', {}, el('button', { type: 'button', 'aria-pressed': String(sel === k), onclick: () => escolher(k) }, el('b', {}, k), el('span', {}, nomeDe(k)), el('span.v', {}, adm ? `${nf(n[k])} · ${pct(n[k])}` : pct(n[k])), el('span.b', {}, i))); }) : [el('li.vazio', {}, 'Nada para mostrar ainda.')]));
  }
  buscar(true);
}

/* ---------- início ---------- */
async function iniciar() {
  NOME = CFG.nome || 'Central de Códigos'; document.title = NOME;
  if (!configurado) return porta(NOME, 'O site ainda não foi ligado ao banco de dados. Preencha o endereço e a chave do Supabase no arquivo config.js.', [], 'Tentar de novo', iniciar);
  const { data } = await sb.auth.getSession();
  if (!data.session) { eu = null; return telaEntrar(); }
  let p;
  try { p = await rpc('inicio'); } catch (e) { eu = null; await sb.auth.signOut().catch(() => {}); return telaEntrar(e.message); }
  if (!p || !p.ativo) { eu = null; await sb.auth.signOut().catch(() => {}); return telaEntrar(p ? 'Este usuário está desativado. Fale com o administrador.' : 'Este usuário não tem acesso ao sistema. Fale com o administrador.'); }
  eu = p;
  if (eu.trocar) return porta('Crie sua senha', `Olá, ${eu.nome}. Troque a senha provisória por uma só sua.`, camposTroca(), 'Salvar e entrar', async (d) => { await trocar(d); await iniciar(); });
  montar();
}
iniciar().catch((e) => app.replaceChildren(el('div.porta', {}, el('form', {}, el('div.msg.erro', {}, e.message)))));

/* ---------- Apresentação (painel Panorama de Ocorrências) ---------- */
let apresCarregado = null;
function carregarApres() {
  const js = (src) => new Promise((ok, no) => { const e = el('script', { src }); e.onload = ok; e.onerror = () => no(new Error('Não foi possível abrir a Apresentação.')); document.head.append(e); });
  if (!apresCarregado) apresCarregado = (async () => {
    document.head.append(el('link', { rel: 'stylesheet', href: 'apresentacao/painel.css' }));
    await js('apresentacao/d3.min.js'); await js('apresentacao/painel-scripts.js'); await js('apresentacao/painel.js');
    const r = await fetch('apresentacao/painel.html'); if (!r.ok) throw new Error('Não foi possível abrir a Apresentação.');
    return r.text();
  })().catch((e) => { apresCarregado = null; throw e; });
  return apresCarregado;
}
async function pgApresentacao(pg) {
  pg.append(el('div.msg', {}, 'Carregando…'));
  try {
    const html = await carregarApres();
    if (!pg.isConnected) return;
    const tpl = document.createElement('template'); tpl.innerHTML = html; // arquivo do próprio sistema, não vem de usuários
    pg.replaceChildren(tpl.content);
    window.montarPainel(pg.querySelector('.oc'));
    botaoTelaCheia(pg.querySelector('.oc'));
  } catch (e) { pg.replaceChildren(el('div.msg.erro', { role: 'alert' }, e.message)); }
}

/* Botão "Tela cheia": mostra o painel ocupando a tela toda, como numa apresentação.
   Em tela cheia, as setas ← → (ou PageUp/PageDown) trocam de aba e Esc sai. */
function botaoTelaCheia(oc) {
  const menu = oc && oc.querySelector('.oc-menu'); if (!menu || !oc.requestFullscreen) return;
  const b = el('button.oc-tela', { type: 'button', title: 'Mostrar o painel em tela cheia (Esc para sair)' });
  const rotulo = () => { const on = document.fullscreenElement === oc; b.textContent = on ? '✕ Sair da tela cheia' : '⛶ Tela cheia'; b.setAttribute('aria-pressed', String(on)); };
  b.addEventListener('click', () => { (document.fullscreenElement === oc ? document.exitFullscreen() : oc.requestFullscreen()).catch(() => {}); });
  menu.append(b); rotulo();
  const mudou = () => { if (!oc.isConnected) { document.removeEventListener('fullscreenchange', mudou); document.removeEventListener('keydown', tecla); return; } rotulo(); };
  const tecla = (e) => {
    if (document.fullscreenElement !== oc || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const passo = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]; if (!passo) return;
    const abas = [...oc.querySelectorAll('.oc-menu [data-aba]')], i = abas.findIndex((x) => x.classList.contains('on'));
    const prox = abas[(i + passo + abas.length) % abas.length]; if (prox) { e.preventDefault(); prox.click(); oc.scrollTop = 0; }
  };
  document.addEventListener('fullscreenchange', mudou); document.addEventListener('keydown', tecla);
}

window.centralRpc = rpc;
