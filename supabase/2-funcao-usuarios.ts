// CENTRAL DE CÓDIGOS · função "usuarios" (Supabase > Edge Functions)
// Cria usuários e define senhas provisórias. Isso precisa da chave secreta do projeto,
// que fica só aqui dentro do Supabase e nunca vai para o site.
// Só aceita pedidos de administradores ativos.

const URL_BASE = Deno.env.get('SUPABASE_URL')!;
function chaveSecreta(): string {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); const v = k.default || Object.values(k)[0]; if (v) return String(v); } catch { /* usa a chave antiga */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}
const SECRETA = chaveSecreta();

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
class Erro extends Error { constructor(public st: number, m: string) { super(m); } }
const resposta = (st: number, o: unknown) => new Response(JSON.stringify(o), { status: st, headers: { ...CORS, 'Content-Type': 'application/json' } });

function cab(extra: Record<string, string> = {}) {
  // igual ao supabase-js: a chave secreta vai no apikey e no Authorization
  return { apikey: SECRETA, Authorization: `Bearer ${SECRETA}`, 'Content-Type': 'application/json', ...extra };
}
async function chamar(caminho: string, init: RequestInit = {}) {
  const r = await fetch(URL_BASE + caminho, { ...init, headers: cab((init.headers || {}) as Record<string, string>) });
  const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { /* texto */ }
  if (!r.ok) {
    const m = String(j?.msg || j?.message || j?.error_description || t || r.status);
    if (/already been registered|already exists|email_exists/i.test(m)) throw new Erro(409, 'Já existe uma pessoa com esse usuário.');
    if (/password/i.test(m)) throw new Erro(400, 'A senha não foi aceita. Use pelo menos 8 caracteres, misturando letras e números.');
    if (/email/i.test(m)) throw new Erro(400, 'Esse usuário não foi aceito. Use letras sem acento, números, ponto ou hífen.');
    console.error(caminho, r.status, t);
    throw new Erro(500, `Ocorreu um erro inesperado. Tente novamente. (detalhe: ${caminho.split('?')[0]} ${r.status} ${m.slice(0, 120)})`);
  }
  return j;
}

const validaSenha = (s: unknown) => { if (typeof s !== 'string' || s.length < 8 || s.length > 72) throw new Erro(400, 'A senha precisa ter de 8 a 72 caracteres.'); return s; };
const validaLogin = (v: unknown) => { const s = String(v ?? '').trim().toLowerCase(); if (!/^[a-z0-9._@-]{3,60}$/.test(s)) throw new Erro(400, 'O usuário precisa ter de 3 a 60 caracteres: letras sem acento, números, ponto, hífen ou @.'); return s; };
const validaNome = (v: unknown) => { const s = String(v ?? '').trim(); if (!s || s.length > 80) throw new Erro(400, 'Informe o nome (até 80 caracteres).'); return s; };
const validaDominio = (v: unknown) => { const s = String(v ?? '').trim().toLowerCase(); if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) throw new Erro(400, 'Domínio de login inválido no config.js.'); return s; };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (req.method !== 'POST') throw new Erro(405, 'Pedido inválido.');
    // quem está pedindo
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const ru = await fetch(URL_BASE + '/auth/v1/user', { headers: { apikey: SECRETA, Authorization: `Bearer ${token}` } });
    if (!ru.ok) throw new Erro(401, 'Sua sessão terminou. Entre novamente.');
    const eu = await ru.json();
    const [p] = await chamar(`/rest/v1/perfis?id=eq.${encodeURIComponent(eu.id)}&select=perfil,ativo,trocar`);
    if (!p || p.perfil !== 'admin' || !p.ativo || p.trocar) throw new Erro(403, 'Somente o administrador pode acessar esta área.');

    const b = await req.json().catch(() => ({}));
    if (b.acao === 'criar') {
      const nome = validaNome(b.nome), login = validaLogin(b.login), senha = validaSenha(b.senha);
      const perfil = b.perfil === 'admin' || b.perfil === 'geral' ? b.perfil : (() => { throw new Erro(400, 'Escolha o perfil do usuário.'); })();
      const existe = await chamar(`/rest/v1/perfis?login=eq.${encodeURIComponent(login)}&select=id`);
      if (existe.length) throw new Erro(409, 'Já existe uma pessoa com esse usuário.');
      const email = login.includes('@') ? login : `${login}@${validaDominio(b.dominio)}`;
      const novo = await chamar('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ email, password: senha, email_confirm: true, user_metadata: { nome } }) });
      try {
        await chamar('/rest/v1/perfis', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id: novo.id, nome, login, perfil, trocar: true }) });
      } catch (e) { await fetch(`${URL_BASE}/auth/v1/admin/users/${novo.id}`, { method: 'DELETE', headers: cab() }); throw e; }
      return resposta(200, { ok: 1 });
    }
    if (b.acao === 'senha') {
      const id = String(b.id ?? '');
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new Erro(404, 'Usuário não encontrado.');
      if (id === eu.id) throw new Erro(400, 'Você não pode alterar o próprio acesso. Peça a outro administrador.');
      const senha = validaSenha(b.senha);
      await chamar(`/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ password: senha }) });
      await chamar(`/rest/v1/perfis?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ trocar: true }) });
      return resposta(200, { ok: 1 });
    }
    throw new Erro(400, 'Pedido inválido.');
  } catch (e) {
    if (e instanceof Erro) return resposta(e.st, { erro: e.message });
    console.error(e);
    return resposta(500, { erro: `Ocorreu um erro inesperado. Tente novamente. (detalhe: ${String((e as Error)?.message || e).slice(0, 120)})` });
  }
});
