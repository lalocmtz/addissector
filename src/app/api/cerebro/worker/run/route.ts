// =============================================================================
// /api/cerebro/worker/run — el cerebro trabaja solo.
//   GET  (cron diario, Bearer CRON_SECRET)        → todas las marcas con cuenta activa
//   GET  ?brand=<id>&v=<vuelta> (misma clave)     → una marca; se vuelve a llamar si falta
//   POST { brandId } (sesión, botón "Poner al día") → una marca, responde con el resumen
// Cada marca corre en su propia llamada, para que una no le quite tiempo a otra.
// =============================================================================

import { NextRequest, NextResponse, after } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { getSessionUser } from '@/lib/supabase-server';
import { trabajarMarca } from '@/lib/cerebro/trabajador';

export const runtime = 'nodejs';
export const maxDuration = 300;

const PRESUPUESTO = 255_000;
/** Tope de vueltas encadenadas por día y marca: pase lo que pase, se detiene. */
const MAX_VUELTAS = 5;

function llamar(origen: string, brandId: string, v: number, secret: string) {
  return fetch(`${origen}/api/cerebro/worker/run?brand=${brandId}&v=${v}`, { headers: { Authorization: `Bearer ${secret}` }, cache: 'no-store' })
    .then((x) => x.status).catch(() => 0);
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const sb = getSupabase();
  const marca = req.nextUrl.searchParams.get('brand');
  if (!marca) {
    const { data } = await sb.from('ad_account').select('brand_id').eq('active', true);
    const marcas = [...new Set((data ?? []).map((c) => c.brand_id as string))];
    const estados = await Promise.all(marcas.map((b) => llamar(req.nextUrl.origin, b, 1, secret)));
    return NextResponse.json({ ok: true, marcas: marcas.length, estados });
  }
  const v = Math.max(1, Number(req.nextUrl.searchParams.get('v')) || 1);
  const { data: b } = await sb.from('brands').select('id,user_id,name').eq('id', marca).maybeSingle();
  if (!b) return NextResponse.json({ error: 'Marca no encontrada' }, { status: 404 });
  const origen = req.nextUrl.origin;
  after(async () => {
    const r = await trabajarMarca(sb, b.user_id as string, b.id as string, Date.now() + PRESUPUESTO);
    console.log('[cerebro]', b.name, `vuelta ${v}`, JSON.stringify(r));
    if (r.faltan > 0 && v < MAX_VUELTAS) await llamar(origen, b.id as string, v + 1, secret);
  });
  return NextResponse.json({ ok: true, marca: b.name, vuelta: v }, { status: 202 });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  const { brandId } = (await req.json().catch(() => ({}))) as { brandId?: string };
  const sb = getSupabase();
  const { data: b } = await sb.from('brands').select('id').eq('id', brandId ?? '').eq('user_id', user.id).maybeSingle();
  if (!b) return NextResponse.json({ error: 'Marca no encontrada' }, { status: 404 });
  return NextResponse.json(await trabajarMarca(sb, user.id, b.id as string, Date.now() + PRESUPUESTO));
}
