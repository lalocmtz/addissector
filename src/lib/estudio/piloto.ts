// =============================================================================
// Estudio — piloto automático de correcciones.
// Corre en el servidor, sin que el proyecto esté abierto: termina los cuadros
// que se quedaron "generando", revisa los que no tienen QA y rehace los que
// fallaron (máx. 2 intentos por cuadro) sin pasar del tope de gasto.
// La corrección ya no pega "FIX: …" al prompt: un reescritor lo reescribe en
// positivo y decide si el producto va o no en cuadro (y con eso, si se adjunta
// la foto del frasco).
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import type Anthropic from '@anthropic-ai/sdk';
import { anthropic, MODEL } from '@/lib/ai';
import { herramienta, guardarDesdeUrl, urlAsset } from './kie';
import { cargarReglas, esEstilizado, pideProducto, revisarImagen } from './cerebro';

const ESTILO_HOJA_3D = 'STYLE FIRST: Pixar-style 3D animated character, stylized CG render exactly like a modern animated feature film (big expressive eyes, smooth stylized skin, soft subsurface shading). This is NOT a photograph: not photorealistic, no real human, no real skin pores, no photo studio look';

const COL = 'piloto';
// Modelo de imagen por video: data.produccion.modeloImg (lo elige el botón "Producir storyboard"
// según Ajustes). Si no viene o no es conocido, Nano Banana Pro.
const MODELOS_IMG: Record<string, { usd: number; maxRefs: number }> = {
  'nano-banana-pro': { usd: 0.09, maxRefs: 8 },
  'nano-banana-2': { usd: 0.04, maxRefs: 10 },
};
const MODELO_DEF = 'nano-banana-pro';
// Respaldo cuando el filtro de Google bloquea un cuadro u hoja: se reintenta solo con otro proveedor.
// Paso 1: Seedream 4.5 (ByteDance, $0.0325). Paso 2: GPT Image 2 (OpenAI, 2K $0.05). Después queda para Eduardo.
// Paso 0 (cuadros): el mismo modelo con el prompt suavizado por el reescritor.
const RESPALDOS: { modelo: string; usd: number }[] = [
  { modelo: 'suave', usd: 0 },
  { modelo: 'seedream/4.5-edit', usd: 0.0325 },
  { modelo: 'gpt-image-2-image-to-image', usd: 0.05 },
];
const BLOQUEO = /declined|content polic|sensitive|safety|prohibit|blocked|violat|nsfw|moderat/i;
/** Modelo e input de KIE según el proveedor (cada uno nombra distinto sus campos). */
function tareaImagen(modeloBase: string, respaldo: number, prompt: string, urls: string[], ar: '9:16' | '16:9', maxRefs: number): { model: string; input: Record<string, unknown>; usd: number } {
  const r = respaldo > 0 ? RESPALDOS[Math.min(respaldo, RESPALDOS.length) - 1] : null;
  if (!r || r.modelo === 'suave') return { model: modeloBase, input: { prompt, image_input: urls.slice(0, maxRefs), aspect_ratio: ar, resolution: '2K', output_format: 'png' }, usd: MODELOS_IMG[modeloBase].usd };
  if (r.modelo.startsWith('seedream')) {
    return urls.length
      ? { model: 'seedream/4.5-edit', input: { prompt, image_urls: urls.slice(0, 10), aspect_ratio: ar, quality: 'basic', nsfw_checker: false }, usd: r.usd }
      : { model: 'seedream/4.5-text-to-image', input: { prompt, aspect_ratio: ar, quality: 'basic', nsfw_checker: false }, usd: r.usd };
  }
  return { model: r.modelo, input: { prompt, input_urls: urls.slice(0, 10), aspect_ratio: ar, resolution: '2K' }, usd: r.usd };
}
const MAX_INTENTOS = 2; // hasta 2 reintentos solo en errores graves; si no sale, decide Eduardo
const REF_PRODUCTO = /frasco|producto|empaque|bote|botella|envase|tubo|crema|kit/i;

export interface ConfigPiloto { token?: string; cadenaHasta?: number; activo: boolean; topeUsd: number; desde: string; lockHasta?: number; ultimaCorrida?: number; ultimoResumen?: string }

/* eslint-disable @typescript-eslint/no-explicit-any */
type Doc = any;

export async function leerConfig(sb: SupabaseClient, userId: string): Promise<ConfigPiloto> {
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', COL).eq('id', 'config').maybeSingle();
  return { activo: false, topeUsd: 5, desde: new Date().toISOString(), ...((data?.data as Partial<ConfigPiloto>) ?? {}) };
}
async function guardarConfig(sb: SupabaseClient, userId: string, c: ConfigPiloto) {
  await sb.from('estudio_docs').upsert({ user_id: userId, col: COL, id: 'config', data: c, deleted: false, updated_at: new Date().toISOString() });
}

