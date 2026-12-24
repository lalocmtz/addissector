// Guarda las tareas en estudio_docs (col 'tareas') y da los permisos para subir
// la entrega. La voz no pasa por aquí: el editor la hace en su ElevenLabs.
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { urlPublica } from '@/lib/clonador/servidor';
import { aplicar, conEntrega, normalizar, type Op, type Quien, type Tarea } from './tipos';

const COL = 'tareas';
const MAX_ENTREGAS = 60;
/** Al copiar un link desde un chat se le pegan asteriscos, puntos o espacios: se toma solo la llave. */
export const limpiarToken = (x: string) => /^\W*([0-9a-f]{48})(?![0-9a-z])/i.exec((() => { try { return decodeURIComponent(x); } catch { return x; } })())?.[1].toLowerCase() ?? null;
export const nuevoToken = () => randomBytes(24).toString('hex');

export interface Fila { userId: string; tarea: Tarea; updated_at: string }

export async function leerTarea(sb: SupabaseClient, userId: string, id: string): Promise<Fila | null> {
  const { data } = await sb.from('estudio_docs').select('data,updated_at').eq('user_id', userId).eq('col', COL).eq('id', id).eq('deleted', false).maybeSingle();
  return data ? { userId, tarea: normalizar(data.data), updated_at: data.updated_at as string } : null;
}
export async function leerPorToken(sb: SupabaseClient, crudo: string): Promise<Fila | null> {
  const token = limpiarToken(crudo);
  if (!token) return null;
  const { data } = await sb.from('estudio_docs').select('user_id,data,updated_at').eq('col', COL).eq('deleted', false).eq('data->>token', token).limit(1).maybeSingle();
  const t = data ? normalizar(data.data) : null;
  return data && t?.link_activo ? { userId: data.user_id as string, tarea: t, updated_at: data.updated_at as string } : null;
}
/** Un solo link por editor y marca: abre la lista de sus tareas que tienen el link activo. */
interface Lista { token: string; brand_id: string; editor: string; activo: boolean }
const LISTAS = 'tareas_listas';
const mismo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export async function leerLista(sb: SupabaseClient, crudo: string): Promise<{ editor: string; tareas: Tarea[] } | null> {
  const token = limpiarToken(crudo);
  if (!token) return null;
  const { data } = await sb.from('estudio_docs').select('user_id,data').eq('col', LISTAS).eq('deleted', false).eq('data->>token', token).limit(1).maybeSingle();
  const l = data?.data as Lista | undefined;
  if (!data || !l?.activo || !l.editor?.trim()) return null;
  const { data: filas, error } = await sb.from('estudio_docs').select('data').eq('user_id', data.user_id).eq('col', COL).eq('deleted', false).eq('data->>brand_id', l.brand_id).limit(200);
  if (error) throw new Error(error.message);
  return { editor: l.editor, tareas: (filas ?? []).map((x) => normalizar(x.data)).filter((t) => t.link_activo && mismo(t.editor, l.editor)) };
}
export async function listasDe(sb: SupabaseClient, userId: string, brandId: string): Promise<{ editor: string; token: string }[]> {
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', LISTAS).eq('deleted', false).eq('data->>brand_id', brandId);
  return (data ?? []).map((x) => x.data as Lista).filter((l) => l.activo).map((l) => ({ editor: l.editor, token: l.token }));
}
export async function crearTarea(sb: SupabaseClient, userId: string, t: Tarea) {
  const { error } = await sb.from('estudio_docs').insert({ user_id: userId, col: COL, id: t.id, data: t, deleted: false, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
/** Tú y el editor pueden escribir a la vez: si alguien guardó en medio, se relee y se aplica de nuevo. */
export async function cambiar(sb: SupabaseClient, userId: string, id: string, f: (t: Tarea) => Tarea): Promise<Tarea> {
  for (let i = 0; i < 6; i++) {
    const fila = await leerTarea(sb, userId, id);
    if (!fila) throw new Error('Esa tarea ya no existe.');
    const nueva = f(fila.tarea);
    const { data, error } = await sb.from('estudio_docs').update({ data: nueva, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('col', COL).eq('id', id).eq('updated_at', fila.updated_at).select('id');
    if (error) throw new Error(error.message);
    if (data?.length) return nueva;
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
  }
  throw new Error('Alguien más está guardando al mismo tiempo. Intenta otra vez.');
}

export type Pedido = Op | { op: 'subida'; nombre?: string } | { op: 'entregar'; path: string; variante: string; nota?: string };

export async function ejecutar(sb: SupabaseClient, userId: string, id: string, p: Pedido, quien: Quien): Promise<{ tarea: Tarea; subida?: { path: string; token: string } }> {
  if (p.op === 'subida') {
    const fila = await leerTarea(sb, userId, id);
    if (!fila) throw new Error('Esa tarea ya no existe.');
    if (fila.tarea.entregas.length >= MAX_ENTREGAS) throw new Error(`Ya hay ${MAX_ENTREGAS} entregas en esta tarea.`);
    const ext = String(p.nombre ?? '').split('.').pop()?.toLowerCase() ?? '';
    if (!['mp4', 'mov', 'webm'].includes(ext)) throw new Error('Sube el video en MP4, MOV o WEBM.');
    const path = `tareas/${id}/entrega-${crypto.randomUUID()}.${ext}`;
    const { data, error } = await sb.storage.from('creative-videos').createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { tarea: fila.tarea, subida: { path, token: data.token } };
  }
  if (p.op === 'entregar') {
    const path = String(p.path ?? '');
    if (!new RegExp(`^tareas/${id}/entrega-[0-9a-f-]{36}\\.(mp4|mov|webm)$`).test(path)) throw new Error('Ese archivo no es de esta tarea.');
    const { data } = await sb.storage.from('creative-videos').list(`tareas/${id}`, { search: path.split('/').pop(), limit: 1 });
    if (!data?.length) throw new Error('El video no terminó de subir. Inténtalo otra vez.');
    const e = { id: crypto.randomUUID(), url: urlPublica(sb, path), nota: String(p.nota ?? '').slice(0, 1000), fecha: new Date().toISOString() };
    return { tarea: await cambiar(sb, userId, id, (t) => { if (!t.variantes.some((v) => v.id === p.variante)) throw new Error('Esa variante ya no existe. Recarga la página.'); return conEntrega(t, { ...e, variante: p.variante }); }) };
  }
  const ctx = { id: crypto.randomUUID(), ahora: new Date().toISOString() };
  return { tarea: await cambiar(sb, userId, id, (t) => aplicar(t, p, quien, ctx)) };
}
