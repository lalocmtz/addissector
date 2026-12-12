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
import { agregarSuelta, catValida, registrarEvento, reglasVigentes, type ReglaVigente } from './aprendizaje';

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

export interface Reglas { general: ReglaVigente[]; marca: ReglaVigente[] }

/** Reglas que entran al prompt: libro consolidado + sueltas nuevas (marca y generales). */
export async function cargarReglas(sb: SupabaseClient, userId: string, marca?: string): Promise<Reglas> {
  const [general, deMarca] = await Promise.all([reglasVigentes(sb, userId, 'general'), marca ? reglasVigentes(sb, userId, marca) : Promise.resolve([])]);
  return { general, marca: deMarca };
}

const LIMITE_PROMPT = 4800;
const PIDE_PRODUCTO = /bottle|product|dropper|pipette|frasco|gotero|jar|cream|tube|package|label/i;
// Frases que NIEGAN el producto ("No bottles, products or packaging anywhere") no cuentan
// como pedirlo: antes hacían que se adjuntara la foto del frasco y salía igual.
const NEGACION = /\b(?:no|not|never|without|nothing|sin|nada de|ningún|ninguna|nunca|remove|quita[r]?|elimina[r]?)\b[^.;:\n]*/gi;
export function pideProducto(texto: string): boolean {
  const limpio = String(texto || '').replace(/\s*FIX: [\s\S]*$/, '').replace(NEGACION, ' ');
  return PIDE_PRODUCTO.test(limpio);
}

export function compilarPrompt(prompt: string, o: { modelo: string; marca?: string; reglas?: Reglas }): string {
  if (!prompt) return prompt;
  let p = prompt;
  for (const [re, x] of REEMPLAZOS) p = p.replace(re, x);
  for (const [re, x] of SUAVIZAR) p = p.replace(re, x);
  // Nombrar lo que no debe salir hace que el modelo lo dibuje: fuera las frases que niegan el producto.
  p = p.replace(/(^|[.!?]\s+)(?:no|never|without|avoid)\b[^.!?]*\b(?:bottles?|products?|packag\w*|droppers?|labels?|jars?)\b[^.!?]*[.!?]/gi, '$1');
  p = p.replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ');

  const esVideo = /video|seedance|kling|veo|omni|wan|hailuo/i.test(o.modelo) && !/nano-banana|image|imagen/i.test(o.modelo);
  const esHoja = /character (?:reference|turnaround) sheet/i.test(p);
  const salud = MARCAS_SALUD.test(o.marca ?? '') || /swollen|puffy|bloat|hinch|inflam/i.test(p);
  const extra: string[] = [];

  extra.push('HARD RULES: the image is a real-world scene, NOT a screenshot: no phone frame, no camera app interface, no record button, no status bar, no on-screen captions, no watermark, no added text or logos.');
  if (salud) extra.push('HEALTH SAFETY: puffiness or swelling may be clearly visible when the shot is about it, but it must look natural and harmless; skin marks stay faint; never a wound, bite, rash, bruise, blood or medical injury.');
  const estilizado = esEstilizado(p);
  if (esHoja) extra.push(estilizado
    ? 'CASTING: this character must instantly read as the target customer of the ad: slightly exaggerate their defining traits (for example a puffier face or rounder belly when the ad is about swelling) while staying in the SAME stylized 3D animated look in all three views, likable. It must look like an animated film character, never a photo of a real person. Plain sheet, no phone, no device.'
    : 'CASTING: this person must instantly read as the target customer of the ad: slightly exaggerate their defining traits (for example a puffier face or rounder belly when the ad is about swelling) while staying realistic, natural and likable. Plain studio sheet, no phone, no device.');
  extra.push('ANATOMY: every person has exactly two arms and two hands; each hand does one thing and is attached to a visible arm; never a third hand or extra fingers.');
  if (esVideo) extra.push('Keep anatomy natural (hands, fingers, faces); no morphing; no phone or screen interface appears.');
  // Reglas aprendidas: primero las de la marca, luego las generales; las de
  // producto solo si la toma lo muestra. Entran completas hasta el límite.
  const conProducto = pideProducto(p);
  const candidatas = [...(o.reglas?.marca ?? []), ...(o.reglas?.general ?? [])].filter((r) => r.categoria !== 'producto' || conProducto);
  const base = `${p.trim()}\n\n${extra.join('\n')}`;
  let libres = LIMITE_PROMPT - base.length - 20;
  const usadas: string[] = [];
  for (const r of candidatas) {
    if (usadas.includes(r.texto)) continue;
    if (r.texto.length + 1 > libres) continue;
    usadas.push(r.texto); libres -= r.texto.length + 1;
  }
  return (usadas.length ? `${base}\nLEARNED RULES: ${usadas.join(' ')}` : base).slice(0, LIMITE_PROMPT);
}

