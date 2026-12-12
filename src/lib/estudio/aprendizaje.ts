// =============================================================================
// Estudio — el cerebro que aprende solo.
//
//   1. Bitácora: cada imagen generada, revisada o corregida deja un evento en
//      estudio_eventos (proyecto, toma, categoría del error, USD).
//   2. El revisor enseña: cuando el control de calidad encuentra un error, un
//      juez que no hizo la imagen decide si es repetible y lo vuelve regla.
//   3. Libro de reglas: un editor consolida las reglas sueltas en un libro corto
//      por categoría, ordenado por cuántas veces evitaron un error. Ese libro es
//      lo que reciben el compilador de prompts y los agentes.
//   4. Biblioteca de ganadores: Gemini desarma cada anuncio ganador toma por
//      toma y un agente mantiene los patrones que se repiten entre ganadores.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import type Anthropic from '@anthropic-ai/sdk';
import { anthropic, MODEL } from '@/lib/ai';
import { geminiGenerateJson, getGeminiKey, mediaPart, deleteGeminiFile, type GeminiPart } from '@/lib/gemini';

export const CATEGORIAS = ['producto', 'personaje', 'anatomia', 'telefono_texto', 'accion', 'lesion', 'escena', 'estilo', 'guion', 'otro'] as const;
export type Categoria = (typeof CATEGORIAS)[number];
export const catValida = (c: unknown): Categoria => (CATEGORIAS as readonly string[]).includes(String(c)) ? (String(c) as Categoria) : 'otro';

export type TipoEvento = 'qa_nota' | 'generada' | 'qa_ok' | 'qa_falla' | 'regla' | 'correccion_manual' | 'consolidacion';

export interface Evento {
  marca?: string | null; proyecto?: string | null; escena?: string | null;
  tipo: TipoEvento; origen?: string | null; categoria?: string | null; detalle?: string | null; usd?: number | null;
}

/** Nunca rompe el flujo principal: si la bitácora falla, se sigue. */
export async function registrarEvento(sb: SupabaseClient, userId: string, ev: Evento): Promise<void> {
  try {
    await sb.from('estudio_eventos').insert({
      user_id: userId, marca: ev.marca ?? null, proyecto: ev.proyecto ?? null, escena: ev.escena ?? null,
      tipo: ev.tipo, origen: ev.origen ?? null, categoria: ev.categoria ?? null,
      detalle: ev.detalle ? String(ev.detalle).slice(0, 2000) : null, usd: ev.usd ?? null,
    });
  } catch { /* la bitácora no bloquea */ }
}

const texto = (m: Anthropic.Messages.Message) => m.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
function json<T>(t: string): T | null {
  const m = t.match(/\{[\s\S]*\}/);
  try { return JSON.parse(m ? m[0] : t) as T; } catch { return null; }
}

// ---------------------------------------------------------------------------
// Reglas sueltas y libro consolidado
// ---------------------------------------------------------------------------

export interface ReglaSuelta { texto: string; fecha: number; origen: string; categoria?: string; fuente?: 'eduardo' | 'revisor' | 'doctrina' }
export interface ReglaLibro { id: string; categoria: Categoria; texto: string; hits: number; fuentes: string[] }
export interface Libro { version: number; fecha: number; reglas: ReglaLibro[]; resumen?: string; historial?: Array<{ version: number; fecha: number; reglas: ReglaLibro[] }> }

const MAX_SUELTAS = 200;

export async function leerSueltas(sb: SupabaseClient, userId: string, id: string): Promise<ReglaSuelta[]> {
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'reglas').eq('id', id).maybeSingle();
  return ((data?.data as { reglas?: ReglaSuelta[] } | undefined)?.reglas ?? []);
}

export async function leerLibro(sb: SupabaseClient, userId: string, id: string): Promise<Libro | null> {
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'libro').eq('id', id).eq('deleted', false).maybeSingle();
  const l = data?.data as Libro | undefined;
  return l && Array.isArray(l.reglas) ? l : null;
}