export async function gastado(sb: SupabaseClient, userId: string, desde: string): Promise<number> {
  const { data } = await sb.from('estudio_eventos').select('usd').eq('user_id', userId).eq('tipo', 'generada').in('origen', ['piloto', 'piloto_nueva']).gte('created_at', desde).limit(5000);
  return Math.round((data ?? []).reduce((s, e) => s + (Number(e.usd) || 0), 0) * 100) / 100;
}

export async function estadoPiloto(sb: SupabaseClient, userId: string) {
  const c = await leerConfig(sb, userId);
  const usd = await gastado(sb, userId, c.desde);
  const { data } = await sb.from('estudio_docs').select('id,data').eq('user_id', userId).eq('col', 'proyectos').eq('deleted', false);
  let pendientes = 0, generando = 0, sinRevisar = 0, paraTi = 0;
  const produccion = (data ?? []).filter((r) => (r.data as Doc)?.produccion?.activo).map((r) => ({ id: r.id, nombre: (r.data as Doc).nombre, terminado: !!(r.data as Doc).produccion.terminado }));
  for (const r of data ?? []) for (const e of ((r.data as Doc)?.escenas ?? []) as Doc[]) {
    const f = e.frame; if (!f) continue;
    if (f.estado === 'generando') generando++;
    else if (f.estado === 'listo' && f.assetId && (!f.qa || f.qa.estado === 'revisando')) sinRevisar++;
    else if (f.qa?.estado === 'falla') { if ((e.qaIntentos ?? 0) < MAX_INTENTOS) pendientes++; else paraTi++; }
  }
  return { ...c, lockHasta: undefined, gastado: usd, produccion, pendientes, generando, sinRevisar, paraTi };
}

export async function configurarPiloto(sb: SupabaseClient, userId: string, o: { activo?: boolean; topeUsd?: number; reiniciar?: boolean }) {
  const c = await leerConfig(sb, userId);
  if (typeof o.activo === 'boolean') c.activo = o.activo;
  if (typeof o.topeUsd === 'number' && o.topeUsd >= 0) c.topeUsd = Math.min(100, o.topeUsd);
  if (o.reiniciar) c.desde = new Date().toISOString();
  await guardarConfig(sb, userId, c);
  return estadoPiloto(sb, userId);
}

// ---------------------------------------------------------------------------
// Reescritor: de "lo que falló" a un prompt nuevo en positivo
// ---------------------------------------------------------------------------

const REESCRITOR = `Eres el director de arte de un estudio de anuncios con IA. Un revisor rechazó una imagen. Reescribe el prompt de imagen para que la siguiente salga bien a la primera.

Reglas:
- Inglés, una sola descripción visual en positivo de lo que SÍ está en cuadro (sujeto, acción, lugar, luz, encuadre, estilo).
- NUNCA nombres lo que no debe salir (nada de "no bottle", "without phone", "remove the dropper"): nombrarlo hace que el modelo lo dibuje. Si algo sobraba, simplemente no lo menciones.
- Si hay personajes con hoja, la figura principal ES ese personaje tal como su hoja (complexión, cara, piel, pelo, ropa). Si la toma pide otra cosa (esqueleto, órgano 3D) y además hay personaje, decide cuál manda según la descripción de la toma y dilo en "nota".
- "producto": true solo si la toma necesita ver el producto (lo usa, lo sostiene, aparece como solución). En tomas de emoción, cara, cuerpo o historia: false.
- Respeta las reglas aprendidas que te doy.
- Corrige exactamente los problemas que señaló el revisor.

Responde SOLO JSON: {"prompt_imagen": "...", "producto": true|false, "nota": "en español, qué cambiaste, 1 frase"}`;

export async function reescribirPrompt(o: { titulo: string; descripcion: string; prompt: string; problemas: string[]; correccion?: string; personajes: { nombre: string; descripcion?: string }[]; formato?: string; reglas: string[] }): Promise<{ prompt_imagen: string; producto: boolean; nota: string } | null> {
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 900, system: REESCRITOR,
    messages: [{ role: 'user', content: `Toma: ${o.titulo} — ${o.descripcion}\nFormato: ${o.formato ?? '—'}\nPersonajes con hoja: ${o.personajes.map((p) => `${p.nombre}${p.descripcion ? ` (${p.descripcion.slice(0, 200)})` : ''}`).join('; ') || 'ninguno'}\nPrompt anterior: ${limpiarFix(o.prompt).slice(0, 2500)}\nProblemas del revisor: ${o.problemas.join(' | ')}\nSugerencia del revisor: ${o.correccion ?? ''}\nReglas aprendidas:\n${o.reglas.slice(0, 30).map((r) => '- ' + r).join('\n')}` }],
  });
  const t = msg.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
  const m = t.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : t) as { prompt_imagen?: string; producto?: boolean; nota?: string };
    if (!j.prompt_imagen || j.prompt_imagen.length < 30) return null;
    return { prompt_imagen: j.prompt_imagen.trim(), producto: !!j.producto, nota: String(j.nota ?? '') };
  } catch { return null; }
}

