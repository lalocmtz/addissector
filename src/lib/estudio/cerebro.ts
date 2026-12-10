// =============================================================================
// Estudio — el "cerebro" que frena errores antes y después de generar.
//
//   1. compilarPrompt: todo prompt que va a KIE pasa por aquí. Quita lo que
//      siempre rompe la imagen (iPhone, selfie, interfaz de cámara), agrega lo
//      prohibido por categoría (heridas en salud, texto, logos) y las reglas que
//      ya aprendió de tus correcciones.
//   2. revisarImagen: un modelo con visión revisa cada cuadro/hoja generado y,
//      si falla, devuelve la corrección para regenerarlo solo.
//   3. aprenderRegla: de cada corrección que le das al director saca, si aplica,
//      una regla general para no repetir el error.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import type Anthropic from '@anthropic-ai/sdk';
import { anthropic, MODEL } from '@/lib/ai';

const MARCAS_SALUD = /herbasana|skinglow|salud|suplement|crema|piel/i;

/** Frases que hacen que el modelo dibuje un teléfono con su interfaz. */
const REEMPLAZOS: Array<[RegExp, string]> = [
  [/photorealistic vertical smartphone footage(?: look)?/gi, 'photorealistic vertical handheld documentary footage'],
  [/,?\s*(?:shot on\s+)?iPhone\s*\d*\s*(?:Pro(?:\s*Max)?)?(?:\s*main camera)?(?:\s*\d+\s*mm)?/gi, ', 24mm lens look'],
  [/handheld iPhone front camera selfie video look/gi, 'arm\'s-length self-filmed video look (the phone itself is never visible)'],
  [/selfie[- ]style front camera (?:video|shot|footage) of/gi, 'close eye-level shot, filmed at arm\'s length, of'],
  [/\bsame selfie framing\b/gi, 'same close eye-level framing'],
  [/\bfront camera\b/gi, 'eye-level'],
  [/\bselfie(?: video)?\b/gi, 'self-filmed close shot'],
  [/\bsmartphone (?:footage|video|photo)\b/gi, 'handheld footage'],
  [/\bTikTok\b/gi, 'social'],
];

/** Lesiones que el modelo exagera: se suavizan siempre. */
const SUAVIZAR: Array<[RegExp, string]> = [
  [/deep red ([\w-]+ )?(indentation|mark|line|band)/gi, 'faint, natural $1$2 (skin colour, not red)'],
  [/\bred (indentation|mark|band)\b/gi, 'faint $1'],
  [/\bbruis(?:e|ed|ing)\b/gi, 'slight'],
];

export interface Reglas { general: string[]; marca: string[] }

export async function cargarReglas(sb: SupabaseClient, userId: string, marca?: string): Promise<Reglas> {
  const ids = ['general', ...(marca ? [marca] : [])];
  const { data } = await sb.from('estudio_docs').select('id,data').eq('user_id', userId).eq('col', 'reglas').in('id', ids).eq('deleted', false);
  const de = (id: string) => (((data ?? []).find((d) => d.id === id)?.data as { reglas?: Array<{ texto: string }> } | undefined)?.reglas ?? []).map((r) => r.texto);
  return { general: de('general'), marca: marca ? de(marca) : [] };
}

export function compilarPrompt(prompt: string, o: { modelo: string; marca?: string; reglas?: Reglas }): string {
  if (!prompt) return prompt;
  let p = prompt;
  for (const [re, x] of REEMPLAZOS) p = p.replace(re, x);
  for (const [re, x] of SUAVIZAR) p = p.replace(re, x);
  p = p.replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ');

  const esVideo = /video|seedance|kling|veo|omni|wan|hailuo/i.test(o.modelo) && !/nano-banana|image|imagen/i.test(o.modelo);
  const esHoja = /character (?:reference|turnaround) sheet/i.test(p);
  const salud = MARCAS_SALUD.test(o.marca ?? '') || /swollen|puffy|bloat|hinch|inflam/i.test(p);
  const extra: string[] = [];

  extra.push('HARD RULES: the image is a real-world scene, NOT a screenshot: no phone frame, no camera app interface, no record button, no status bar, no on-screen captions, no watermark, no added text or logos.');
  if (salud) extra.push('HEALTH SAFETY: puffiness or swelling may be clearly visible when the shot is about it, but it must look natural and harmless; skin marks stay faint; never a wound, bite, rash, bruise, blood or medical injury.');
  if (esHoja) extra.push('CASTING: this person must instantly read as the target customer of the ad: slightly exaggerate their defining traits (for example a puffier face or rounder belly when the ad is about swelling) while staying realistic, natural and likable. Plain studio sheet, no phone, no device.');
  if (esVideo) extra.push('Keep anatomy natural (hands, fingers, faces); no morphing; no phone or screen interface appears.');
  const reglas = [...(o.reglas?.general ?? []), ...(o.reglas?.marca ?? [])];
  if (reglas.length) extra.push(`LEARNED RULES: ${reglas.slice(-15).join(' ')}`);
  return `${p.trim()}\n\n${extra.join('\n')}`.slice(0, 4800);
}

// ---------------------------------------------------------------------------
// Control de calidad visual
// ---------------------------------------------------------------------------