/** Agrega una regla suelta si no está repetida. Devuelve cuántas hay sin consolidar. */
export async function agregarSuelta(sb: SupabaseClient, userId: string, id: string, r: ReglaSuelta): Promise<{ agregada: boolean; pendientes: number }> {
  const reglas = await leerSueltas(sb, userId, id);
  const ya = reglas.some((x) => x.texto.trim().toLowerCase() === r.texto.trim().toLowerCase());
  if (!ya) {
    reglas.push(r);
    await sb.from('estudio_docs').upsert({ user_id: userId, col: 'reglas', id, data: { reglas: reglas.slice(-MAX_SUELTAS) }, deleted: false, updated_at: new Date().toISOString() });
  }
  const libro = await leerLibro(sb, userId, id);
  const pendientes = reglas.filter((x) => !libro || (x.fecha || 0) > libro.fecha).length;
  return { agregada: !ya, pendientes };
}

/**
 * Lo que entra a cada prompt: el libro completo (si existe) más las reglas
 * sueltas que llegaron después de la última consolidación.
 */
export interface ReglaVigente { texto: string; categoria: Categoria }
export async function reglasVigentes(sb: SupabaseClient, userId: string, id: string): Promise<ReglaVigente[]> {
  const [libro, sueltas] = await Promise.all([leerLibro(sb, userId, id), leerSueltas(sb, userId, id)]);
  const suelta = (r: ReglaSuelta): ReglaVigente => ({ texto: r.texto, categoria: catValida(r.categoria) });
  if (!libro) return sueltas.slice(-25).map(suelta);
  const nuevas = sueltas.filter((r) => (r.fecha || 0) > libro.fecha).map(suelta);
  return [...nuevas, ...libro.reglas.map((r) => ({ texto: r.texto, categoria: r.categoria }))];
}

// ---------------------------------------------------------------------------
// El juez: ¿el error que encontró el revisor se va a repetir?
// ---------------------------------------------------------------------------

const JUEZ = `Eres el juez imparcial de un estudio de anuncios con IA. No hiciste la imagen. El control de calidad encontró problemas en un cuadro. Decide si alguno revela un ERROR REPETIBLE: algo que el modelo de imagen va a volver a hacer en otros anuncios si no se lo prohibimos en el prompt (ej. dibuja dos frascos, inclina el gotero, cambia la cara del personaje, pone texto). Un detalle propio de esta toma (ej. "la mujer debería sonreír más") NO es regla.

Si es repetible, escribe UNA regla preventiva para el prompt de imagen: en INGLÉS, imperativa, una frase, concreta y verificable a simple vista. Di si aplica a todas las marcas ("general") o solo a esta marca/producto ("marca").

Categorías: producto, personaje, anatomia, telefono_texto, accion, lesion, escena, estilo, otro.

Responde SOLO JSON: {"repetible": true|false, "alcance": "general"|"marca", "categoria": "...", "regla": "..."}`;

export async function aprenderDeRevisor(sb: SupabaseClient, userId: string, o: { marca?: string; proyecto?: string; escena?: string; problemas: string[]; correccion: string; descripcion: string; reglasActuales: string[] }): Promise<{ regla: string | null; alcance: string | null; categoria: string; pendientes: number }> {
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 300, system: JUEZ,
    messages: [{ role: 'user', content: `Marca: ${o.marca ?? '—'}\nToma: ${o.descripcion}\nProblemas: ${o.problemas.join('; ')}\nCorrección propuesta: ${o.correccion}\nReglas que YA existen (no repitas una que ya cubra esto):\n${o.reglasActuales.slice(0, 60).map((r) => '- ' + r).join('\n') || '(ninguna)'}` }],
  });
  const j = json<{ repetible?: boolean; alcance?: string; categoria?: string; regla?: string }>(texto(msg)) ?? {};
  const categoria = catValida(j.categoria);
  if (!j.repetible || !j.regla) return { regla: null, alcance: null, categoria, pendientes: 0 };
  const id = j.alcance === 'marca' && o.marca ? o.marca : 'general';
  const r = await agregarSuelta(sb, userId, id, { texto: j.regla, fecha: Date.now(), origen: `Revisor: ${o.problemas.join('; ')}`.slice(0, 200), categoria, fuente: 'revisor' });
  if (r.agregada) await registrarEvento(sb, userId, { marca: o.marca, proyecto: o.proyecto, escena: o.escena, tipo: 'regla', origen: 'revisor', categoria, detalle: j.regla });
  return { regla: r.agregada ? j.regla : null, alcance: id, categoria, pendientes: r.pendientes };
}