const ANIMADOR = `Eres el agente Animador de un estudio de anuncios verticales 9:16 para Meta/TikTok. Te doy el CUADRO FINAL aprobado de una escena (la primera imagen del clip) y lo que dice la voz en ese momento. Escribe el prompt de imagen a video para que la animación salga a la primera.
Formato: INGLÉS, 4 bloques en este orden y nada más:
REFS: "The first frame is the provided image: begin on it with the same pose, expression, framing, light and location."
SHOT: tipo de toma, lente en mm, UN solo movimiento de cámara simple (o cámara fija), la duración en segundos, "one continuous shot, no cuts".
ACT: qué pasa segundo a segundo, basado en lo que SÍ se ve en la imagen (no inventes objetos, personas ni lugares que no estén). Una sola acción simple: los movimientos complejos deforman. La acción demuestra lo que dice la voz.
LOCK: "Same characters, wardrobe, lighting and location as the first frame. Absolutely no subtitles, no captions, no text on screen, no logos."
Reglas: si hay frasco de gotero, se queda vertical y cerrado salvo que la toma sea de gotas; las gotas salen de la pipeta, nunca se inclina ni se vierte el frasco, y el gotero nunca va cerca de los ojos. Etiqueta del frasco sin cambios. Nunca teléfonos ni pantallas. Hinchazón visible si la toma la pide, nunca heridas.
Responde SOLO JSON: {"prompt_video": "...", "dur": segundos entre 3 y 10}`;

export async function escribirPromptVideo(o: { imagenUrl: string; titulo?: string; descripcion?: string; vo?: string; texto?: string; dur?: number; emocion?: string; formato?: string; siguiente?: string; producto?: boolean }): Promise<{ prompt: string; dur: number | null } | null> {
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 900, system: ANIMADOR,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'url', url: o.imagenUrl } },
      { type: 'text', text: `Escena: ${o.titulo ?? ''} — ${o.descripcion ?? ''}\nFormato visual: ${o.formato ?? '—'}\nVoz en este momento: ${o.vo || '—'}\nTexto en pantalla (se pone en edición, no en el video): ${o.texto || '—'}\nEmoción: ${o.emocion || '—'}\nDuración de la escena: ${o.dur ?? 5} s\nLa siguiente escena es: ${o.siguiente || 'ninguna (cierre)'}\nProducto en cuadro: ${o.producto ? 'sí' : 'no'}` },
    ] }],
  });
  const t = msg.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
  const m = t.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : t) as { prompt_video?: string; dur?: number };
    if (!j.prompt_video || j.prompt_video.length < 40) return null;
    const d = Number(j.dur);
    return { prompt: j.prompt_video.trim(), dur: Number.isFinite(d) && d > 0 ? Math.max(3, Math.min(10, Math.round(d))) : null };
  } catch { return null; }
}

export const limpiarFix = (t: string) => String(t || '').replace(/\s*FIX: [\s\S]*$/, '');

// ---------------------------------------------------------------------------
// Un paso del piloto
// ---------------------------------------------------------------------------

function refProducto(p: Doc) { return ((p.refs ?? []) as Doc[]).find((r) => r.assetId && REF_PRODUCTO.test(r.nota || '')) ?? null; }

function muestraProducto(p: Doc, e: Doc): boolean {
  if (typeof e.producto === 'boolean') return e.producto;
  return pideProducto(`${e.titulo || ''} ${e.descripcion || ''} ${limpiarFix(e.prompt_imagen)}`);
}

