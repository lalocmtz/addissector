// =============================================================================
// Kie.ai — tomas de video para el clonador (Veo).
//
// Una toma = un clip corto con UNA acción. El prompt final no lo escribe el
// modelo de texto entero: lleva un arranque fijo (look de celular, casa
// mexicana, sin texto ni logos), el bloque del producto tal como es y la acción
// de la toma. Esa estructura fija es la que ya funcionó en el banco de tomas
// de TikTok Shop; dejarla al azar es lo que produce marcas de agua falsas,
// letras inventadas y productos deformados.
//
// La clave vive en app_settings (kie_api_key), la misma de Lanzar.
// =============================================================================

import type { FichaProducto } from './tipos';

const BASE = 'https://api.kie.ai/api/v1/veo';

export const MODELOS_VEO = ['veo3_fast', 'veo3'] as const;
export type ModeloVeo = (typeof MODELOS_VEO)[number];

const ARRANQUE =
  'Vertical 9:16 realistic phone-video look, handheld camera, natural daylight, a real Mexican home, casual and authentic, not an ad.';
const CIERRE =
  'One continuous shot, one simple action. No text, no captions, no subtitles, no logos, no brand names, no watermarks, no phones or screens in frame. Show only hands or people from behind or at a distance, no close-up faces talking. Audio: quiet room ambience.';

export function promptFinal(accion: string, ficha: FichaProducto): string {
  const prod = ficha.descripcionFisica?.trim()
    ? `PRODUCT: identical to the reference images — ${ficha.descripcionFisica.trim()}. Do not change its shape, color, proportions or details; never duplicate it.`
    : ficha.fotos?.length
      ? 'PRODUCT: identical to the reference images. Do not change its shape, color, proportions or details; never duplicate it.'
      : '';
  return [ARRANQUE, prod, `SHOT: ${accion.trim()}`, CIERRE].filter(Boolean).join('\n');
}

interface KieResp<T> { code?: number; msg?: string; data?: T }

async function post(key: string, body: Record<string, unknown>): Promise<KieResp<{ taskId?: string }>> {
  const r = await fetch(`${BASE}/generate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  return (await r.json().catch(() => ({ code: r.status, msg: `HTTP ${r.status}` }))) as KieResp<{ taskId?: string }>;
}

/**
 * Crea la toma. Con fotos prueba primero REFERENCE_2_VIDEO (producto fiel a la
 * foto); si Kie la rechaza (esa modalidad no siempre acepta 9:16), cae a texto
 * a video con la descripción física del producto.
 */
export async function crearToma(key: string, o: {
  prompt: string;
  fotos: string[];
  modelo: ModeloVeo;
}): Promise<{ taskId: string; model: string }> {
  const fotos = o.fotos.filter(Boolean).slice(0, 3);
  const intentos: Array<Record<string, unknown>> = [];
  if (fotos.length) {
    intentos.push({ prompt: o.prompt, model: 'veo3_fast', generationType: 'REFERENCE_2_VIDEO', imageUrls: fotos, aspect_ratio: '9:16', enableTranslation: false });
  }
  intentos.push({ prompt: o.prompt, model: o.modelo, generationType: 'TEXT_2_VIDEO', aspect_ratio: '9:16', enableTranslation: false });

  let ultimo = '';
  for (const body of intentos) {
    const j = await post(key, body);
    if (j.code === 401) throw new Error('Kie.ai rechazó la clave (401). Revísala en Ajustes del clonador.');
    if (j.code === 402) throw new Error('Kie.ai: sin créditos suficientes (402).');
    if (j.code === 200 && j.data?.taskId) return { taskId: j.data.taskId, model: `${body.model}/${body.generationType}` };
    ultimo = `${body.generationType}: ${j.code ?? '?'} ${j.msg ?? ''}`.trim();
  }
  throw new Error(`Kie.ai no aceptó la toma (${ultimo})`);
}

export interface EstadoToma { estado: 'generando' | 'listo' | 'fallo'; url: string | null; error: string | null }

function urlsDe(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  if (typeof v === 'string') {
    try { return urlsDe(JSON.parse(v)); } catch { return v.startsWith('http') ? [v] : []; }
  }
  return [];
}

export async function estadoToma(key: string, taskId: string): Promise<EstadoToma> {
  const r = await fetch(`${BASE}/record-info?taskId=${encodeURIComponent(taskId)}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: 'no-store',
  });
  const j = (await r.json().catch(() => ({}))) as KieResp<{
    successFlag?: number;
    response?: { resultUrls?: unknown; originUrls?: unknown } | null;
    resultUrls?: unknown;
    errorMessage?: string | null;
    errorCode?: number | null;
  }>;
  if (j.code !== 200 || !j.data) return { estado: 'fallo', url: null, error: j.msg ?? `HTTP ${r.status}` };
  const d = j.data;
  if (d.successFlag === 1) {
    const urls = [...urlsDe(d.response?.resultUrls), ...urlsDe(d.resultUrls), ...urlsDe(d.response?.originUrls)];
    return urls.length ? { estado: 'listo', url: urls[0], error: null } : { estado: 'fallo', url: null, error: 'Kie terminó sin video' };
  }
  if (d.successFlag === 2 || d.successFlag === 3) {
    return { estado: 'fallo', url: null, error: d.errorMessage || `Kie no pudo generar la toma (${d.errorCode ?? d.successFlag})` };
  }
  return { estado: 'generando', url: null, error: null };
}
