// /api/cerebro/guion — el guion completo de un anuncio, archivado junto a su análisis.
//   GET ?brand=&creative= · DELETE ?brand=&creative=&id=
//   POST { brandId, creativeId, modo, personaId?, conciencia?, nota? }
import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { escribirGuion, guionesDe, type OrigenGuion } from '@/lib/cerebro/guion';
import { MODOS, type Guion, type Modo } from '@/lib/cerebro/guion-tipos';

export const runtime = 'nodejs';
export const maxDuration = 300;
const TOPE = 15;

const leer = async (sb: SupabaseClient, userId: string, brandId: string, id: string) =>
  (await sb.from('creatives').select('id,name,ad_name,type,source,transcript,duration,analysis,veredicto_datos').eq('id', id).eq('brand_id', brandId).eq('user_id', userId).maybeSingle()).data;
/** Se relee antes de guardar: otro guion pudo terminar mientras este se escribía. */
async function guardar(sb: SupabaseClient, userId: string, brandId: string, id: string, f: (g: Guion[]) => Guion[]) {
  const c = await leer(sb, userId, brandId, id);
  if (!c) throw new Error('Ese anuncio ya no existe.');
  const guiones = f(guionesDe(c.analysis)).slice(0, TOPE);
  const { error } = await sb.from('creatives').update({ analysis: { ...(c.analysis as object), guiones } }).eq('id', id).eq('brand_id', brandId).eq('user_id', userId);
  if (error) throw new Error(error.message);
  return guiones;
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const c = await leer(m.sb, m.userId, m.brandId, q.get('creative') ?? '');
  return c ? NextResponse.json({ guiones: guionesDe(c.analysis) }) : NextResponse.json({ error: 'No encontré ese anuncio' }, { status: 404 });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; creativeId?: string; modo?: string; personaId?: string; conciencia?: string; nota?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  if (!b.modo || !(b.modo in MODOS)) return NextResponse.json({ error: 'Elige qué hacer con el anuncio' }, { status: 400 });
  if (b.modo === 'avatar' && !b.personaId) return NextResponse.json({ error: 'Elige a qué avatar le va a hablar' }, { status: 400 });
  if (b.modo === 'conciencia' && !b.conciencia) return NextResponse.json({ error: 'Elige la etapa de conciencia' }, { status: 400 });
  const c = await leer(m.sb, m.userId, m.brandId, b.creativeId ?? '');
  if (!c?.analysis) return NextResponse.json({ error: 'Ese anuncio todavía no está analizado' }, { status: 404 });
  try {
    const g = await escribirGuion(m.sb, m.userId, m.brandId, { ...c, name: c.ad_name || c.name } as unknown as OrigenGuion, { modo: b.modo as Modo, personaId: b.personaId || null, conciencia: b.conciencia || null, nota: b.nota?.trim().slice(0, 600) || null });
    return NextResponse.json({ guion: g, guiones: await guardar(m.sb, m.userId, m.brandId, c.id, (gs) => [g, ...gs]) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No pude escribir el guion' }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  try { return NextResponse.json({ guiones: await guardar(m.sb, m.userId, m.brandId, q.get('creative') ?? '', (g) => g.filter((x) => x.id !== q.get('id'))) }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'falló' }, { status: 500 }); }
}