/** El prompt pide un estilo animado o ilustrado (no foto). */
export function esEstilizado(t: string): boolean {
  return /pixar|3d anima|animated|animation style|cartoon|stylized|stylised|claymation|anime|disney|cg render/i.test(t || '') && !/photorealistic|photo-realistic|real photo/i.test((t || '').slice(0, 120));
}

// ---------------------------------------------------------------------------
// Control de calidad visual
// ---------------------------------------------------------------------------

export interface RevisionImagen { ok: boolean; problemas: string[]; categorias: string[]; correccion: string; notas: string[]; notasCategorias: string[] }

const QA = `Eres el control de calidad de un estudio de anuncios para Meta y TikTok. Revisas UNA imagen generada con IA antes de que se anime. Regenerar cuesta dinero: solo pides rehacerla si el error es CRÍTICO. Lo demás lo anotas como menor y la imagen se aprueba.

CRÍTICO (se rehace):
- Producto mal usado o peligroso: frasco volcado, tirado, derramando, abierto mal, o el gotero cerca de ojos, nariz u oídos.
- Personaje equivocado: otra persona distinta a la de la hoja (otro sexo, otra edad, otra complexión muy distinta), o un esqueleto/criatura cuando la toma pide a la persona.
- El producto aparece dominando el cuadro en una toma que pide que no esté.
- El frasco se ve PEGADO: recorte de estudio que no comparte la luz, la temperatura de color, la sombra ni los reflejos de la escena, flota delante de la cámara o tiene un tamaño irreal.
- Falta lo esencial de la toma: la acción o el sujeto principal no se ve, o se ve otra escena.
- Teléfono enmarcando la imagen, interfaz de cámara, barra de estado, subtítulos o marcas de agua añadidos.
- Anatomía rota evidente (dedos de más, cara deforme) en el sujeto principal.
- MANOS Y EXTREMIDADES: cuenta las manos y brazos visibles de CADA persona antes de responder. Más de 2 manos o 2 brazos por persona, una mano que no sale de un brazo, o una mano sosteniendo algo mientras "las dos manos" hacen otra cosa = CRÍTICO, aunque el resto esté perfecto.
- ESTILO EQUIVOCADO: el prompt o la hoja piden animación 3D tipo Pixar / ilustración y la imagen es una foto de persona real (o al revés). También si la hoja del personaje está en otro estilo que el pedido.
- Algo que parezca herida, sangre o enfermedad grave, o una imagen engañosa (resultado médico falso).

MENOR (solo nota, se aprueba):
- Texto chico de la etiqueta con letras raras (se arregla en posproducción, no regenerando), iconos de la etiqueta distintos.
- Diferencias leves con la hoja: tono de piel un poco distinto, pelo, ropa de otro color, complexión algo distinta, ojos.
- TOMAS DE RESULTADO (semana 4 en adelante, "después", el evento final de una transformación): que el personaje se vea MENOS hinchado que su hoja (cara más definida, panza plana, ropa que cierra) es lo CORRECTO, no es error. Lo crítico ahí es lo contrario: que se vea igual de inflado que al inicio, que la panza parezca de embarazo, o que sea otra persona o quede delgadísimo.
- Encuadre, ángulo, expresión, luz, fondo, extras en segundo plano (el tipo de render, foto vs animación, NO es menor).
- La hinchazón o el cambio se nota menos de lo ideal pero se entiende.

Responde SOLO JSON: {"manos": "conteo por persona, p.ej. 'mujer: 2 manos, 2 brazos'", "estilo": "foto | animacion3d | ilustracion", "problemas": ["en español, corto"], "gravedades": ["critico" | "menor", uno por problema], "categorias": ["una por problema: producto | personaje | anatomia | telefono_texto | accion | lesion | escena | estilo | otro"], "correccion": "instrucción en INGLÉS para corregir el prompt SOLO de lo crítico, vacía si no hay crítico"}`;

