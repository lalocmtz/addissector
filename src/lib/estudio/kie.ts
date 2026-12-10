// =============================================================================
// Estudio de Anuncios IA — las herramientas que antes daba el "KIE CONECTOR"
// (MCP), ahora en el servidor de AdDissector. Los archivos van a Supabase:
// sin límite de 1 GB y sin pasar los videos por el navegador.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { getKieKey } from '@/lib/kie';
import { aJpeg, unirClips } from '@/lib/clonador/montaje';
import { BUCKET_CLON } from '@/lib/clonador/tipos';
import { aprenderRegla, cargarReglas, compilarPrompt, revisarImagen } from './cerebro';

const KIE = 'https://api.kie.ai/api/v1';

export class ErrorEstudio extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export const rutaAsset = (id: string) => `estudio/${id}`;
export const nuevoAssetId = () => crypto.randomUUID().replace(/-/g, '');

export function urlAsset(sb: SupabaseClient, id: string): string {
  return sb.storage.from(BUCKET_CLON).getPublicUrl(rutaAsset(id)).data.publicUrl;
}

/** Guarda bytes como asset del Estudio (id estable, servido en /_blob/<id>). */
export async function guardarAsset(sb: SupabaseClient, userId: string, bytes: Uint8Array, contentType: string, id = nuevoAssetId()): Promise<{ id: string; url: string; sizeBytes: number; contentType: string }> {
  const { error } = await sb.storage.from(BUCKET_CLON).upload(rutaAsset(id), bytes, { contentType, upsert: true });
  if (error) throw new ErrorEstudio('store_unavailable', `No se pudo guardar el archivo: ${error.message}`);
  await sb.from('estudio_assets').upsert({ id, user_id: userId, path: rutaAsset(id), content_type: contentType, size_bytes: bytes.byteLength });
  return { id, url: `/_blob/${id}`, sizeBytes: bytes.byteLength, contentType };
}

/** Descarga una URL (resultado de KIE) y la guarda; las imágenes pasan a JPEG. */
export async function guardarDesdeUrl(sb: SupabaseClient, userId: string, url: string, tipo?: string, id?: string) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new ErrorEstudio('upstream_error', `No se pudo bajar el archivo (${r.status}). Si tiene más de 14 días, KIE ya lo borró.`);
  let ct = (r.headers.get('content-type') || tipo || 'application/octet-stream').split(';')[0];
  if (/octet-stream/.test(ct) && tipo) ct = tipo;
  let bytes: Uint8Array = new Uint8Array(await r.arrayBuffer());
  if (/^image\/(png|webp)/.test(ct)) {
    try { bytes = await aJpeg(bytes); ct = 'image/jpeg'; } catch { /* se guarda el original */ }
  }
  return guardarAsset(sb, userId, bytes, ct, id);
}

async function kieKey(sb: SupabaseClient, userId: string, desdeCliente?: unknown): Promise<string> {
  const delCliente = typeof desdeCliente === 'string' && desdeCliente.trim().length > 20 ? desdeCliente.trim() : null;
  const guardada = await getKieKey(sb, userId);
  // La primera vez que pegas tu llave en el Estudio queda guardada en tu cuenta (también la usa el Clonador).
  if (delCliente && delCliente !== guardada) {
    await sb.from('app_settings').upsert({ user_id: userId, key: 'kie_api_key', value: delCliente, updated_at: new Date().toISOString() }, { onConflict: 'user_id,key' }).then(() => {}, () => {});
  }
  const k = delCliente ?? guardada;
  if (!k) throw new ErrorEstudio('sin_llave', 'Falta tu API key de KIE: pégala en Ajustes.');
  return k;
}

