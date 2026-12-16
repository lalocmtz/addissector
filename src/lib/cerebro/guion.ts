// =============================================================================
// De un anuncio (de otra marca o nuestro) a un guion COMPLETO para la marca,
// toma por toma, con la misma duración y cantidad de voz que el original.
// El largo lo revisa el código: si sale corto, se pide otra vez.
// =============================================================================
import type { SupabaseClient } from '@supabase/supabase-js';
import { arr, enumDe, obj, pedirJson, str, strs } from '@/lib/ai-json';
import { fichaMarca } from './ficha';
import { leccionesDe } from './lecciones';
import { CONCIENCIA, MODOS, palabras, vozDe, type Guion, type GuionEstatico, type GuionVideo, type Modo } from './guion-tipos';

const REGLAS = `Eres guionista senior de anuncios de respuesta directa en español de México. Recibes el desarme de un anuncio que funcionó y la ficha de la marca. Entregas la pieza TERMINADA, lista para producir, no un resumen ni una guía.

REGLAS
- Sigue el original toma por toma: mismo orden de funciones, mismo ritmo, duración parecida y casi la misma cantidad de palabras habladas. Cada bloque del original tiene su equivalente; si uno no aplica a la marca, pon otro con la MISMA función.
- "se_dice" es la línea exacta que se dice en esa toma, completa y natural al hablar. Prohibido "explicar el beneficio" o "mencionar la oferta": escribe la frase.
- Si el original es de otra marca, la mecánica se adapta y las frases se escriben de cero. No traduzcas sus líneas ni uses su nombre.
- Solo promesas, cifras, precios, garantías y ofertas que estén en la ficha. Si hace falta un dato que no está, escribe [CONFIRMAR: qué dato]. Respeta lo prohibido.
- No inventes testimonios, reseñas, número de clientes ni médicos. Si una toma necesita un cliente, dilo en "necesitas".
- Los avatares son adultos.
- "tiempo" con formato 0:00-0:03. Las tomas se encadenan sin huecos hasta el final.
- "prompt_video": en inglés, una sola toma vertical 9:16 de esa escena: sujeto, acción, encuadre, luz, cámara. Sin texto en la imagen, sin marcas ajenas, sin parecido con personas reales.
- "texto_pantalla": máximo 8 palabras, o vacío.
- Evita lo que la marca ya sabe que pierde dinero; usa lo que ya le funcionó cuando encaje.
- Habla como persona: frases cortas, sin frases de agencia.`;

const TAREA: Record<Modo, string> = {
  adaptar: 'TAREA: adapta este anuncio a la marca, conservando su esqueleto completo.',
  iterar: 'TAREA: este anuncio es NUESTRO y ganó. Escribe la siguiente iteración: mismo avatar, misma promesa y mismo esqueleto. Cambia el hook (otra imagen y otra frase en el segundo 0) y la prueba principal. Lo demás se queda casi igual. En "que_conserva" y "que_cambia" dilo con precisión.',
  avatar: 'TAREA: conserva el mecanismo y el esqueleto, pero háblale al AVATAR ELEGIDO: su situación, su objeción y sus palabras. El hook nombra algo que solo esa persona vive.',
  conciencia: 'TAREA: lleva la misma idea a la ETAPA DE CONCIENCIA ELEGIDA. Cuanto menos sabe la persona, más arranca desde su vida y más tarde aparece el producto; cuanto más sabe, antes van la prueba, la comparación y la oferta.',
  ia: 'TAREA: convierte este anuncio en un video que se genera por completo con IA, sin la persona original ni nadie que se le parezca. Define en "quien_sale" un personaje nuevo, adulto, con edad, rasgos y ropa, y repítelo igual en cada "prompt_video". Cada toma dura de 3 a 8 s y tiene una sola acción sencilla de generar. La aplicación real del producto y los resultados en piel se graban de verdad: márcalo en "necesitas" y en la toma, porque mostrarlos con IA sería inventar una prueba.',
};

