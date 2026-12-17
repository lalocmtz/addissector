// /api/skills — la biblioteca de skills propias y los anuncios que se les pueden dar.
//   GET ?brand= → { mias, fuentes, sinNumeros, personas }
//   POST { brandId, id?, nombre, cuando, texto } · DELETE ?brand=&id=
// Se guardan en estudio_docs (col 'skills'): son del usuario, sirven para todas sus marcas.
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { soloPortada } from '@/lib/multiplicar/servidor';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const m = await marcaDeSesion(req.nextUrl.searchParams.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const cols = 'id,name,ad_name,type,source,duration,video_url,preview_url,veredicto,veredicto_datos,created_at,resumen:analysis->>summary';
  const base = () => m.sb.from('creatives').select(cols).eq('brand_id', m.brandId).eq('user_id', m.userId).not('analysis', 'is', null).order('created_at', { ascending: false }).limit(300);
  const [mias, ganadores, refs, sueltos, personas] = await Promise.all([
    m.sb.from('estudio_docs').select('id,data,updated_at').eq('user_id', m.userId).eq('col', 'skills').eq('deleted', false).order('updated_at', { ascending: false }),
    base().in('veredicto', ['ganador', 'medio']), base().eq('source', 'referencia'),
    // Videos propios ya analizados que aún no tienen resultados: sirven para sacar ángulos, no cuentan como ganadores.
    base().eq('type', 'video').is('veredicto', null).neq('source', 'referencia'),
    m.sb.from('personas').select('id,name').eq('brand_id', m.brandId).eq('user_id', m.userId).eq('review_status', 'accepted').order('created_at'),
  ]);
  const e = mias.error ?? ganadores.error ?? refs.error ?? sueltos.error;
  if (e) return NextResponse.json({ error: e.message }, { status: 500 });
  type F = { id: string; video_url: string | null; preview_url: string | null; name: string; ad_name: string | null; type: string; duration: number | null; resumen: string | null; veredicto: string | null; veredicto_datos: { gasto?: number; roas?: number | null } | null };
  const f = (c: F, tipo: 'nuestro' | 'referencia') => ({ id: c.id, nombre: c.ad_name || c.name, formato: c.type === 'image' ? 'imagen' : 'video', tipo, veredicto: c.veredicto, gasto: c.veredicto_datos?.gasto ?? null, roas: c.veredicto_datos?.roas ?? null, duracion: c.duration, video: c.video_url, imagen: c.preview_url, parcial: soloPortada(c.resumen) });
  return NextResponse.json({
    mias: (mias.data ?? []).map((s) => ({ id: s.id, ...(s.data as object) })),
    fuentes: [...((ganadores.data ?? []) as unknown as F[]).map((c) => f(c, 'nuestro')).sort((a, b) => Number(b.veredicto === 'ganador') - Number(a.veredicto === 'ganador') || (b.gasto ?? 0) - (a.gasto ?? 0)), ...((refs.data ?? []) as unknown as F[]).map((c) => f(c, 'referencia'))],
    sinNumeros: ((sueltos.data ?? []) as unknown as F[]).map((c) => f(c, 'nuestro')),
    personas: personas.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, string>;
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const nombre = (b.nombre ?? '').trim().slice(0, 120), texto = (b.texto ?? '').trim().slice(0, 60_000);
  if (!nombre || !texto) return NextResponse.json({ error: 'Ponle nombre y pega el texto de la skill.' }, { status: 400 });
  const id = /^[0-9a-f-]{36}$/i.test(b.id ?? '') ? b.id : crypto.randomUUID();
  const { error } = await m.sb.from('estudio_docs').upsert({ user_id: m.userId, col: 'skills', id, data: { nombre, cuando: (b.cuando ?? '').trim().slice(0, 300), texto }, deleted: false, updated_at: new Date().toISOString() });
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true, id });
}

export async function DELETE(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const { error } = await m.sb.from('estudio_docs').update({ deleted: true, updated_at: new Date().toISOString() }).eq('user_id', m.userId).eq('col', 'skills').eq('id', q.get('id') ?? '');
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
}