// ---------------------------------------------------------------------------
// El editor del cerebro: consolida reglas sueltas en el libro
// ---------------------------------------------------------------------------

const EDITOR = `Eres el editor del cerebro de un estudio de anuncios con IA. Recibes el libro de reglas actual, reglas sueltas nuevas (de Eduardo, del revisor o de la doctrina) y cuántas veces falló cada categoría. Reescribe UN libro de reglas para el prompt de imagen:
- En INGLÉS, imperativas, una frase cada una, concretas y verificables a simple vista.
- Fusiona las repetidas o parecidas en una sola más clara; conserva el detalle que la hace útil.
- Si dos se contradicen, gana la de Eduardo; luego la más reciente.
- Ordena por importancia: primero las categorías que más fallan.
- Máximo 25 reglas. Si sobran, retira las más vagas o las que ya cubre otra.
- No inventes reglas nuevas que nadie pidió. No metas reglas de guion ni de estrategia: solo lo que se ve en la imagen.
- "hits": suma los hits de las reglas que fusionaste (las sueltas valen 1).
- "fuentes": de dónde vino ("eduardo", "revisor", "doctrina").

Responde SOLO JSON: {"reglas":[{"categoria":"producto|personaje|anatomia|telefono_texto|accion|lesion|escena|estilo|otro","texto":"...","hits":1,"fuentes":["..."]}],"resumen":"qué fusionaste, retiraste o cambiaste, en español, 1-3 frases"}`;

export async function consolidar(sb: SupabaseClient, userId: string, id: string): Promise<Libro> {
  const [libro, sueltas] = await Promise.all([leerLibro(sb, userId, id), leerSueltas(sb, userId, id)]);
  const nuevas = libro ? sueltas.filter((r) => (r.fecha || 0) > libro.fecha) : sueltas;
  let q = sb.from('estudio_eventos').select('categoria').eq('user_id', userId).eq('tipo', 'qa_falla');
  if (id !== 'general') q = q.eq('marca', id);
  const { data: fallas } = await q.limit(5000);
  const conteo: Record<string, number> = {};
  for (const f of fallas ?? []) conteo[f.categoria ?? 'otro'] = (conteo[f.categoria ?? 'otro'] ?? 0) + 1;

  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 4000, system: EDITOR,
    messages: [{ role: 'user', content: `Alcance: ${id === 'general' ? 'todas las marcas' : 'marca ' + id}\n\nLIBRO ACTUAL:\n${JSON.stringify(libro?.reglas ?? [])}\n\nREGLAS SUELTAS NUEVAS:\n${JSON.stringify(nuevas.map((r) => ({ texto: r.texto, origen: r.origen, fuente: r.fuente ?? (/doctrina/i.test(r.origen) ? 'doctrina' : /revisor|alerta/i.test(r.origen) ? 'revisor' : 'eduardo'), categoria: r.categoria })))}\n\nFALLAS POR CATEGORÍA (bitácora):\n${JSON.stringify(conteo)}` }],
  });
  const j = json<{ reglas?: Array<Partial<ReglaLibro>>; resumen?: string }>(texto(msg));
  if (!j || !Array.isArray(j.reglas) || !j.reglas.length) throw new Error('El editor no devolvió un libro válido');
  const reglas: ReglaLibro[] = j.reglas.slice(0, 30).filter((r) => r.texto).map((r, i) => ({
    id: `r${i + 1}`, categoria: catValida(r.categoria), texto: String(r.texto).trim(), hits: Math.max(1, Number(r.hits) || 1), fuentes: Array.isArray(r.fuentes) ? r.fuentes.map(String).slice(0, 3) : [],
  }));
  const historial = [...(libro ? [{ version: libro.version, fecha: libro.fecha, reglas: libro.reglas }] : []), ...(libro?.historial ?? [])].slice(0, 8);
  const nuevo: Libro = { version: (libro?.version ?? 0) + 1, fecha: Date.now(), reglas, resumen: String(j.resumen ?? ''), historial };
  await sb.from('estudio_docs').upsert({ user_id: userId, col: 'libro', id, data: nuevo, deleted: false, updated_at: new Date().toISOString() });
  await registrarEvento(sb, userId, { marca: id === 'general' ? null : id, tipo: 'consolidacion', detalle: `v${nuevo.version}: ${nuevo.resumen}` });
  return nuevo;
}

