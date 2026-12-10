// Estudio — documentos (proyectos, marcas, marcas_docs). Reemplaza la base del artifact.
//   GET  ?col=proyectos&since=ISO  → cambios desde esa fecha (incluye borrados)
//   POST { op: 'set' | 'delete', path: 'col/id', data? }
import { NextRequest, NextResponse } from 'next/server';
import { err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
const COLS = new Set(['proyectos', 'marcas', 'marcas_docs', 'reglas']);

export async function GET(req: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const col = req.nextUrl.searchParams.get('col') ?? '';
  if (!COLS.has(col)) return err('Colección inválida');
  const since = req.nextUrl.searchParams.get('since');
  let q = s.sb.from('estudio_docs').select('id,data,deleted,updated_at').eq('user_id', s.userId).eq('col', col).order('updated_at', { ascending: true });
  if (since) q = q.gt('updated_at', since); else q = q.eq('deleted', false);
  const { data, error } = await q;
  if (error) return err(error.message, 500);
  return NextResponse.json({ items: data ?? [], ahora: new Date().toISOString() });
}

export async function POST(req: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const b = (await req.json().catch(() => ({}))) as { op?: string; path?: string; data?: unknown };
  const [col, id] = String(b.path ?? '').split('/');
  if (!COLS.has(col) || !id) return err('Ruta inválida');
  const fila = { user_id: s.userId, col, id, updated_at: new Date().toISOString() };
  const { error } = b.op === 'delete'
    ? await s.sb.from('estudio_docs').upsert({ ...fila, deleted: true, data: {} })
    : await s.sb.from('estudio_docs').upsert({ ...fila, deleted: false, data: b.data ?? {} });
  if (error) return err(error.message, 500);
  return NextResponse.json({ ok: true });
}
