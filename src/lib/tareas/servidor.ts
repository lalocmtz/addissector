// Guarda las tareas en estudio_docs (col 'tareas') y hace lo que necesita claves:
// el audio de ElevenLabs y los permisos para subir la entrega.
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { generarVoz, getElevenKey } from '@/lib/clonador/voz';
import { subirBytes, urlPublica } from '@/lib/clonador/servidor';
import { aplicar, vozCompleta, type Audio, type Op, type Quien, type Tarea } from './tipos';

const COL = 'tareas';
const MODELO = 'eleven_multilingual_v2';
/** El link del editor gasta créditos de la cuenta: tiene tope por tarea. */
export const AUDIOS_EDITOR = 15;
const MAX_TEXTO = 5000;
export const nuevoToken = () => randomBytes(24).toString('hex');

export interface Fila { userId: string; tarea: Tarea; updated_at: string }

export async function leerTarea(sb: SupabaseClient, userId: string, id: string): Promise<Fila | null> {
  const { data } = await sb.from('estudio_docs').select('data,updated_at').eq('user_id', userId).eq('col', COL).eq('id', id).eq('deleted', false).maybeSingle();
  return data ? { userId, tarea: data.data as Tarea, updated_at: data.updated_at as string } : null;
}
export async function leerPorToken(sb: SupabaseClient, token: string): Promise<Fila | null> {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const { data } = await sb.from('estudio_docs').select('user_id,data,updated_at').eq('col', COL).eq('deleted', false).eq('data->>token', token).limit(1).maybeSingle();
  const t = data?.data as Tarea | undefined;
  return data && t?.link_activo ? { userId: data.user_id as string, tarea: t, updated_at: data.updated_at as string } : null;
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

export type Pedido = Op | { op: 'audio'; tomaId?: string } | { op: 'subida'; nombre?: string } | { op: 'entregar'; path: string; nota?: string };

export async function ejecutar(sb: SupabaseClient, userId: string, id: string, p: Pedido, quien: Quien): Promise<{ tarea: Tarea; subida?: { path: string; token: string } }> {
  if (p.op === 'audio') {
    const fila = await leerTarea(sb, userId, id);
    if (!fila) throw new Error('Esa tarea ya no existe.');
    const t = fila.tarea;
    if (!t.voz.id) throw new Error(quien === 'dueno' ? 'Elige primero la voz.' : 'Todavía no hay una voz elegida para esta tarea.');
    const texto = (p.tomaId ? t.tomas.find((x) => x.id === p.tomaId)?.se_dice ?? '' : vozCompleta(t)).trim();
    if (!texto) throw new Error('No hay voz escrita.');
    if (/\[CONFIRMAR/i.test(texto)) throw new Error('El guion todavía tiene datos por confirmar. Corrígelos antes de generar el audio.');
    if (texto.length > MAX_TEXTO) throw new Error(`El texto pasa de ${MAX_TEXTO} caracteres.`);
    const clave = await getElevenKey(sb, userId);
    if (!clave) throw new Error('Falta la clave de ElevenLabs. Se guarda en Clonador → Claves.');
    // Se aparta el lugar ANTES de gastar: dos clics a la vez no se brincan el tope.
    if (quien === 'editor') await cambiar(sb, userId, id, (x) => { if ((x.audios_editor ?? 0) >= AUDIOS_EDITOR) throw new Error(`Ya se generaron ${AUDIOS_EDITOR} audios en esta tarea. Pide que generen el siguiente.`); return { ...x, audios_editor: (x.audios_editor ?? 0) + 1 }; });
    const v = await generarVoz(clave, { texto, voiceId: t.voz.id, modelo: MODELO, velocidad: t.voz.velocidad || 1 });
    const url = await subirBytes(sb, `tareas/${id}/${crypto.randomUUID()}.mp3`, v.audio, 'audio/mpeg');
    const audio: Audio = { url, duracion: v.duracion, texto, voz: t.voz.nombre, fecha: new Date().toISOString() };
    return { tarea: await cambiar(sb, userId, id, (x) => (p.tomaId ? { ...x, tomas: x.tomas.map((y) => (y.id === p.tomaId ? { ...y, audio } : y)) } : { ...x, audio })) };
  }
  if (p.op === 'subida') {
    const fila = await leerTarea(sb, userId, id);
    if (!fila) throw new Error('Esa tarea ya no existe.');
    if (fila.tarea.entregas.length >= 30) throw new Error('Ya hay 30 entregas en esta tarea.');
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
    return { tarea: await cambiar(sb, userId, id, (x) => ({ ...x, entregas: [e, ...x.entregas], estado: 'revision' })) };
  }
  const ctx = { id: crypto.randomUUID(), ahora: new Date().toISOString() };
  return { tarea: await cambiar(sb, userId, id, (t) => aplicar(t, p, quien, ctx)) };
}
