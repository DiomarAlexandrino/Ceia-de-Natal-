import { getStore } from '@netlify/blobs';

const VAGAS = 224;            // mesmo número de vagas da árvore
const MAX = 60_000;           // tamanho máximo do texto da foto (~45 KB)
const json = (dados, status = 200) =>
  Response.json(dados, { status, headers: { 'cache-control': 'no-store' } });

export default async (req) => {
  const time = process.env.CODIGO_TIME, admin = process.env.CODIGO_ADMIN;
  if (!time || !admin) return json({ erro: 'Defina CODIGO_TIME e CODIGO_ADMIN no Netlify.' }, 500);
  const codigo = decodeURIComponent(req.headers.get('x-codigo') || '');
  if (codigo !== time && codigo !== admin) return json({ erro: 'Código incorreto.' }, 401);

  const fotos = getStore({ name: 'arvore', consistency: 'strong' });
  const q = new URL(req.url).searchParams.get('v');
  const valida = (v) => Number.isInteger(v) && v >= 0 && v < VAGAS;

  if (req.method === 'GET' && q === null) {
    const { blobs } = await fotos.list();
    return json(blobs.map((b) => ({ v: Number(b.key), etag: b.etag })));
  }
  if (req.method === 'GET') {
    const src = valida(Number(q)) ? await fotos.get(String(Number(q))) : null;
    return src ? json({ src }) : json({ erro: 'Não encontrada.' }, 404);
  }
  if (req.method === 'POST') {
    const { v, src } = await req.json().catch(() => ({}));
    if (!valida(v) || typeof src !== 'string' || src.length > MAX ||
        !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(src))
      return json({ erro: 'Foto inválida.' }, 400);
    // só grava se a vaga ainda estiver livre
    const { modified } = await fotos.set(String(v), src, { onlyIfNew: true });
    return modified ? json({ ok: true }, 201) : json({ erro: 'Vaga ocupada.' }, 409);
  }
  if (req.method === 'DELETE') {
    if (codigo !== admin) return json({ erro: 'Só quem tem o código de administrador pode tirar fotos.' }, 403);
    if (q === null || !valida(Number(q))) return json({ erro: 'Vaga inválida.' }, 400);
    await fotos.delete(String(Number(q)));
    return json({ ok: true });
  }
  return json({ erro: 'Método não permitido.' }, 405);
};

export const config = { path: '/api/fotos' };