/** Regresa el libro a una versión anterior (la actual pasa al historial). */
export async function restaurarLibro(sb: SupabaseClient, userId: string, id: string, version: number): Promise<Libro | null> {
  const libro = await leerLibro(sb, userId, id);
  const v = libro?.historial?.find((h) => h.version === version);
  if (!libro || !v) return null;
  const nuevo: Libro = { version: libro.version + 1, fecha: Date.now(), reglas: v.reglas, resumen: `Regresé a la versión ${version}.`, historial: [{ version: libro.version, fecha: libro.fecha, reglas: libro.reglas }, ...(libro.historial ?? [])].slice(0, 8) };
  await sb.from('estudio_docs').upsert({ user_id: userId, col: 'libro', id, data: nuevo, deleted: false, updated_at: new Date().toISOString() });
  return nuevo;
}

// ---------------------------------------------------------------------------
// Métricas
// ---------------------------------------------------------------------------

export interface MetricaVideo { proyecto: string; generadas: number; corregidas: number; fallasQa: number; manuales: number; usd: number; usdCorreccion: number; tasa: number; primera: string }

export async function metricas(sb: SupabaseClient, userId: string, marca?: string) {
  let q = sb.from('estudio_eventos').select('proyecto,escena,tipo,origen,categoria,usd,created_at').eq('user_id', userId).order('created_at', { ascending: true }).limit(20000);
  if (marca) q = q.eq('marca', marca);
  const { data } = await q;
  const porVideo = new Map<string, MetricaVideo>();
  const errores: Record<string, number> = {};
  for (const e of data ?? []) {
    if (e.tipo === 'qa_falla') errores[e.categoria ?? 'otro'] = (errores[e.categoria ?? 'otro'] ?? 0) + 1;
    if (!e.proyecto) continue;
    const v = porVideo.get(e.proyecto) ?? { proyecto: e.proyecto, generadas: 0, corregidas: 0, fallasQa: 0, manuales: 0, usd: 0, usdCorreccion: 0, tasa: 0, primera: e.created_at };
    if (e.tipo === 'generada') {
      v.generadas++; v.usd += Number(e.usd) || 0;
      if (e.origen === 'revisor' || e.origen === 'correccion' || e.origen === 'regenerada' || e.origen === 'piloto') { v.corregidas++; v.usdCorreccion += Number(e.usd) || 0; }
    }
    if (e.tipo === 'qa_falla') v.fallasQa++;
    if (e.tipo === 'correccion_manual') v.manuales++;
    porVideo.set(e.proyecto, v);
  }
  const videos = [...porVideo.values()].map((v) => ({ ...v, usd: Math.round(v.usd * 100) / 100, usdCorreccion: Math.round(v.usdCorreccion * 100) / 100, tasa: v.generadas ? Math.round(((v.corregidas + v.manuales) / v.generadas) * 100) : (v.fallasQa ? 100 : 0) }));
  // Serie diaria: ¿cada vez falla menos y cuesta menos un cuadro bueno?
  const dias = new Map<string, { dia: string; generadas: number; corregidas: number; revisadas: number; ok: number; usd: number }>();
  for (const e of data ?? []) {
    const dia = String(e.created_at).slice(0, 10);
    const d = dias.get(dia) ?? { dia, generadas: 0, corregidas: 0, revisadas: 0, ok: 0, usd: 0 };
    if (e.tipo === 'generada') { d.generadas++; d.usd += Number(e.usd) || 0; if (e.origen && e.origen !== 'nueva' && e.origen !== 'piloto_nueva') d.corregidas++; }
    if (e.tipo === 'qa_ok') { d.revisadas++; d.ok++; }
    if (e.tipo === 'qa_falla') d.revisadas++;
    dias.set(dia, d);
  }
  const serie = [...dias.values()].map((d) => ({ dia: d.dia, generadas: d.generadas, tasaCorreccion: d.generadas ? Math.round((d.corregidas / d.generadas) * 100) : 0, usd: Math.round(d.usd * 100) / 100, costoCuadroBueno: d.ok ? Math.round((d.usd / d.ok) * 100) / 100 : null }));
  const top = Object.entries(errores).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([categoria, n]) => ({ categoria, n }));
  return { videos, top, serie, eventos: (data ?? []).length };
}

