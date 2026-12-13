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
import { configurarPiloto, dispararPiloto, estadoPiloto, pasoPiloto, reescribirPrompt } from './piloto';
import { actualizarPatrones, aprenderDeRevisor, consolidar, desarmarGanador, leerLibro, leerSueltas, metricas, registrarEvento, restaurarLibro, type Ganador } from './aprendizaje';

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
        if (/seedream/i.test(modelo)) promptFinal = promptFinal.slice(0, 3000); // Seedream acepta hasta 3000 caracteres
        datos.prompt = promptFinal;
      }
      const d = await kieFetch<{ taskId: string }>(key, '/jobs/createTask', { method: 'POST', body: JSON.stringify({ model: modelo, input: datos }) });
      // Bitácora: cada imagen que se manda a generar (origen: nueva, revisor o corrección).
      if (input._proyecto) await registrarEvento(sb, userId, { marca, proyecto: String(input._proyecto), escena: input._escena ? String(input._escena) : null, tipo: 'generada', origen: String(input._origen || 'nueva'), detalle: modelo, usd: Number(input._usd) || null });
      return { taskId: d.taskId, prompt: promptFinal };
    }
    case 'estado_tarea': {
      const key = await kieKey(sb, userId, input.kie_key);
      const d = await kieFetch<{ state?: string; resultJson?: string; failMsg?: string; progress?: number; creditsConsumed?: number; costTime?: number }>(key, `/jobs/recordInfo?taskId=${encodeURIComponent(String(input.taskId))}`);
      let res: { resultUrls?: string[]; result_urls?: string[]; lastFrameUrl?: string; lastFrame?: string; data?: { result_urls?: string[]; origin_urls?: string[]; resultUrls?: string[] } } = {};
      try { res = JSON.parse(d.resultJson || '{}'); } catch { res = {}; }
      // Veo 3.1 en 1080p/4k deja la URL en data.result_urls (la de 720p en data.origin_urls).
      const urls = [res.resultUrls, res.result_urls, res.data?.result_urls, res.data?.resultUrls, res.data?.origin_urls].find((u) => Array.isArray(u) && u.length) ?? [];
      return { state: d.state, resultUrls: urls, lastFrameUrl: res.lastFrameUrl ?? res.lastFrame ?? null, failMsg: d.failMsg ?? null, progress: d.progress ?? null, creditsConsumed: d.creditsConsumed ?? null };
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
      const marca = input.marca ? String(input.marca) : undefined;
      const reglas = await cargarReglas(sb, userId, marca);
      const r = await revisarImagen({
        imagenUrl: urlAsset(sb, String(input.assetId)),
        hojaUrl: input.hojaId ? urlAsset(sb, String(input.hojaId)) : null,
        productoUrl: input.productoId ? urlAsset(sb, String(input.productoId)) : null,
        descripcion: String(input.descripcion ?? ''), prompt: String(input.prompt ?? ''), marca,
        reglas: [...reglas.marca, ...reglas.general].map((x) => x.texto),
      });
      const proyecto = input.proyecto ? String(input.proyecto) : null;
      const escena = input.escena ? String(input.escena) : null;
      for (let i = 0; i < r.notas.length; i++) await registrarEvento(sb, userId, { marca, proyecto, escena, tipo: 'qa_nota', origen: 'revisor', categoria: r.notasCategorias[i] ?? 'otro', detalle: r.notas[i] });
      if (r.ok) {
        await registrarEvento(sb, userId, { marca, proyecto, escena, tipo: 'qa_ok', origen: 'revisor', detalle: input.intento ? `pasó al intento ${input.intento}` : 'a la primera' });
        return { ...r, aprendida: null };
      }
      for (let i = 0; i < r.problemas.length; i++) await registrarEvento(sb, userId, { marca, proyecto, escena, tipo: 'qa_falla', origen: 'revisor', categoria: r.categorias[i] ?? 'otro', detalle: r.problemas[i] });
      // El revisor enseña: un juez decide si el error es repetible y lo vuelve regla.
      let aprendida: Awaited<ReturnType<typeof aprenderDeRevisor>> | null = null;
      try {
        aprendida = await aprenderDeRevisor(sb, userId, { marca, proyecto: proyecto ?? undefined, escena: escena ?? undefined, problemas: r.problemas, correccion: r.correccion, descripcion: String(input.descripcion ?? ''), reglasActuales: [...reglas.marca, ...reglas.general].map((x) => x.texto) });
      } catch { /* si el juez falla, la imagen igual se corrige */ }
      return { ...r, aprendida };
    }
    case 'aprender_regla': {
      return aprenderRegla(sb, userId, { marca: input.marca ? String(input.marca) : undefined, mensaje: String(input.mensaje ?? ''), escena: input.escena ? String(input.escena) : undefined, proyecto: input.proyecto ? String(input.proyecto) : undefined, escenaId: input.escenaId ? String(input.escenaId) : undefined });
    }
    // ---- Cerebro que aprende ----
    case 'libro_reglas': {
      const marca = input.marca ? String(input.marca) : '';
      const [general, deMarca, sueltasG, sueltasM] = await Promise.all([
        leerLibro(sb, userId, 'general'), marca ? leerLibro(sb, userId, marca) : Promise.resolve(null),
        leerSueltas(sb, userId, 'general'), marca ? leerSueltas(sb, userId, marca) : Promise.resolve([]),
      ]);
      const pend = (l: typeof general, xs: typeof sueltasG) => xs.filter((x) => !l || (x.fecha || 0) > l.fecha);
      return { general, marca: deMarca, pendientes: { general: pend(general, sueltasG), marca: pend(deMarca, sueltasM) } };
    }
    case 'consolidar_reglas': {
      const marca = input.marca ? String(input.marca) : '';
      const ids = input.alcance === 'general' ? ['general'] : input.alcance === 'marca' && marca ? [marca] : ['general', ...(marca ? [marca] : [])];
      const out: Record<string, unknown> = {};
      for (const id of ids) out[id] = await consolidar(sb, userId, id);
      return out;
    }
    case 'restaurar_libro': {
      return restaurarLibro(sb, userId, String(input.id || 'general'), Number(input.version));
    }
    case 'metricas': {
      return metricas(sb, userId, input.marca ? String(input.marca) : undefined);
    }
    case 'desarmar_ganador': {
      // Video por URL (TrendTrack, biblioteca de Meta) o ya subido como asset.
      let bytes: Uint8Array; let mime = 'video/mp4';
      if (input.assetId) {
        const { data, error } = await sb.storage.from(BUCKET_CLON).download(rutaAsset(String(input.assetId)));
        if (error || !data) throw new ErrorEstudio('invalid_request', 'No encontré el video subido');
        bytes = new Uint8Array(await data.arrayBuffer()); mime = data.type || mime;
      } else if (input.url) {
        const r = await fetch(String(input.url), { cache: 'no-store' });
        if (!r.ok) throw new ErrorEstudio('upstream_error', `No se pudo bajar el video (${r.status})`);
        mime = (r.headers.get('content-type') || mime).split(';')[0];
        if (!/^video\//.test(mime)) mime = 'video/mp4';
        bytes = new Uint8Array(await r.arrayBuffer());
      } else throw new ErrorEstudio('invalid_request', 'Falta el link o el video');
      const titulo = String(input.titulo || 'Ganador');
      const { analisis, model } = await desarmarGanador(sb, userId, { bytes, mime, titulo });
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      const videoId = input.assetId ? String(input.assetId) : (await guardarAsset(sb, userId, bytes, mime)).id;
      const g: Ganador & { videoId: string } = { id, titulo: String(analisis.titulo || titulo), marca_origen: input.marcaOrigen ? String(input.marcaOrigen) : undefined, url: input.url ? String(input.url) : undefined, dias: Number(input.dias) || null, notas: input.notas ? String(input.notas) : '', fecha: Date.now(), analisis, model, videoId };
      await sb.from('estudio_docs').upsert({ user_id: userId, col: 'ganadores', id, data: g, deleted: false, updated_at: new Date().toISOString() });
      let patrones = null;
      try { patrones = await actualizarPatrones(sb, userId); } catch { /* se actualizan en el siguiente */ }
      return { ganador: g, patrones };
    }
    case 'ganadores': {
      const [{ data }, { data: pat }] = await Promise.all([
        sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'ganadores').eq('deleted', false).order('updated_at', { ascending: false }).limit(200),
        sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'patrones').eq('id', 'global').maybeSingle(),
      ]);
      return { ganadores: (data ?? []).map((d) => d.data), patrones: pat?.data ?? null };
    }
    case 'quitar_ganador': {
      await sb.from('estudio_docs').update({ deleted: true, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('col', 'ganadores').eq('id', String(input.id));
      return { ok: true };
    }
    case 'actualizar_patrones': {
      return actualizarPatrones(sb, userId);
    }
    // ---- Piloto automático de correcciones ----
    case 'piloto_estado': return estadoPiloto(sb, userId);
    case 'piloto_config': {
      const r = await configurarPiloto(sb, userId, { activo: typeof input.activo === 'boolean' ? input.activo : undefined, topeUsd: input.topeUsd != null ? Number(input.topeUsd) : undefined, reiniciar: !!input.reiniciar });
      if (r.activo) await dispararPiloto(sb, userId);
      return r;
    }
    // Arranca el trabajador del servidor (si ya corre, no hace nada).
    case 'piloto_arrancar': return { arrancado: await dispararPiloto(sb, userId) };
    case 'piloto_paso': return pasoPiloto(sb, userId, { maxMs: 45_000 });
    case 'reescribir_prompt': {
      const marca = input.marca ? String(input.marca) : undefined;
      const r = await cargarReglas(sb, userId, marca);
      return reescribirPrompt({ titulo: String(input.titulo ?? ''), descripcion: String(input.descripcion ?? ''), prompt: String(input.prompt ?? ''), problemas: Array.isArray(input.problemas) ? (input.problemas as unknown[]).map(String) : [], correccion: String(input.correccion ?? ''), personajes: Array.isArray(input.personajes) ? (input.personajes as { nombre: string; descripcion?: string }[]) : [], formato: input.formato ? String(input.formato) : undefined, reglas: [...r.marca, ...r.general].map((x) => x.texto) });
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