const comun = {
  titulo: str('Nombre corto de la pieza.'), avatar: str('A quién le habla: nombre del avatar y su situación, en una frase.'), conciencia: enumDe(Object.keys(CONCIENCIA)), idea_central: str('La idea en una frase.'),
  que_conserva: str(), que_cambia: str(), necesitas: strs('Qué hay que grabar, tener o conseguir.', 1, 8), cuidado: strs('Qué no decir ni mostrar.', 1, 6),
};
const ESQ_VIDEO = obj({
  ...comun, duracion_s: { type: 'number' }, quien_sale: str(),
  tomas: arr(obj({ tiempo: str(), funcion: str('hook, agita, mecanismo, demostración, prueba, objeción, oferta, cta…'), se_ve: str(), se_dice: str('Línea exacta, o vacío si nadie habla.'), texto_pantalla: str(), prompt_video: str() }), 3, 30),
  hooks_alternos: arr(obj({ se_ve: str(), se_dice: str(), texto_pantalla: str() }), 3, 3),
});
const ESQ_IMAGEN = obj({
  ...comun, formato: str('Comparativa, comentario, lista, oferta…'), textos: arr(obj({ lugar: str('Titular, subtítulo, etiqueta, oferta, botón…'), texto: str('Texto exacto.') }), 2, 14), composicion: str('Qué va en cada zona, de arriba a abajo.'),
  prompt_imagen: str('Prompt completo, en inglés, con la composición, luz y estilo. Los textos en pantalla van entre comillas en español.'), variantes: arr(obj({ titular: str(), cambio: str('Qué se prueba con esta variante.') }), 3, 3),
});

/** ¿La voz salió del tamaño del original? null = sí (o no hay con qué comparar). */
export function problemaDeLargo(original: string, duracion: number | null, g: Pick<GuionVideo, 'tomas' | 'duracion_s'>): string | null {
  const o = palabras(original), n = palabras(vozDe(g as GuionVideo));
  if (o < 15) return null;
  if (n < o * 0.8) return `El guion quedó corto: dice ${n} palabras y el original dice ${o}. Completa los bloques que resumiste hasta llegar a entre ${Math.round(o * 0.9)} y ${Math.round(o * 1.1)} palabras habladas.`;
  if (n > o * 1.3) return `El guion quedó largo: dice ${n} palabras y el original dice ${o}. Recorta hasta ${Math.round(o * 1.1)} como máximo.`;
  if (duracion && duracion > 8 && (g.duracion_s < duracion * 0.7 || g.duracion_s > duracion * 1.35)) return `La duración debe ser parecida a la original (${Math.round(duracion)} s) y pusiste ${g.duracion_s}.`;
  return null;
}

export interface OrigenGuion { id: string; name: string; type: string; source: string | null; transcript: string | null; duration: number | null; analysis: Record<string, unknown>; veredicto_datos?: { gasto?: number; roas?: number | null } | null }

export async function avatarTexto(sb: SupabaseClient, userId: string, brandId: string, personaId: string | null): Promise<string | null> {
  if (!personaId) return null;
  const { data: p } = await sb.from('personas').select('name,description,pains,desires,objections').eq('id', personaId).eq('brand_id', brandId).eq('user_id', userId).maybeSingle();
  return p ? [`${p.name}`, p.description, p.pains && `Le duele: ${p.pains}`, p.desires && `Quiere: ${p.desires}`, p.objections && `Objeta: ${p.objections}`].filter(Boolean).join('\n') : null;
}

