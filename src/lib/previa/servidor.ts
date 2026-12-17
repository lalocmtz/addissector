// Escribe el guion por segundos y dibuja el storyboard. Todo con Claude: no llama
// a ningún generador de imagen.
import type { SupabaseClient } from '@supabase/supabase-js';
import { arr, obj, pedirJson, str } from '@/lib/ai-json';
import { fichaMarca } from '@/lib/cerebro/ficha';
import { cerebroVivo, textoVivo } from '@/lib/cerebro/vivo';
import { avisosEvergreen, REGLAS_VIDEO, sinPromos } from './historia';
import { limpiarSvg } from './svg';
import { encadenar, esFeelInk, nombrePieza, pedidoTexto, ARMADO_CORTO, ESTRUCTURA_GUION, REGLAS_TEXTO, revisarTextos, TITULOS_CUADRO, tramo, type Bloque, type Cuadro, type Pedido, type Previa } from './tipos';

export const ESQ_BLOQUES = arr(obj({
  desde: { type: 'number' }, hasta: { type: 'number' }, funcion: str('hook, problema, mecanismo, prueba, beneficio, oferta…'),
  se_ve: str('Qué se ve, concreto.'), voz: str('La línea exacta que se dice, o vacío.'), texto: str('Texto en pantalla, máximo 8 palabras, o vacío.'),
}), 4, 12);

const DIBUJANTE = `Eres ilustrador de storyboards. Dibujas 4 cuadros verticales con formas SVG simples y limpias, estilo vectorial plano con volumen: pocas figuras, grandes, reconocibles de un vistazo, con fondo completo.

CÓMO ENTREGAS CADA DIBUJO
- Solo los elementos de adentro, sin la etiqueta <svg>. El lienzo mide 270 de ancho por 480 de alto.
- Etiquetas permitidas: g, path, rect, circle, ellipse, line, polyline, polygon, defs, linearGradient, radialGradient, stop. Atributos directos (fill, stroke, transform…), nunca style ni class.
- El primer elemento es un rect que llena todo el lienzo.
- De 10 a 35 formas por cuadro. Nada de texto, letras ni números dibujados: los textos los pone el sistema entre y=66 y y=190. Pon ahí solo fondo; lo importante va entre y=200 y y=440.
- Personajes adultos y originales. Sin marcas, logos ni personajes conocidos.
- Los cuatro cuadros comparten paleta y estilo.`;

interface Dibujo { bloque?: number; texto: string; se_ve: string; svg: string }
const ESQ_CUADROS = arr(obj({ bloque: { type: 'integer', description: 'Número del bloque del guion que dibuja, empezando en 1.' }, texto: str('Texto en pantalla de ese cuadro, máximo 6 palabras.'), se_ve: str('Qué muestra el cuadro, en una frase corta.'), svg: str('Las formas SVG del cuadro.') }), 4, 4);

function armarCuadros(d: Dibujo[], bloques: Bloque[], piel: boolean): Cuadro[] {
  const titulos = TITULOS_CUADRO[piel ? 'piel' : 'historia'], n = bloques.length;
  // Si no dice qué bloque dibujó: arranque, desarrollo, beneficio y cierre.
  const en = [0, Math.max(1, Math.round((n - 1) / 3)), Math.max(1, Math.min(n - 2, Math.round(((n - 1) * 2) / 3))), n - 1];
  return titulos.map((titulo, i) => { const b = bloques[Number(d[i]?.bloque) - 1] ?? bloques[en[i]]; return { titulo, texto: String(d[i]?.texto ?? '').slice(0, 70), se_ve: String(d[i]?.se_ve ?? b?.se_ve ?? '').slice(0, 220), segundos: b ? tramo(b) : '', svg: limpiarSvg(d[i]?.svg, `d${i}-`) }; });
}

/** `evergreen` = para video: sin el campo de oferta ni las frases de la ficha y del cerebro que empujan a decir precio o temporada. */
export async function contextoMarca(sb: SupabaseClient, userId: string, brandId: string, evergreen = false) {
  const [{ data: marca }, ficha, vivo] = await Promise.all([
    sb.from('brands').select('name').eq('id', brandId).maybeSingle(), fichaMarca(sb, userId, brandId, evergreen ? ['oferta'] : []),
    cerebroVivo(sb, userId, brandId).then((v) => textoVivo({ ...v, funciona: v.funciona.slice(0, 10), evitar: v.evitar.slice(0, 8), referencias: v.referencias.slice(0, 3) })).catch(() => ''),
  ]);
  const limpio = (t: string) => (evergreen ? sinPromos(t) : t);
  return { marca: String(marca?.name ?? ''), ficha: (ficha && limpio(ficha).slice(0, 24_000)) || '(sin ficha: marca con [CONFIRMAR] todo dato del producto)', vivo: limpio(vivo).slice(0, 7000) };
}

const estiloDibujo = (piel: boolean, estilo: string) => piel
  ? 'Cuadro 2: un bloque de piel en corte con luz cálida que compara tres profundidades: a la izquierda una calcomanía pegada encima, al centro la mancha de Feel Ink dentro de la capa de arriba (epidermis), a la derecha puntos de tinta de tatuaje más abajo (dermis).'
  : `Estilo de los dibujos: ${estilo}`;