export interface RevisionImagen { ok: boolean; problemas: string[]; correccion: string }

const QA = `Eres el control de calidad de un estudio de anuncios para Meta y TikTok. Revisas UNA imagen generada con IA antes de que se anime. Sé estricto con errores que un cliente notaría y no inventes problemas menores.

Falla si:
- Se ve un teléfono enmarcando la imagen, la interfaz de la cámara, botones de grabar, barra de estado, o texto/subtítulos/marcas de agua añadidos.
- Hay anatomía rota (dedos de más o fundidos, caras deformes, extremidades raras).
- En salud o piel: algo que parezca herida, mordida, sarpullido, moretón o sangre. (La hinchazón visible está bien si la toma la pide; falla si la toma pide hinchazón o cambio drástico y no se nota.)
- Con varios personajes: la acción la hace otro personaje distinto al que pide la toma.
- La imagen no muestra lo que pide la toma (otra acción, otro lugar, falta el producto o la persona clave).
- (Si te doy la hoja del personaje) la persona no se parece a la de la hoja.
- Algo se ve claramente falso o ridículo para un anuncio realista (si el formato es realista).

Responde SOLO JSON: {"ok": true|false, "problemas": ["en español, corto"], "correccion": "instrucción en INGLÉS para corregir el prompt, vacía si ok"}`;

export async function revisarImagen(o: { imagenUrl: string; descripcion: string; prompt: string; hojaUrl?: string | null; productoUrl?: string | null; marca?: string }): Promise<RevisionImagen> {
  const contenido: Anthropic.Messages.ContentBlockParam[] = [
    { type: 'image', source: { type: 'url', url: o.imagenUrl } },
  ];
  if (o.hojaUrl) contenido.push({ type: 'text', text: 'Hoja del personaje (referencia de cara):' }, { type: 'image', source: { type: 'url', url: o.hojaUrl } });
  if (o.productoUrl) contenido.push({ type: 'text', text: 'Foto REAL del producto: si aparece en la imagen debe ser idéntico (forma, etiqueta, tapa, gotero), verse completo y de frente, y usarse bien (gotero: frasco vertical, gotas con la pipeta). Falla si no aparece cuando la toma lo pide, si está inventado o mal usado.' }, { type: 'image', source: { type: 'url', url: o.productoUrl } });
  contenido.push({ type: 'text', text: `Marca: ${o.marca ?? '—'}\nLo que debe verse (toma): ${o.descripcion || '—'}\nPrompt usado: ${o.prompt.slice(0, 1500)}` });
  const msg = await anthropic().messages.create({ model: MODEL, max_tokens: 600, system: QA, messages: [{ role: 'user', content: contenido }] });
  const texto = msg.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
  const m = texto.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : texto) as Partial<RevisionImagen>;
    return { ok: j.ok !== false, problemas: Array.isArray(j.problemas) ? j.problemas.slice(0, 5) : [], correccion: String(j.correccion ?? '') };
  } catch {
    return { ok: true, problemas: [], correccion: '' };
  }
}

// ---------------------------------------------------------------------------
// Memoria de correcciones
// ---------------------------------------------------------------------------

export async function aprenderRegla(sb: SupabaseClient, userId: string, o: { marca?: string; mensaje: string; escena?: string }): Promise<{ regla: string | null; alcance: string | null }> {
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 300,
    system: `Eduardo corrige un cuadro de un anuncio generado con IA. Decide si su corrección revela una REGLA GENERAL que debe aplicarse a todas las imágenes futuras (por ejemplo "nunca mostrar la interfaz del teléfono", "el frasco siempre con la etiqueta de frente"), o si es solo un ajuste de esta toma. Responde SOLO JSON: {"general": true|false, "alcance": "general"|"marca", "regla": "la regla en INGLÉS, imperativa, una frase"}. "marca" si solo aplica a esta marca/producto.`,
    messages: [{ role: 'user', content: `Marca: ${o.marca ?? '—'}\nToma: ${o.escena ?? '—'}\nCorrección: ${o.mensaje}` }],
  });
  const texto = msg.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
  let j: { general?: boolean; alcance?: string; regla?: string } = {};
  try { j = JSON.parse((texto.match(/\{[\s\S]*\}/) ?? [texto])[0]); } catch { return { regla: null, alcance: null }; }
  if (!j.general || !j.regla) return { regla: null, alcance: null };
  const id = j.alcance === 'marca' && o.marca ? o.marca : 'general';
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'reglas').eq('id', id).maybeSingle();
  const reglas = ((data?.data as { reglas?: Array<{ texto: string; fecha: number; origen: string }> } | undefined)?.reglas ?? []);
  if (!reglas.some((r) => r.texto.toLowerCase() === j.regla!.toLowerCase())) {
    reglas.push({ texto: j.regla, fecha: Date.now(), origen: o.mensaje.slice(0, 200) });
    await sb.from('estudio_docs').upsert({ user_id: userId, col: 'reglas', id, data: { reglas: reglas.slice(-40) }, deleted: false, updated_at: new Date().toISOString() });
  }
  return { regla: j.regla, alcance: id };
}