export async function revisarImagen(o: { imagenUrl: string; descripcion: string; prompt: string; hojaUrl?: string | null; productoUrl?: string | null; marca?: string; reglas?: string[] }): Promise<RevisionImagen> {
  const contenido: Anthropic.Messages.ContentBlockParam[] = [
    { type: 'image', source: { type: 'url', url: o.imagenUrl } },
  ];
  if (o.hojaUrl) contenido.push({ type: 'text', text: 'Hoja del personaje (referencia de cara):' }, { type: 'image', source: { type: 'url', url: o.hojaUrl } });
  if (o.productoUrl) contenido.push({ type: 'text', text: 'Foto REAL del producto (solo define su diseño, no su luz): si aparece en la imagen debe ser idéntico (forma, etiqueta, tapa, gotero), verse completo, integrado a la luz y sombras de la escena (no pegado), y usarse bien (gotero: frasco vertical, gotas con la pipeta). Falla si no aparece cuando la toma lo pide, si está inventado o mal usado.' }, { type: 'image', source: { type: 'url', url: o.productoUrl } });
  contenido.push({ type: 'text', text: `Marca: ${o.marca ?? '—'}\nLo que debe verse (toma): ${o.descripcion || '—'}\nPrompt usado: ${o.prompt.slice(0, 1500)}${o.reglas?.length ? `\nReglas aprendidas que la imagen también debe cumplir (falla si rompe alguna):\n${o.reglas.slice(0, 40).map((r) => '- ' + r).join('\n')}` : ''}` });
  const msg = await anthropic().messages.create({ model: MODEL, max_tokens: 600, system: QA, messages: [{ role: 'user', content: contenido }] });
  const texto = msg.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
  const m = texto.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : texto) as { problemas?: string[]; gravedades?: string[]; categorias?: string[]; correccion?: string };
    const todos = (Array.isArray(j.problemas) ? j.problemas : []).slice(0, 6).map((p, i) => ({ p: String(p), g: Array.isArray(j.gravedades) && /cr[ií]tic/i.test(String(j.gravedades[i])) ? 'critico' : 'menor', c: catValida(Array.isArray(j.categorias) ? j.categorias[i] : 'otro') }));
    const crit = todos.filter((x) => x.g === 'critico');
    const men = todos.filter((x) => x.g !== 'critico');
    return { ok: crit.length === 0, problemas: crit.map((x) => x.p), categorias: crit.map((x) => x.c), correccion: crit.length ? String(j.correccion ?? '') : '', notas: men.map((x) => x.p), notasCategorias: men.map((x) => x.c) };
  } catch {
    return { ok: true, problemas: [], categorias: [], correccion: '', notas: [], notasCategorias: [] };
  }
}

// ---------------------------------------------------------------------------
// Memoria de correcciones
// ---------------------------------------------------------------------------

export async function aprenderRegla(sb: SupabaseClient, userId: string, o: { marca?: string; mensaje: string; escena?: string; proyecto?: string; escenaId?: string }): Promise<{ regla: string | null; alcance: string | null; pendientes: number }> {
  await registrarEvento(sb, userId, { marca: o.marca, proyecto: o.proyecto, escena: o.escenaId, tipo: 'correccion_manual', origen: 'eduardo', detalle: o.mensaje });
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 300,
    system: `Eduardo corrige un cuadro de un anuncio generado con IA. Decide si su corrección revela una REGLA GENERAL que debe aplicarse a todas las imágenes futuras (por ejemplo "nunca mostrar la interfaz del teléfono", "el frasco siempre con la etiqueta de frente"), o si es solo un ajuste de esta toma. Responde SOLO JSON: {"general": true|false, "alcance": "general"|"marca", "categoria": "producto|personaje|anatomia|telefono_texto|accion|lesion|escena|estilo|otro", "regla": "la regla en INGLÉS, imperativa, una frase"}. "marca" si solo aplica a esta marca/producto.`,
    messages: [{ role: 'user', content: `Marca: ${o.marca ?? '—'}\nToma: ${o.escena ?? '—'}\nCorrección: ${o.mensaje}` }],
  });
  const texto = msg.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
  let j: { general?: boolean; alcance?: string; categoria?: string; regla?: string } = {};
  try { j = JSON.parse((texto.match(/\{[\s\S]*\}/) ?? [texto])[0]); } catch { return { regla: null, alcance: null, pendientes: 0 }; }
  if (!j.general || !j.regla) return { regla: null, alcance: null, pendientes: 0 };
  const id = j.alcance === 'marca' && o.marca ? o.marca : 'general';
  const categoria = catValida(j.categoria);
  const r = await agregarSuelta(sb, userId, id, { texto: j.regla, fecha: Date.now(), origen: o.mensaje.slice(0, 200), categoria, fuente: 'eduardo' });
  if (r.agregada) await registrarEvento(sb, userId, { marca: o.marca, proyecto: o.proyecto, escena: o.escenaId, tipo: 'regla', origen: 'eduardo', categoria, detalle: j.regla });
  return { regla: j.regla, alcance: id, pendientes: r.pendientes };
}