/** Arma el prompt y las referencias igual que el Estudio (generarFrame). */
function armarFrame(sb: SupabaseClient, p: Doc, e: Doc) {
  const urls: string[] = [];
  const nombres: string[] = [];
  for (const id of e.personajes ?? []) {
    const per = (p.personajes ?? []).find((y: Doc) => y.id === id);
    if (per?.hoja?.assetId) urls.push(urlAsset(sb, per.hoja.assetId));
    if (per?.nombre) nombres.push(per.nombre);
  }
  const otras = ((e.refsEscenas ?? []) as string[]).map((id) => (p.escenas ?? []).find((y: Doc) => y.id === id)).filter((y: Doc) => y && y.id !== e.id && y.frame?.assetId);
  for (const y of otras) urls.push(urlAsset(sb, y.frame.assetId));
  const prod = refProducto(p);
  const conProducto = !!(prod && muestraProducto(p, e));
  const extras = ((e.refs ?? []) as string[]).map((id) => (p.refs ?? []).find((r: Doc) => r.id === id)).filter((r: Doc) => r?.assetId && (conProducto || !prod || r.id !== prod.id));
  if (conProducto && !extras.some((r: Doc) => r.id === prod.id)) extras.unshift(prod);
  for (const r of extras) urls.push(urlAsset(sb, r.assetId));
  const notaProducto = conProducto ? ' PRODUCT: the product must be an exact copy of the product reference photo (same bottle shape, size, colours, cap, dropper and label design), fully visible, label readable; the reference photo only defines its design, not its lighting. A dropper bottle stays upright; drops are dispensed only with its glass pipette held vertically over the glass. BOTTLE IN SCENE: the bottle is a physical object inside this scene, not pasted on top: re-light it with the light direction and colour temperature of the scene, give it a soft contact shadow where it touches the hand or surface, let the amber glass pick up reflections and colour from the surroundings, match the depth of field, grain and perspective, and keep a natural real-world size (about the length of a hand, smaller than a face). Never a flat front-facing studio packshot floating in front of the camera.' : '';
  const notaOtras = otras.length ? ' Use the reference frames from the other scenes to keep the same people, faces, wardrobe and location where they appear.' : '';
  const prompt = `${limpiarFix(e.prompt_imagen)}${nombres.length ? ` Keep ${nombres.join(' and ')} exactly as in the character reference sheet (same face, body build, skin tone, hair and wardrobe).` : ''}${notaOtras}${notaProducto}${nombres.length > 1 ? ' Each action belongs to the character the scene names; never swap roles.' : ''} Vertical 9:16 frame. No text, no captions, no added logos.`;
  return { prompt, urls: urls.slice(0, 8) };
}

