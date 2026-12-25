import { getStore } from '@netlify/blobs';
import { createHash } from 'node:crypto';

const VAGAS = 224;            // mesmo número de vagas da árvore
const MAX = 60_000;           // tamanho máximo do texto da foto (~45 KB)
// o ID nunca é guardado nem devolvido em texto aberto
const resumo = (id) => createHash('sha256').update(id).digest('hex');
const ID = /^[A-HJ-NP-Z2-9]{6}$/;
const json = (dados, status = 200) =>
  Response.json(dados, { status, headers: { 'cache-control': 'no-store' } });

export default async (req) => {
  const time = process.env.CODIGO_TIME?.trim(), admin = process.env.CODIGO_ADMIN?.trim();
  if (!time || !admin) return json({ erro: 'Defina CODIGO_TIME e CODIGO_ADMIN no Netlify.' }, 500);
  const codigo = decodeURIComponent(req.headers.get('x-codigo') || '').trim();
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
    const { v, src, id } = await req.json().catch(() => ({}));
    if (!valida(v) || !ID.test(id) || typeof src !== 'string' || src.length > MAX ||
        !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(src))
      return json({ erro: 'Foto inválida.' }, 400);
    // só grava se a vaga ainda estiver livre
    const { modified } = await fotos.set(String(v), src, { onlyIfNew: true, metadata: { dono: resumo(id) } });
    return modified ? json({ ok: true }, 201) : json({ erro: 'Vaga ocupada.' }, 409);
  }
  if (req.method === 'DELETE') {
    // a própria pessoa exclui pelo ID da foto
    const id = (new URL(req.url).searchParams.get('id') || '').toUpperCase();
    if (id) {
      if (!ID.test(id)) return json({ erro: 'ID inválido.' }, 400);
      const dono = resumo(id), { blobs } = await fotos.list();
      for (const b of blobs) {
        const info = await fotos.getMetadata(b.key);
        if (info?.metadata?.dono === dono) {
          await fotos.delete(b.key);
          return json({ ok: true, v: Number(b.key) });
        }
      }
      return json({ erro: 'Nenhuma foto com esse ID.' }, 404);
    }
    if (codigo !== admin) return json({ erro: 'Só quem tem o código de administrador pode tirar fotos.' }, 403);
    if (q === null || !valida(Number(q))) return json({ erro: 'Vaga inválida.' }, 400);
    await fotos.delete(String(Number(q)));
    return json({ ok: true });
  }
  return json({ erro: 'Método não permitido.' }, 405);
};

export const config = { path: '/api/fotos' };