export async function escribirPrevia(sb: SupabaseClient, userId: string, brandId: string, o: { pedido: Pedido; skill: { nombre: string; texto: string }; piel: boolean }): Promise<Previa> {
  const { pedido: p, piel } = o, c = await contextoMarca(sb, userId, brandId, piel);
  const r = await pedirJson<{ bloques: Bloque[]; cuadros: Dibujo[] }>({
    system: `Eres guionista de anuncios de respuesta directa en español de México y también dibujas el storyboard. Escribes la pieza TERMINADA: cada línea exacta, lista para producir.

GUION
- Una sola idea.
- Máximo 3 palabras habladas por segundo. Frases cortas, como habla la gente, sin frases de agencia.
- Los bloques van seguidos, sin huecos, y terminan en la duración pedida.
${piel ? ARMADO_CORTO : ESTRUCTURA_GUION}
- Usa lo que ya le funcionó a la marca y evita lo que perdió dinero.
${piel ? REGLAS_VIDEO : REGLAS_TEXTO}

${DIBUJANTE}`,
    contenido: [{ type: 'text', text: `MARCA: ${c.marca}\n\nFICHA:\n${c.ficha}\n\nLO QUE SABE EL CEREBRO HOY:\n${c.vivo || '(nada todavía)'}\n\nSKILL QUE LA VA A PRODUCIR: ${o.skill.nombre}\n${o.skill.texto.slice(0, 5000)}\n\nPEDIDO (manda sobre todo lo anterior):\n${pedidoTexto(piel ? { ...p, oferta: '' } : p)}\n\nEscribe el guion de ${p.duracion} segundos y dibuja los 4 cuadros: ${TITULOS_CUADRO[piel ? 'piel' : 'historia'].join(', ')}.\n${estiloDibujo(piel, 'el que pide la skill')}` }],
    nombre: 'entregar_previa', descripcion: 'Entrega el guion por segundos y los 4 dibujos.', esquema: obj({ bloques: ESQ_BLOQUES, cuadros: ESQ_CUADROS }), maxTokens: 14_000,
  });
  const bloques = encadenar(r.bloques ?? [], p.duracion);
  if (bloques.length < 2) throw new Error('El guion salió vacío. Vuelve a intentarlo.');
  const previa = terminar(p, bloques, armarCuadros(r.cuadros ?? [], bloques, piel), c.marca);
  return piel ? { ...previa, avisos: [...previa.avisos, ...avisosEvergreen(bloques.flatMap((b) => [b.voz, b.texto]))] } : previa;
}

/** Solo los dibujos, cuando el guion ya existe (las variantes del multiplicador). */
export async function dibujar(o: { pedido: Pedido; bloques: Bloque[]; piel: boolean; estilo: string; marca: string }): Promise<Previa> {
  const r = await pedirJson<{ cuadros: Dibujo[] }>({
    system: DIBUJANTE,
    contenido: [{ type: 'text', text: `Dibuja el storyboard de este guion en 4 cuadros: ${TITULOS_CUADRO[o.piel ? 'piel' : 'historia'].join(', ')}. Los textos salen del guion, no inventes otros.\n${estiloDibujo(o.piel, o.estilo)}\n\nIDEA: ${o.pedido.idea}\n\nGUION:\n${o.bloques.map((b, i) => `${i + 1}. [${tramo(b)}] ${b.funcion}: ${b.se_ve} · en pantalla: ${b.texto || '—'}`).join('\n')}` }],
    nombre: 'entregar_cuadros', descripcion: 'Entrega los 4 dibujos.', esquema: obj({ cuadros: ESQ_CUADROS }), maxTokens: 11_000,
  });
  return terminar(o.pedido, o.bloques, armarCuadros(r.cuadros ?? [], o.bloques, o.piel), o.marca);
}

function terminar(pedido: Pedido, bloques: Bloque[], cuadros: Cuadro[], marca: string): Previa {
  const avisos = revisarTextos([...bloques.flatMap((b) => [b.voz, b.texto]), ...cuadros.map((c) => c.texto)], marca);
  const largos = bloques.filter((b) => b.voz.split(/\s+/).filter(Boolean).length > (b.hasta - b.desde) * 3.6 + 1);
  if (largos.length) avisos.push(`La voz va muy apretada en ${largos.map(tramo).join(', ')}.`);
  if (esFeelInk(marca) && /[!¡]/.test(bloques.map((b) => `${b.voz}${b.texto}`).join(''))) avisos.push('La voz de Feel Ink va sin signos de exclamación.');
  return { nombre: nombrePieza(pedido), bloques, cuadros, avisos, fecha: new Date().toISOString(), pedido };
}

/** La siguiente tanda: una más que la última, sin importar dónde se creó. */
export async function siguienteTanda(sb: SupabaseClient, userId: string, brandId: string): Promise<number> {
  const [{ data: e }, { data: m }] = await Promise.all([
    sb.from('experiment').select('number').eq('brand_id', brandId).eq('user_id', userId).not('number', 'is', null).order('number', { ascending: false }).limit(1),
    sb.from('estudio_docs').select('data').eq('user_id', userId).in('col', ['multiplicar', 'motor']).eq('data->>brand_id', brandId).limit(500),
  ]);
  return Math.max(0, Number(e?.[0]?.number) || 0, ...(m ?? []).map((x) => Number((x.data as { tanda?: number }).tanda) || 0)) + 1;
}