/** Relee el proyecto justo antes de escribir y aplica el cambio a una escena (evita pisar lo que hizo el navegador). */
async function mutarEscena(sb: SupabaseClient, userId: string, pid: string, escId: string, fn: (e: Doc, p: Doc) => void, lista: 'escenas' | 'personajes' = 'escenas') {
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'proyectos').eq('id', pid).maybeSingle();
  if (!data) return;
  const p = data.data as Doc;
  const e = (p[lista] ?? []).find((y: Doc) => y.id === escId); if (!e) return;
  fn(e, p); // no toca p.actualizado: esa marca es solo para ediciones tuyas en el navegador
  await sb.from('estudio_docs').update({ data: p, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('col', 'proyectos').eq('id', pid);
}

export async function pasoPiloto(sb: SupabaseClient, userId: string, o: { maxMs?: number; forzar?: boolean } = {}) {
  const t0 = Date.now();
  const maxMs = o.maxMs ?? 50_000;
  const c = await leerConfig(sb, userId);
  if (!c.activo && !o.forzar) return { apagado: true, resumen: 'El piloto está apagado.' };
  if (c.lockHasta && c.lockHasta > Date.now()) return { corriendo: true, resumen: 'Ya hay una corrida en curso.' };
  c.lockHasta = Date.now() + maxMs + 15_000; await guardarConfig(sb, userId, c);
  const log = { nuevos: 0, terminados: 0, revisados: 0, ok: 0, rehechos: 0, paraTi: 0, animados: 0, errores: 0 };
  let usd = await gastado(sb, userId, c.desde);
  const reglasPorMarca = new Map<string, string[]>();
  const reglasDe = async (marca?: string) => {
    const k = marca ?? '';
    if (!reglasPorMarca.has(k)) { const r = await cargarReglas(sb, userId, marca); reglasPorMarca.set(k, [...r.marca, ...r.general].map((x) => x.texto)); }
    return reglasPorMarca.get(k)!;
  };
  const tiempo = () => Date.now() - t0 < maxMs;
  try {
    const { data: filas } = await sb.from('estudio_docs').select('id,data,updated_at').eq('user_id', userId).eq('col', 'proyectos').eq('deleted', false).order('updated_at', { ascending: false });
    for (const fila of filas ?? []) {
      if (!tiempo()) break;
      // Si alguien lo está editando en este momento, se deja para la siguiente vuelta.
      if (!o.forzar && Date.now() - (Number((fila.data as Doc)?.actualizado) || 0) < 10_000) continue;
      const p = fila.data as Doc; const pid = fila.id as string;
      const prod = refProducto(p);
      const enProduccion = !!p.produccion?.activo && c.activo;
      const MODELO_IMG = MODELOS_IMG[p.produccion?.modeloImg] ? String(p.produccion.modeloImg) : MODELO_DEF;
      const USD_IMG = MODELOS_IMG[MODELO_IMG].usd;
      const MAX_REFS = MODELOS_IMG[MODELO_IMG].maxRefs;
      // Presupuesto del video: lo que el piloto ya gastó en él desde que empezó a producirlo.
      let usdVideo = 0;
      const topeVideo = Number(p.produccion?.topeUsd) || Infinity;
      if (p.produccion?.desde) {
        const { data: ev } = await sb.from('estudio_eventos').select('usd').eq('user_id', userId).eq('proyecto', pid).eq('tipo', 'generada').in('origen', ['piloto', 'piloto_nueva']).gte('created_at', new Date(p.produccion.desde).toISOString());
        usdVideo = (ev ?? []).reduce((a, x) => a + (Number(x.usd) || 0), 0);
      }
      const cabe = () => usd + USD_IMG <= c.topeUsd && usdVideo + USD_IMG <= topeVideo;
      // a) Hojas de personaje: terminar las que se generan y, en producción, crear las que faltan.
      for (const per of (p.personajes ?? []) as Doc[]) {
        if (!tiempo()) break;
        try {
          const h = per.hoja;
          if (h?.estado === 'generando' && h.taskId && Date.now() - (h.inicio ?? 0) > 60_000) {
            const st = await herramienta(sb, userId, 'estado_tarea', { taskId: h.taskId }) as { state?: string; resultUrls?: string[]; failMsg?: string };
            if (st.state === 'success' && st.resultUrls?.[0]) {
              const a = await guardarDesdeUrl(sb, userId, st.resultUrls[0], 'image/png');
              // Hoja estilizada (Pixar/3D): revisar que no haya salido como foto de persona real.
              let qaHoja: Doc | null = null;
              if (esEstilizado(per.prompt_hoja) || esEstilizado(p.produccion?.estiloHoja || '')) {
                try {
                  const r = await revisarImagen({ imagenUrl: urlAsset(sb, a.id), descripcion: `Hoja de personaje (3 vistas) en ESTILO ANIMACIÓN 3D TIPO PIXAR, no foto. Crítico si parece fotografía de persona real, si las vistas son personas distintas o si hay manos o brazos de más. Personaje: ${per.descripcion || per.nombre || ''}`, prompt: per.prompt_hoja, marca: p.marca });
                  qaHoja = { estado: r.ok ? 'ok' : 'falla', problemas: r.problemas, notas: r.notas };
                } catch { qaHoja = null; }
              }
              const rehacer = qaHoja?.estado === 'falla' && (per.intentosHoja ?? 0) < 3;
              await mutarEscena(sb, userId, pid, per.id, (q) => { if (q.hoja?.taskId === h.taskId) Object.assign(q.hoja, { estado: rehacer ? 'error' : 'listo', assetId: a.id, kieUrl: st.resultUrls![0], kieAt: Date.now(), subido: false, qa: qaHoja, error: rehacer ? 'Revisor: ' + (qaHoja?.problemas ?? []).join('; ') : undefined }); }, 'personajes');
              per.hoja = { ...h, estado: rehacer ? 'error' : 'listo', assetId: a.id }; log.terminados++;
            } else if (st.state === 'fail') {
              const bloq = BLOQUEO.test(st.failMsg || '');
              await mutarEscena(sb, userId, pid, per.id, (q) => { if (q.hoja?.taskId === h.taskId) { Object.assign(q.hoja, { estado: 'error', error: st.failMsg || 'KIE no pudo generarlo' }); if (bloq) q.respaldo = (q.respaldo ?? 0) + 1; } }, 'personajes');
              per.hoja = { ...h, estado: 'error' }; if (bloq) per.respaldo = (per.respaldo ?? 0) + 1;
            }
          }
          if (enProduccion && (!per.hoja || per.hoja.estado === 'error') && per.prompt_hoja && cabe() && (per.intentosHoja ?? 0) < 3 + (per.respaldo ?? 0) && (per.respaldo ?? 0) < RESPALDOS.length) {
            const urls = ((per.refs ?? []) as string[]).map((id) => (p.refs ?? []).find((r: Doc) => r.id === id)).filter((r: Doc) => r?.assetId).map((r: Doc) => urlAsset(sb, r.assetId));
            const estilizado = esEstilizado(per.prompt_hoja) || esEstilizado(p.produccion.estiloHoja || '');
            const estilo = p.produccion.estiloHoja || (estilizado ? ESTILO_HOJA_3D : 'Photorealistic casting photo, real skin texture, no beauty filter');
            const prompt = estilizado
              ? `${estilo}. Character turnaround sheet of ONE animated character, three views side by side in one image: (1) straight-on face close-up, (2) three-quarter full body, (3) full profile. Plain light grey background, soft even light, identical outfit in all three, same stylized 3D animated look in all three views. ${per.prompt_hoja}. No text, no labels.`
              : `${estilo}. Character reference sheet, three views of the SAME person in one image side by side: (1) straight-on face close-up, (2) three-quarter full body, (3) full profile. Neutral light grey background, even 5600K studio light, identical wardrobe in all three. ${per.prompt_hoja}. No text, no labels.`;
            const tk = tareaImagen(MODELO_IMG, per.respaldo ? per.respaldo + 1 : 0, prompt, urls, '16:9', MAX_REFS);
            const t = await herramienta(sb, userId, 'crear_tarea', { model: tk.model, input: tk.input, _marca: p.marca, _proyecto: pid, _escena: per.id, _origen: 'piloto_nueva', _usd: tk.usd }) as { taskId: string };
            usd += tk.usd; usdVideo += tk.usd;
            await mutarEscena(sb, userId, pid, per.id, (q) => { q.hoja = { taskId: t.taskId, estado: 'generando', inicio: Date.now(), modelo: tk.model, usd: tk.usd, piloto: true }; q.intentosHoja = (q.intentosHoja ?? 0) + 1; }, 'personajes');
            per.hoja = { estado: 'generando' }; log.nuevos++;
          }
        } catch { log.errores++; }
      }
      const hojasListas = (e: Doc) => ((e.personajes ?? []) as string[]).every((id) => { const per = (p.personajes ?? []).find((y: Doc) => y.id === id); return !per || per.hoja?.estado === 'listo'; });
      for (const e of (p.escenas ?? []) as Doc[]) {
        if (!tiempo()) break;
        try {
          // 0) En producción: generar los cuadros que faltan (cuando sus personajes ya tienen hoja).
          if (enProduccion && (!e.frame || e.frame.estado === 'error') && e.prompt_imagen && hojasListas(e) && cabe() && (e.intentosNuevo ?? 0) < 3 + (e.respaldo ?? 0) && (e.respaldo ?? 0) <= RESPALDOS.length) {
            // Bloqueado una vez por el filtro: primero se suaviza el prompt (sin gasto de imagen).
            if (e.respaldo === 1 && !e.suavizado) {
              const personajes = ((e.personajes ?? []) as string[]).map((id) => (p.personajes ?? []).find((y: Doc) => y.id === id)).filter(Boolean).map((y: Doc) => ({ nombre: y.nombre, descripcion: y.descripcion }));
              const nuevo = await reescribirPrompt({ titulo: e.titulo, descripcion: e.descripcion, prompt: e.prompt_imagen, problemas: ['El filtro de contenido de Google bloqueó esta imagen. Reescribe la misma escena de forma neutral y familiar: ropa completa, sin piel descubierta, sin palabras de cuerpo, dolor, médico, hinchazón extrema ni edad infantil; adultos claramente adultos.'], personajes, formato: p.formato, reglas: await reglasDe(p.marca) });
              if (nuevo) {
                e.prompt_imagen = nuevo.prompt_imagen;
                await mutarEscena(sb, userId, pid, e.id, (q) => { q.promptAnterior = limpiarFix(q.prompt_imagen); q.prompt_imagen = nuevo.prompt_imagen; q.suavizado = true; q.notaPiloto = 'Prompt suavizado por bloqueo del filtro. ' + nuevo.nota; });
              }
            }
            const { prompt, urls } = armarFrame(sb, p, e);
            const tk = tareaImagen(MODELO_IMG, e.respaldo ?? 0, prompt, urls, '9:16', MAX_REFS);
            const t = await herramienta(sb, userId, 'crear_tarea', { model: tk.model, input: tk.input, _marca: p.marca, _proyecto: pid, _escena: e.id, _origen: 'piloto_nueva', _usd: tk.usd }) as { taskId: string };
            usd += tk.usd; usdVideo += tk.usd;
            await mutarEscena(sb, userId, pid, e.id, (q) => { q.frame = { taskId: t.taskId, estado: 'generando', inicio: Date.now(), modelo: tk.model, usd: tk.usd, piloto: true }; q.intentosNuevo = (q.intentosNuevo ?? 0) + 1; q.aprobadoFrame = false; });
            log.nuevos++; continue;
          }
          const f = e.frame; if (!f) continue;
          // 1) Terminar cuadros que se quedaron generando (el navegador estaba cerrado).
          if (f.estado === 'generando' && f.taskId && Date.now() - (f.inicio ?? 0) > 60_000 && !/video|seedance|kling|omni/i.test(f.modelo ?? '')) {
            const st = await herramienta(sb, userId, 'estado_tarea', { taskId: f.taskId }) as { state?: string; resultUrls?: string[]; failMsg?: string; creditsConsumed?: number };
            if (st.state === 'success' && st.resultUrls?.[0]) {
              const a = await guardarDesdeUrl(sb, userId, st.resultUrls[0], 'image/png');
              await mutarEscena(sb, userId, pid, e.id, (q) => { if (q.frame?.taskId === f.taskId) Object.assign(q.frame, { estado: 'listo', assetId: a.id, kieUrl: st.resultUrls![0], kieAt: Date.now(), subido: false, lastFrame: null, creditos: st.creditsConsumed ?? null, qa: null }); });
              e.frame = { ...f, estado: 'listo', assetId: a.id, qa: null };
              log.terminados++;
            } else if (st.state === 'fail') {
              const bloq = BLOQUEO.test(st.failMsg || '');
              await mutarEscena(sb, userId, pid, e.id, (q) => { if (q.frame?.taskId === f.taskId) { Object.assign(q.frame, { estado: 'error', error: (bloq && (q.respaldo ?? 0) < RESPALDOS.length ? 'Bloqueado por el filtro; reintentando ' + (RESPALDOS[q.respaldo ?? 0].modelo === 'suave' ? 'con el prompt suavizado' : 'con ' + RESPALDOS[q.respaldo ?? 0].modelo.split(/[/-]/)[0]) + '. ' : '') + (st.failMsg || 'KIE no pudo generarlo') }); if (bloq) q.respaldo = (q.respaldo ?? 0) + 1; } });
              continue;
            } else continue;
          }
          const fr = e.frame;
          // Revisar y rehacer solo en videos que pusiste a producir (los viejos no gastan nada).
          if (!p.produccion?.activo) continue;
          // 2) Revisar los que no tienen QA (o se quedaron "revisando").
          if (fr.estado === 'listo' && fr.assetId && (!fr.qa || (fr.qa.estado === 'revisando' && Date.now() - (fr.kieAt ?? 0) > 180_000))) {
            const hoja = ((e.personajes ?? []) as string[]).map((id) => (p.personajes ?? []).find((y: Doc) => y.id === id)?.hoja).find((h: Doc) => h?.assetId);
            const r = await herramienta(sb, userId, 'revisar_imagen', {
              proyecto: pid, escena: e.id, intento: e.qaIntentos ?? 0, assetId: fr.assetId, hojaId: hoja?.assetId ?? null,
              productoId: prod && muestraProducto(p, e) ? prod.assetId : null, marca: p.marca,
              descripcion: `${e.titulo || ''} — ${e.descripcion || ''}`, prompt: limpiarFix(e.prompt_imagen),
            }) as { ok: boolean; problemas: string[]; correccion: string; notas?: string[] };
            const intento = e.qaIntentos ?? 0;
            await mutarEscena(sb, userId, pid, e.id, (q) => { if (q.frame?.assetId === fr.assetId) q.frame.qa = { estado: r.ok ? 'ok' : 'falla', problemas: r.problemas ?? [], notas: r.notas ?? [], intento, correccion: r.correccion ?? '', piloto: true }; if (r.ok) { q.qaIntentos = 0; q.aprobadoFrame = true; q.aprobadoAuto = true; } });
            if (r.ok) e.aprobadoFrame = true;
            fr.qa = { estado: r.ok ? 'ok' : 'falla', problemas: r.problemas ?? [], correccion: r.correccion ?? '' };
            log.revisados++; if (r.ok) log.ok++;
          }
          // 3) Rehacer los que fallaron, dentro del tope.
          if (fr.qa?.estado === 'falla' && fr.assetId && !e.aprobadoFrame) {
            if ((e.qaIntentos ?? 0) >= MAX_INTENTOS) { log.paraTi++; continue; }
            if (!c.activo || !cabe()) continue;
            const personajes = ((e.personajes ?? []) as string[]).map((id) => (p.personajes ?? []).find((y: Doc) => y.id === id)).filter(Boolean).map((y: Doc) => ({ nombre: y.nombre, descripcion: y.descripcion }));
            const nuevo = await reescribirPrompt({ titulo: e.titulo, descripcion: e.descripcion, prompt: e.prompt_imagen, problemas: fr.qa.problemas ?? [], correccion: fr.qa.correccion, personajes, formato: p.formato, reglas: await reglasDe(p.marca) });
            if (!nuevo) { log.errores++; continue; }
            const e2 = { ...e, prompt_imagen: nuevo.prompt_imagen, producto: nuevo.producto };
            const { prompt, urls } = armarFrame(sb, p, e2);
            const tk = tareaImagen(MODELO_IMG, Math.min(e.respaldo ?? 0, RESPALDOS.length), prompt, urls, '9:16', MAX_REFS);
            const t = await herramienta(sb, userId, 'crear_tarea', { model: tk.model, input: tk.input, _marca: p.marca, _proyecto: pid, _escena: e.id, _origen: 'piloto', _usd: tk.usd }) as { taskId: string };
            usd += tk.usd; usdVideo += tk.usd;
            await mutarEscena(sb, userId, pid, e.id, (q) => {
              if (q.frame?.assetId) q.historial = [{ assetId: q.frame.assetId, kieUrl: q.frame.kieUrl, kieAt: q.frame.kieAt, subido: q.frame.subido, fecha: Date.now() }, ...(q.historial ?? [])].slice(0, 6);
              q.promptAnterior = limpiarFix(q.prompt_imagen);
              q.prompt_imagen = nuevo.prompt_imagen; q.producto = nuevo.producto;
              q.qaIntentos = (q.qaIntentos ?? 0) + 1;
              q.notaPiloto = nuevo.nota;
              q.frame = { taskId: t.taskId, estado: 'generando', inicio: Date.now(), modelo: tk.model, usd: tk.usd, piloto: true };
              q.aprobadoFrame = false;
            });
            log.rehechos++;
          }
          // 4) Cuadro aprobado: escribir el prompt de animación mirando la imagen final.
          if (e.aprobadoFrame && e.frame?.estado === 'listo' && e.frame.assetId && e.promptVideoDe !== e.frame.assetId) {
            const i = (p.escenas as Doc[]).findIndex((y) => y.id === e.id);
            const b = ((p.guion?.beats ?? []) as Doc[]).find((x) => x.id === e.beat_id) ?? {};
            const sig = (p.escenas as Doc[])[i + 1];
            const pv = await escribirPromptVideo({ imagenUrl: urlAsset(sb, e.frame.assetId), titulo: e.titulo, descripcion: e.descripcion, vo: b.vo, texto: b.texto, dur: e.dur, emocion: e.emocion, formato: p.formato, siguiente: sig ? `${sig.titulo} — ${sig.descripcion ?? ''}` : '', producto: muestraProducto(p, e) });
            if (pv) {
              const asset = e.frame.assetId;
              await mutarEscena(sb, userId, pid, e.id, (q) => { if (q.frame?.assetId !== asset) return; if (q.prompt_video && !q.promptVideoDe) q.promptVideoAnterior = q.prompt_video; q.prompt_video = pv.prompt; q.promptVideoDe = asset; });
              log.animados++;
            }
          }
        } catch { log.errores++; }
      }
      // ¿Terminó la producción de este storyboard? (todo bien o esperando a Eduardo)
      if (p.produccion?.activo && !p.produccion.terminado) {
        const { data: fresco } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'proyectos').eq('id', pid).maybeSingle();
        const esc = ((fresco?.data as Doc)?.escenas ?? []) as Doc[];
        const listo = esc.length > 0 && esc.every((e) => (e.aprobadoFrame && e.promptVideoDe === e.frame?.assetId) || (e.frame?.qa?.estado === 'falla' && (e.qaIntentos ?? 0) >= MAX_INTENTOS && !e.aprobadoFrame));
        const sinPresupuesto = !cabe();
        if ((listo || sinPresupuesto) && fresco) { const d = fresco.data as Doc; d.produccion = { ...d.produccion, terminado: true, fin: Date.now(), sinPresupuesto: !listo && sinPresupuesto }; await sb.from('estudio_docs').update({ data: d, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('col', 'proyectos').eq('id', pid); }
      }
    }
  } finally {
    const resumen = `Mandé ${log.nuevos} nuevas, terminé ${log.terminados}, revisé ${log.revisados} (${log.ok} bien), rehice ${log.rehechos}, escribí ${log.animados} prompts de animación, ${log.paraTi} esperan tu ojo. Gastado $${usd.toFixed(2)} de $${c.topeUsd}.`;
    const c2 = await leerConfig(sb, userId);
    await guardarConfig(sb, userId, { ...c2, lockHasta: 0, ultimaCorrida: Date.now(), ultimoResumen: resumen });
  }
  return { ...log, gastado: Math.round(usd * 100) / 100, tope: c.topeUsd, activo: c.activo };
}

/** ¿Queda trabajo para la siguiente vuelta? (algo generando, sin revisar o por producir) */
export async function hayTrabajo(sb: SupabaseClient, userId: string): Promise<boolean> {
  const c = await leerConfig(sb, userId);
  if (!c.activo) return false;
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'proyectos').eq('deleted', false);
  for (const r of data ?? []) {
    const p = r.data as Doc;
    for (const x of [...((p?.escenas ?? []) as Doc[]).map((e) => e.frame), ...((p?.personajes ?? []) as Doc[]).map((y) => y.hoja)]) if (x?.estado === 'generando' && x.taskId) return true;
    if (p?.produccion?.activo && !p.produccion.terminado) return true;
  }
  return false;
}

export async function tokenPiloto(sb: SupabaseClient, userId: string): Promise<string> {
  const c = await leerConfig(sb, userId);
  if (c.token) return c.token;
  c.token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
  await guardarConfig(sb, userId, c);
  return c.token;
}

/** URL de este mismo despliegue para encadenar la siguiente vuelta. */
export function urlPropia(): string | null {
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return null;
}

/** Lanza (sin esperar) una corrida del trabajador en el servidor. */
export async function dispararPiloto(sb: SupabaseClient, userId: string, cadena = false): Promise<boolean> {
  const base = urlPropia(); if (!base) return false;
  const t = await tokenPiloto(sb, userId);
  const headers: Record<string, string> = {};
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  try {
    const r = await fetch(`${base}/api/estudio/piloto/run?u=${userId}&t=${t}${cadena ? '&c=1' : ''}`, { method: 'POST', headers, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    return r.ok;
  } catch { return false; }
}