export async function escribirGuion(sb: SupabaseClient, userId: string, brandId: string, c: OrigenGuion, o: { modo: Modo; personaId?: string | null; conciencia?: string | null; nota?: string | null }): Promise<Guion> {
  const [ficha, si, no, avatar, { data: marca }] = await Promise.all([
    fichaMarca(sb, userId, brandId), leccionesDe(sb, userId, brandId, 'funciona', 8).catch(() => []), leccionesDe(sb, userId, brandId, 'evitar', 8).catch(() => []),
    avatarTexto(sb, userId, brandId, o.personaId ?? null), sb.from('brands').select('name').eq('id', brandId).maybeSingle(),
  ]);
  const a = c.analysis ?? {};
  const dash = (a.dashboard ?? {}) as Record<string, unknown>;
  const desarme = { resumen: a.summary, estructura: a.structural_analysis, hook: dash.hook, tomas: dash.visual_frames, aprender: a.aprender, por_que_convierte: (a.psychological_analysis as Record<string, unknown> | undefined)?.why_it_converts, textos_imagen: a.image_text ?? a.text_elements };
  const esImagen = c.type === 'image';
  const dinero = c.source !== 'referencia' && c.veredicto_datos?.gasto ? ` · gasto $${c.veredicto_datos.gasto}, ROAS ${c.veredicto_datos.roas ?? '—'}` : '';
  const pedido = [
    TAREA[o.modo],
    `MARCA: ${marca?.name ?? ''}\n\nFICHA DE LA MARCA:\n${ficha?.slice(0, 13_000) ?? '(sin ficha: marca con [CONFIRMAR] todo dato del producto)'}`,
    avatar ? `AVATAR ELEGIDO:\n${avatar}` : '',
    o.conciencia && CONCIENCIA[o.conciencia] ? `ETAPA DE CONCIENCIA ELEGIDA: ${o.conciencia} (${CONCIENCIA[o.conciencia]})` : '',
    si.length ? `LO QUE YA LE FUNCIONÓ A LA MARCA:\n${si.map((l) => `- ${l.text.slice(0, 260)}`).join('\n')}` : '',
    no.length ? `LO QUE YA PERDIÓ DINERO:\n${no.map((l) => `- ${l.text.slice(0, 260)}`).join('\n')}` : '',
    o.nota ? `INDICACIÓN DE EDUARDO: ${o.nota}` : '',
    `ANUNCIO ORIGINAL (${c.source === 'referencia' ? 'de otra marca' : 'nuestro'}): ${c.name}${dinero}${c.duration ? ` · ${Math.round(c.duration)} s` : ''}`,
    c.transcript && !esImagen ? `LO QUE DICE, COMPLETO (${palabras(c.transcript)} palabras):\n${c.transcript.slice(0, 7000)}` : '',
    `SU DESARME:\n${JSON.stringify(desarme).slice(0, 18_000)}`,
  ].filter(Boolean).join('\n\n');

  const pedir = (extra: string) => pedirJson<Record<string, unknown>>({
    system: REGLAS, contenido: [{ type: 'text', text: extra ? `${pedido}\n\nCORRECCIÓN OBLIGATORIA SOBRE TU INTENTO ANTERIOR: ${extra}` : pedido }],
    nombre: 'entregar_pieza', descripcion: 'Entrega la pieza terminada.', esquema: esImagen ? ESQ_IMAGEN : ESQ_VIDEO, maxTokens: 9000,
  });
  const base = { id: crypto.randomUUID(), modo: o.modo, fecha: new Date().toISOString(), marca: String(marca?.name ?? '') };
  if (esImagen) return { ...base, tipo: 'estatico', ...(await pedir('')) } as unknown as GuionEstatico;
  let g = { ...base, tipo: 'video', ...(await pedir('')) } as unknown as GuionVideo;
  const mal = problemaDeLargo(c.transcript ?? '', c.duration, g);
  if (mal) {
    const otro = { ...base, tipo: 'video', ...(await pedir(mal)) } as unknown as GuionVideo;
    const lejos = (x: GuionVideo) => Math.abs(palabras(vozDe(x)) - palabras(c.transcript ?? ''));
    if (lejos(otro) <= lejos(g)) g = otro;
  }
  if (!g.tomas?.length) throw new Error('El guion salió vacío. Vuelve a intentarlo.');
  return g;
}

export const guionesDe = (analysis: unknown): Guion[] => { const g = ((analysis ?? {}) as { guiones?: unknown }).guiones; return Array.isArray(g) ? (g as Guion[]) : []; };
export { MODOS };
