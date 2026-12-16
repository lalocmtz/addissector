// /api/t/<token> — la tarea para el editor, sin cuenta. El link es la llave:
// solo abre ESTA tarea, se puede apagar, y no deja ver nada más de la plataforma.
import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { ejecutar, leerPorToken, type Pedido } from '@/lib/tareas/servidor';
import { publica } from '@/lib/tareas/tipos';

export const runtime = 'nodejs';
export const maxDuration = 120;
type Ctx = { params: Promise<{ token: string }> };
const nada = () => NextResponse.json({ error: 'Este link ya no está activo. Pide uno nuevo.' }, { status: 404 });
const PERMITIDOS = ['toma', 'agregar', 'quitar', 'mover', 'estado', 'comentar', 'audio', 'subida', 'entregar'];

export async function GET(_: NextRequest, { params }: Ctx) {
  const f = await leerPorToken(getSupabase(), (await params).token);
  return f ? NextResponse.json({ tarea: publica(f.tarea) }) : nada();
}
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const sb = getSupabase();
  const f = await leerPorToken(sb, (await params).token);
  if (!f) return nada();
  const { pedido } = (await req.json().catch(() => ({}))) as { pedido?: Pedido };
  if (!pedido || !PERMITIDOS.includes(pedido.op)) return NextResponse.json({ error: 'Eso no se puede hacer desde este link.' }, { status: 403 });
  try { const r = await ejecutar(sb, f.userId, f.tarea.id, pedido, 'editor'); return NextResponse.json({ tarea: publica(r.tarea), subida: r.subida }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo guardar' }, { status: 400 }); }
}