// ---------------------------------------------------------------------------
// Biblioteca de ganadores
// ---------------------------------------------------------------------------

const DESARME = `Eres un creative strategist que desarma anuncios en video que YA SON GANADORES (top spenders) para que un estudio de IA aprenda a hacer anuncios así. Te doy UN video. Devuelve SOLO un objeto JSON:

{
  "titulo": "nombre corto del anuncio (marca + idea), 3-8 palabras",
  "producto": "qué vende, en una frase",
  "formato": "uno de: voz en off sobre tomas | persona a cámara | drama | animación 3D/Pixar | clay | explicativo | street interview | podcast | canción | slideshow | mixto",
  "duracion": 0,
  "transcript": "todo lo hablado, literal",
  "hook": { "visual": "qué se ve en 0-3 s", "verbal": "primera frase literal", "texto": "texto en pantalla literal", "tipo": "evento o miedo | comparación | costo | confrontación | objeción invertida | resultado primero | pregunta | escena concreta | curiosidad | villano | otro", "por_que_engancha": "qué espera ver el espectador y por qué se queda" },
  "esqueleto": [ { "movimiento": "hook | prueba | mecanismo | objeción | oferta | historia | giro | cierre", "t0": 0, "t1": 0, "linea": "la frase que hace ese movimiento, literal" } ],
  "tomas": [ { "t0": 0, "t1": 0, "tipo_toma": "close-up | medio | general | POV | inserto | dentro del cuerpo | split | otro", "camara": "fija | mano | dolly | zoom | órbita", "visual": "qué se ve: personaje, acción, lugar, objeto", "voz": "lo que se dice, literal", "texto": "texto en pantalla, literal", "para_que": "qué prueba, prepara o hace sentir este corte" } ],
  "ritmo": { "cortes_por_10s": 0, "palabras_por_segundo": 0, "donde_acelera": "", "sonido": "música, efectos, silencios" },
  "psicologia": "en una línea: qué siente el espectador y por qué sigue viendo",
  "mecanismo": "cómo explica que funciona",
  "objeciones": "qué dudas resuelve y cómo",
  "oferta": "cómo presenta la oferta y el CTA",
  "trucos": "lo que un espectador casual no nota (cambios de ropa o lugar, props, trucos de sonido, ritmo)",
  "personajes": "quién sale y cómo se ve (sin nombres reales)",
  "producto_en_cuadro": "cuándo y cómo aparece el producto",
  "sop_estilo": "un párrafo que un editor o un modelo de IA pueda seguir para rehacer este estilo con otro producto: tipo de imagen, cámara, luz, ritmo, transiciones, subtítulos, sonido",
  "adaptacion_salud": "cómo se usaría esta estructura con un suplemento sin inventar claims"
}

Reglas:
- "tomas" cubre el video completo, en orden, con los segundos reales. Una entrada por corte, máximo 40.
- Todo en español, salvo citas literales.
- NUNCA inventes lo que no ves ni oyes: déjalo vacío.
- Sin texto fuera del JSON.`;

