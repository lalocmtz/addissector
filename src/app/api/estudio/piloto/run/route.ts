// =============================================================================
// Trabajador del piloto automático del Estudio. Corre 100% en el servidor:
// da vueltas (pasoPiloto) unos 4 minutos y, si queda trabajo, se vuelve a
// llamar a sí mismo. No necesita el Estudio abierto.
//   POST ?u=<userId>&t=<token del piloto>[&c=1 si viene de la cadena]
//   GET  con Authorization: Bearer <CRON_SECRET> → todos los pilotos encendidos (respaldo diario)
// =============================================================================
import { NextRequest, NextResponse, after } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { dispararPiloto, hayTrabajo, leerConfig, pasoPiloto } from '@/lib/estudio/piloto';
import type { SupabaseClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const maxDuration = 300;

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function correr(sb: SupabaseClient, userId: string) {
  const fin = Date.now() + 240_000;
  // Marca la cadena como viva para que no se lancen dos a la vez.
  const marcar = async (hasta: number) => {
    const c = await leerConfig(sb, userId);
    await sb.from('estudio_docs').upsert({ user_id: userId, col: 'piloto', id: 'config', data: { ...c, cadenaHasta: hasta }, deleted: false, updated_at: new Date().toISOString() });
  };
  await marcar(fin + 60_000);
  let seguir = true;
  while (Date.now() < fin) {
    await pasoPiloto(sb, userId, { maxMs: Math.min(60_000, fin - Date.now()) }).catch(() => null);
    seguir = await hayTrabajo(sb, userId).catch(() => false);
    if (!seguir) break;
    await espera(20_000);
  }
  if (seguir) { const ok = await dispararPiloto(sb, userId, true); if (!ok) await marcar(0); }
  else await marcar(0);
}

export async function POST(req: NextRequest) {
  const u = req.nextUrl.searchParams.get('u') ?? '';
  const t = req.nextUrl.searchParams.get('t') ?? '';
  const cadena = req.nextUrl.searchParams.get('c') === '1';
  const sb = getSupabase();
  const c = await leerConfig(sb, u);
  if (!u || !t || !c.token || t !== c.token) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!c.activo) return NextResponse.json({ ok: true, apagado: true });
  if (!cadena && c.cadenaHasta && c.cadenaHasta > Date.now()) return NextResponse.json({ ok: true, yaCorre: true });
  after(() => correr(sb, u));
  return NextResponse.json({ ok: true, arrancado: true }, { status: 202 });
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const sb = getSupabase();
  const { data } = await sb.from('estudio_docs').select('user_id,data').eq('col', 'piloto').eq('id', 'config');
  const usuarios = (data ?? []).filter((r) => (r.data as { activo?: boolean })?.activo).map((r) => r.user_id as string);
  for (const u of usuarios) await dispararPiloto(sb, u);
  return NextResponse.json({ ok: true, usuarios: usuarios.length });
}