async function kieFetch<T>(key: string, ruta: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${KIE}${ruta}`, { ...init, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, cache: 'no-store' });
  const j = (await r.json().catch(() => ({ code: r.status, msg: `HTTP ${r.status}` }))) as { code?: number; msg?: string; data?: T };
  if (j.code === 401) throw new ErrorEstudio('needs_reauth', 'KIE rechazó la API key (401).');
  if (j.code === 402) throw new ErrorEstudio('sin_creditos', 'KIE: no tienes créditos suficientes (402).');
  if (j.code !== 200) throw new ErrorEstudio('upstream_error', `KIE: ${j.msg || 'error'} (${j.code})`);
  return j.data as T;
}

/** Ejecuta una herramienta del antiguo conector. Devuelve el "payload". */
export async function herramienta(sb: SupabaseClient, userId: string, tool: string, input: Record<string, unknown>): Promise<unknown> {
  switch (tool) {
    case 'creditos': {
      const key = await kieKey(sb, userId, input.kie_key);
      const d = await kieFetch<unknown>(key, '/chat/credit');
      return { creditos: typeof d === 'number' ? d : Number(d) };
    }
    case 'crear_tarea': {
      const key = await kieKey(sb, userId, input.kie_key);
      // Todo prompt pasa por el cerebro: quita lo que rompe la imagen y agrega reglas.
      const marca = typeof input._marca === 'string' ? input._marca : undefined;
      const modelo = String(input.model ?? '');
      const datos = { ...((input.input as Record<string, unknown>) ?? {}) };
      let promptFinal: string | null = null;
      if (typeof datos.prompt === 'string' && !/elevenlabs/i.test(modelo)) {
        promptFinal = compilarPrompt(datos.prompt, { modelo, marca, reglas: await cargarReglas(sb, userId, marca) });
        datos.prompt = promptFinal;
      }
      const d = await kieFetch<{ taskId: string }>(key, '/jobs/createTask', { method: 'POST', body: JSON.stringify({ model: modelo, input: datos }) });
      return { taskId: d.taskId, prompt: promptFinal };
    }
    case 'estado_tarea': {
      const key = await kieKey(sb, userId, input.kie_key);
      const d = await kieFetch<{ state?: string; resultJson?: string; failMsg?: string; progress?: number; creditsConsumed?: number; costTime?: number }>(key, `/jobs/recordInfo?taskId=${encodeURIComponent(String(input.taskId))}`);
      let res: { resultUrls?: string[]; lastFrameUrl?: string; lastFrame?: string } = {};
      try { res = JSON.parse(d.resultJson || '{}'); } catch { res = {}; }
      return { state: d.state, resultUrls: res.resultUrls ?? [], lastFrameUrl: res.lastFrameUrl ?? res.lastFrame ?? null, failMsg: d.failMsg ?? null, progress: d.progress ?? null, creditsConsumed: d.creditsConsumed ?? null };
    }
    case 'subir_imagen': {
      // KIE puede leer URLs públicas: la imagen va al bucket y se le pasa la URL.
      const b64 = String(input.base64 || '');
      if (!b64) throw new ErrorEstudio('invalid_request', 'Falta la imagen');
      const mime = String(input.mime || 'image/jpeg');
      const a = await guardarAsset(sb, userId, new Uint8Array(Buffer.from(b64, 'base64')), mime);
      return { url: urlAsset(sb, a.id) };
    }
    case 'revisar_imagen': {
      const r = await revisarImagen({
        imagenUrl: urlAsset(sb, String(input.assetId)),
        hojaUrl: input.hojaId ? urlAsset(sb, String(input.hojaId)) : null,
        productoUrl: input.productoId ? urlAsset(sb, String(input.productoId)) : null,
        descripcion: String(input.descripcion ?? ''), prompt: String(input.prompt ?? ''), marca: input.marca ? String(input.marca) : undefined,
      });
      return r;
    }
    case 'aprender_regla': {
      return aprenderRegla(sb, userId, { marca: input.marca ? String(input.marca) : undefined, mensaje: String(input.mensaje ?? ''), escena: input.escena ? String(input.escena) : undefined });
    }
    case 'url_publica': {
      return { url: urlAsset(sb, String(input.id)) };
    }
    case 'guardar_url': {
      const a = await guardarDesdeUrl(sb, userId, String(input.url), input.tipo ? String(input.tipo) : undefined);
      return { id: a.id, contentType: a.contentType, sizeBytes: a.sizeBytes };
    }
    case 'unir_clips': {
      const urls = Array.isArray(input.urls) ? (input.urls as string[]) : [];
      if (!urls.length) throw new ErrorEstudio('invalid_request', 'No hay tomas para unir');
      const r = await unirClips({
        urls, cortes: Array.isArray(input.cortes) ? (input.cortes as Array<{ desde?: number; hasta?: number }>) : [],
        ancho: Number(input.ancho) || 720, alto: Number(input.alto) || 1280, fps: Number(input.fps) || 30, audio: String(input.audio || 'mantener'),
      });
      const a = await guardarAsset(sb, userId, r.bytes, 'video/mp4');
      return { id: a.id, url: urlAsset(sb, a.id), duracion: r.duracion };
    }
    default:
      throw new ErrorEstudio('invalid_request', `Herramienta desconocida: ${tool}`);
  }
}
