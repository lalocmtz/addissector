// /api/skills/previa — la vista previa de una skill antes de generar.
//   GET ?brand=&skill= → { previa (la última), tanda (la siguiente) }
//   POST { brandId, skillId, pedido } → { previa }
// Se guarda en estudio_docs (col 'previas'), una por marca y skill.
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { escribirPrevia, siguienteTanda } from '@/lib/previa/servidor';
import { faltantes, limpiarPedido, type Previa } from '@/lib/previa/tipos';
import { CATALOGO } from '@/lib/skills/catalogo';

export const runtime = 'nodejs';
export const maxDuration = 300;
const COL = 'previas';

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams, m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const [{ data, error }, tanda] = await Promise.all([
    m.sb.from('estudio_docs').select('data').eq('user_id', m.userId).eq('col', COL).eq('id', `${m.brandId}:${q.get('skill') ?? ''}`).eq('deleted', false).maybeSingle(), siguienteTanda(m.sb, m.userId, m.brandId),
  ]);
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ previa: (data?.data as { previa?: Previa } | undefined)?.previa ?? null, tanda });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; skillId?: string; pedido?: unknown };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const id = String(b.skillId ?? '').slice(0, 80);
  const propia = CATALOGO.find((s) => s.id === id);
  const { data: mia } = propia ? { data: null } : await m.sb.from('estudio_docs').select('data').eq('user_id', m.userId).eq('col', 'skills').eq('id', id).eq('deleted', false).maybeSingle();
  const skill = propia ?? (mia?.data as { nombre: string; texto: string } | undefined);
  if (!skill) return NextResponse.json({ error: 'Esa skill ya no existe.' }, { status: 404 });
  const pedido = limpiarPedido(b.pedido), piel = Boolean(propia?.piel), falta = faltantes(pedido, piel);
  if (falta.length) return NextResponse.json({ error: `Falta ${falta.join(', ')}.` }, { status: 400 });
  try {
    const previa = await escribirPrevia(m.sb, m.userId, m.brandId, { pedido, skill, piel });
    const { error } = await m.sb.from('estudio_docs').upsert({ user_id: m.userId, col: COL, id: `${m.brandId}:${id}`, data: { previa }, deleted: false, updated_at: new Date().toISOString() });
    return NextResponse.json({ previa, aviso: error ? `No se guardó: ${error.message}` : null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo escribir la vista previa.' }, { status: 502 });
  }
}