export async function desarmarGanador(sb: SupabaseClient, userId: string, o: { bytes: Uint8Array; mime: string; titulo: string }): Promise<{ analisis: Record<string, unknown>; model: string }> {
  const apiKey = await getGeminiKey(sb, userId);
  if (!apiKey) throw new Error('Falta la clave de Gemini (Clonador → Claves).');
  const { part, uploaded } = await mediaPart(o.bytes, o.mime, apiKey, { displayName: o.titulo });
  const parts: GeminiPart[] = [part, { text: DESARME }];
  try {
    const { json: j, model } = await geminiGenerateJson<Record<string, unknown>>(parts, apiKey);
    return { analisis: j, model };
  } finally {
    if (uploaded) void deleteGeminiFile(uploaded.name, apiKey);
  }
}

const PATRONES = `Eres el jefe de estrategia creativa de un estudio de anuncios con IA. Te doy la biblioteca de anuncios GANADORES (top spenders de las mejores marcas; no hay pruebas ni perdedores). Escribe los PATRONES que se repiten entre ellos, para que los agentes que idean y escriben anuncios los usen. En español, denso y concreto, citando el anuncio que respalda cada patrón entre corchetes [titulo].

Secciones (texto plano con estos títulos):
HOOKS QUE GANAN: tipos de hook, qué se ve en 0-3 s, frases modelo.
ESQUELETOS: el orden de movimientos que más se repite y sus variantes.
RITMO Y TOMAS: cortes por 10 s, tipos de toma, cuándo entra el producto, cómo se cuenta el mecanismo.
FORMATOS: qué formato usa qué tipo de historia y para qué avatar.
OFERTA Y CIERRE: cómo cierran.
TRUCOS: lo que no se nota a simple vista y suma.
Máximo 6000 caracteres. Solo lo que respaldan los anuncios.

Responde SOLO JSON: {"patrones":"...","resumen":"qué cambió respecto a los patrones anteriores, 1-2 frases"}`;

export interface Ganador { id: string; titulo: string; marca_origen?: string; url?: string; dias?: number | null; notas?: string; fecha: number; analisis: Record<string, unknown>; model?: string }

export async function actualizarPatrones(sb: SupabaseClient, userId: string): Promise<{ patrones: string; resumen: string; n: number }> {
  const { data } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'ganadores').eq('deleted', false).limit(200);
  const gs = (data ?? []).map((d) => d.data as Ganador);
  if (!gs.length) return { patrones: '', resumen: 'Sin ganadores', n: 0 };
  const { data: prev } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'patrones').eq('id', 'global').maybeSingle();
  const compactos = gs.map((g) => {
    const a = g.analisis as Record<string, unknown>;
    return { titulo: g.titulo, marca: g.marca_origen, dias: g.dias, formato: a.formato, hook: a.hook, esqueleto: a.esqueleto, ritmo: a.ritmo, psicologia: a.psicologia, oferta: a.oferta, trucos: a.trucos, tomas: Array.isArray(a.tomas) ? (a.tomas as unknown[]).length : 0, notas: g.notas };
  });
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 5000, system: PATRONES,
    messages: [{ role: 'user', content: `PATRONES ANTERIORES:\n${(prev?.data as { patrones?: string } | undefined)?.patrones ?? '(ninguno)'}\n\nBIBLIOTECA (${gs.length} ganadores):\n${JSON.stringify(compactos).slice(0, 150000)}` }],
  });
  const j = json<{ patrones?: string; resumen?: string }>(texto(msg)) ?? {};
  const patrones = String(j.patrones ?? '').slice(0, 8000);
  await sb.from('estudio_docs').upsert({ user_id: userId, col: 'patrones', id: 'global', data: { patrones, resumen: j.resumen ?? '', n: gs.length, fecha: Date.now() }, deleted: false, updated_at: new Date().toISOString() });
  return { patrones, resumen: String(j.resumen ?? ''), n: gs.length };
}
