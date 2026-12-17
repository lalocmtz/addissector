// Vista previa: el pedido (la plantilla), lo que se revisa antes de generar, el
// nombre de la pieza y el texto que se pega en Claude Code. Sin servidor: lo
// usan la API, /skills y /multiplicar.
import { AWARENESS_STAGES } from '@/lib/plan';
import { mintAdName } from '@/lib/batch';

export interface Pedido {
  angulo: string; tanda: number; conciencia: string; formato: string; hook: string; version: number;
  avatar: string; idea: string; beneficio: string; oferta: string; cta: string; duracion: number;
  /** Solo para la piel por dentro. Lo escribe la marca; nadie lo completa por ella. */
  capa: string; dura: string; notas: string;
}
export interface Bloque { desde: number; hasta: number; funcion: string; se_ve: string; voz: string; texto: string }
/** `svg` es el dibujo de Claude ya limpio, sin la etiqueta <svg>. Vacío = se usa el de respaldo. */
export interface Cuadro { titulo: string; texto: string; se_ve: string; segundos: string; svg: string }
export interface Previa { nombre: string; bloques: Bloque[]; cuadros: Cuadro[]; avisos: string[]; fecha: string; pedido: Pedido }

export const PEDIDO_VACIO: Pedido = { angulo: '', tanda: 1, conciencia: 'solution_aware', formato: 'VIDEO', hook: '', version: 1, avatar: '', idea: '', beneficio: '', oferta: '', cta: 'Arma tu pack', duracion: 20, capa: '', dura: '', notas: '' };
export const CONCIENCIAS = AWARENESS_STAGES;
export const FORMATOS = [
  { id: 'MECH', label: 'Animación de mecanismo' }, { id: 'CARTOON', label: 'Caricatura' }, { id: 'MONITO', label: 'Monito de palitos' }, { id: 'CHAT', label: 'Conversación' }, { id: 'PIZARRON', label: 'Pizarrón' }, { id: 'PAPEL', label: 'Recortes de papel' }, { id: 'PIXEL', label: 'Videojuego retro' }, { id: 'EXAGERADO', label: 'El problema hecho cuerpo' }, { id: 'FOCO', label: 'Escenario oscuro' }, { id: 'NEON', label: 'Líneas de neón' }, { id: 'LOWPOLY', label: 'Mundo 3D de bloques' }, { id: 'NOCOMPRES', label: 'No compres esto' }, { id: 'VIDEO', label: 'Video' }, { id: 'UGC', label: 'UGC' }, { id: 'STATIC', label: 'Estático' },
];
export const TITULOS_CUADRO = { piel: ['Hook', 'Piel por dentro', 'Beneficio', 'Cierre'], historia: ['Hook', 'Historia', 'Beneficio', 'Cierre'] } as const;

/** Lo que Eduardo escribió sobre su tinta (17-dic-2026). Sale ya puesto en el pedido y se puede cambiar. */
export const DATOS_FEEL_INK = {
  capa: 'Entra a la epidermis y la tiñe: la parte de la piel que se renueva sola. No queda pegada encima como calcomanía ni baja a la dermis como el tatuaje de aguja',
  dura: 'De 1 a 2 semanas; se va solo conforme la piel se renueva',
};
export const esFeelInk = (marca: string) => /feel\W*ink/i.test(marca);
export const nombrePieza = (p: Pick<Pedido, 'angulo' | 'tanda' | 'conciencia' | 'formato' | 'hook' | 'version'>) =>
  mintAdName({ angleCode: p.angulo, batchNumber: p.tanda, awareness: p.conciencia, format: p.formato, hook: p.hook, version: p.version });

const CORTOS = ['angulo', 'conciencia', 'formato', 'hook', 'avatar', 'cta', 'capa', 'dura'] as const;
const LARGOS = ['idea', 'beneficio', 'oferta', 'notas'] as const;
export function limpiarPedido(x: unknown): Pedido {
  const o = (x ?? {}) as Record<string, unknown>, p = { ...PEDIDO_VACIO };
  for (const k of CORTOS) if (typeof o[k] === 'string') p[k] = o[k].trim().slice(0, 240);
  for (const k of LARGOS) if (typeof o[k] === 'string') p[k] = o[k].trim().slice(0, 1200);
  const n = (v: unknown, a: number, b: number, d: number) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Math.min(b, Math.max(a, Math.round(Number(v)))) : d);
  return { ...p, tanda: n(o.tanda, 1, 999, 1), version: n(o.version, 1, 99, 1), duracion: n(o.duracion, 10, 60, 20) };
}
/** Lo que falta para poder generar. Vacío = se puede. */
export function faltantes(p: Pedido, piel: boolean): string[] {
  const f: string[] = [];
  if (!p.angulo) f.push('el ángulo');
  if (!p.hook) f.push('el hook');
  if (!p.avatar) f.push('a quién le habla');
  if (!p.idea) f.push('la idea');
  if (!piel && !p.oferta) f.push('la oferta');
  if (piel && !p.capa) f.push('en qué capa de la piel se queda');
  if (piel && !p.dura) f.push('cuánto dura');
  if (piel && (p.duracion < 15 || p.duracion > 30)) f.push('una duración de 15 a 30 segundos');
  return f;
}

// --- Lo que no puede salir -----------------------------------------------------------
export const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const REGLAS: [RegExp, string, 'todas' | 'feelink'][] = [
  [/shark\s*tank/, 'nombra a Shark Tank', 'todas'],
  [/\b(cura|curan|curar|sanar?|tratamiento\w*|medic[oai]\w*|terapeutic\w*|dermatolog\w*|clinicamente|hipoalergenic\w*|antibacterian\w*|cofepris)\b/, 'suena a afirmación médica', 'feelink'],
  [/\b(100\s*%|totalmente|completamente)\s*(segur\w*|organic\w*|natural\w*|real\w*)/, 'es una afirmación absoluta', 'feelink'],
  [/\b(segur[ao]s?\s+para\s+(la|tu)\s+piel|no\s+(dana|irrita|lastima)|sin\s+(riesgo\w*|quimicos|toxicos))\b/, 'promete seguridad sobre la piel', 'feelink'],
  [/\b(corre\s+(por|a)|apurate|que\s+esperas|compra\s+ya|no\s+te\s+lo\s+pierdas|termina\s+hoy|solo\s+(por\s+)?hoy)\b/, 'empuja demasiado: el cierre debe invitar, y la urgencia necesita una fecha real', 'todas'],
  [/\b(alergi\w*\s+(es\s+)?(nula|cero)|(cero|nula)\s+alergi\w*|nadie\s+(es|sale)\s+alergic\w*|no\s+(da|causa|provoca)\s+alergi\w*|piel\s+no\s+(lo|la)\s+rechaza)\b/, 'niega la alergia, y sí hay casos publicados con jagua', 'feelink'],
  [/\b(aprobad[oa]\s+por\s+la\s+fda|sin\s+ppd|libre\s+de\s+ppd|no\s+deja\s+(ninguna\s+)?marca)\b/, 'afirma algo que todavía no podemos probar', 'feelink'],
  [/\btinta\s+(100\s*%\s*)?(organica|natural)\b|\bcien\s+por\s+ciento\s+(organic|natural|segur|real|permanent)\w*/, 'es una afirmación absoluta', 'feelink'],
  [/\btres\s+capas\b/, 'explica las tres capas, y eso no funciona en esta marca', 'feelink'],
  [/\bhenna\b[^.?]{0,60}\b(encima|por\s+fuera|superficie)\b/, 'dice que la henna queda encima, y no es cierto: tiñe la misma capa externa', 'feelink'],
  [/\b(ultimas\s+piezas|hasta\s+agotar|quedan\s+pocas)\b/, 'usa una escasez que no se puede probar', 'feelink'],
];
export function revisarTextos(textos: string[], marca: string): string[] {
  const fi = esFeelInk(marca), avisos = new Set<string>();
  for (const t of textos) for (const [re, que, de] of REGLAS) if ((de === 'todas' || fi) && re.test(plano(t ?? ''))) avisos.add(`“${t.trim().slice(0, 90)}” ${que}.`);
  if (textos.some((t) => /\[(CONFIRMAR|DATO)/i.test(t ?? ''))) avisos.add('Hay datos por confirmar en el guion.');
  return [...avisos];
}
export const REGLAS_TEXTO = `- Nunca nombres Shark Tank ni a sus participantes, aunque aparezca en el contexto.
- Nada de afirmaciones médicas ni de seguridad ("cura", "no irrita", "segura para la piel", "100% natural").
- Lo que el producto le hace a la piel (dónde queda, cuánto dura) sale SOLO de la ficha de marca o del pedido. Si falta, escribe [CONFIRMAR: qué dato].
- Habla de piel como habla la gente: "pegado encima", "adentro de la piel", "hasta abajo". Nada de clase de anatomía ni de explicar "las tres capas".
- Si el tema es el miedo a la tinta, contesta de frente con la sección de miedos de la ficha: qué es, de dónde sale y qué pasa con la piel. Nunca digas que la alergia es nula ni que la piel "no lo rechaza".
- Precios y ofertas: solo los de la ficha o los del pedido. "Por tiempo limitado" solo con fecha de cierre real.`;

/** El armado de un guion corto. Los de 1 minuto usan `estructuraHistoria`. */
export const ARMADO_CORTO = `CÓMO SE ARMA
1. GOLPE (0 a 2 s). Desde el cuadro 0 ya está pasando algo físico: se despega, cae, se rompe, se revela, alguien reacciona. Nadie saluda ni presenta. Imagen, voz y texto dicen la misma idea, y se entiende sin sonido. De 5 a 10 palabras.
2. TEMA. Se explica una sola cosa que valga la pena saber aunque nadie compre. Cada bloque se une al anterior con "pero" o "por eso"; si se une con "y luego", sobra.
3. SEGUNDO GOLPE (entre el 40% y el 55%). Un giro corto que vuelve a abrir la curiosidad: "pero lo mejor no es eso".
4. PAGO (antes del 75%). Se cumple lo que prometió el golpe y se ve en pantalla, aterrizado en lo que quien mira quiere para su vida.
5. CIERRE. Una sola acción, en el mismo tono del video. Si es anuncio, dice qué hacer con todas sus letras: "dale clic aquí abajo y elige el tuyo". Si el pedido trae el cierre, usa ese.`;

/** Guiones cortos que sí llevan oferta: /guiones y las skills. El lugar de la oferta sale de los números de la cuenta (17-dic-2026, pocos casos: se revisa). */
export const ESTRUCTURA_GUION = `${ARMADO_CORTO}

LA OFERTA Y EL CIERRE
- Si es anuncio, la oferta va DENTRO de la historia, en una frase con su número, como solución a una duda real ("y si no te decides por uno, te llevas cuatro y pagas tres"). De preferencia antes del segundo 20. Nunca aparece por primera vez en el último bloque.
- El cierre invita, no empuja. "Dale clic aquí abajo" dicho con calma está bien. Nada de "corre", "ya", "apúrate", "qué esperas", ni urgencia sin fecha real.
- Si es orgánico, no hay oferta ni precio. Cierra con el regreso al golpe o con una razón para mandárselo a alguien concreto. Si el pedido pide comentarios, que sea con algo que de verdad se contesta ("¿cuál te pondrías primero?") o con la palabra que dé el equipo y lo que reciben. Nunca "sígueme", "comenta SÍ" ni "etiqueta a un amigo".
- En pantalla, la oferta no se vuelve cartel: mismo estilo y casi el mismo tamaño que el resto.`;

// --- Tiempos -------------------------------------------------------------------------
/** Encadena los bloques sin huecos y los estira a la duración pedida. */
export function encadenar(bloques: Bloque[], duracion: number): Bloque[] {
  const b = bloques.filter((x) => x.se_ve || x.voz || x.texto);
  if (!b.length) return [];
  const largo = b.map((x) => Math.max(0.5, Number(x.hasta) - Number(x.desde) || 0.5)), total = largo.reduce((a, x) => a + x, 0);
  let t = 0;
  return b.map((x, i) => { const desde = t; t = i === b.length - 1 ? duracion : Math.round((t + (largo[i] / total) * duracion) * 10) / 10; return { ...x, desde, hasta: t }; });
}
const seg = (n: number) => `${Number(n.toFixed(1))}`;
export const tramo = (b: Pick<Bloque, 'desde' | 'hasta'>) => `${seg(b.desde)}–${seg(b.hasta)} s`;
export const guionTexto = (bloques: Bloque[]) => bloques.map((b, i) => `${i + 1}. [${tramo(b)}] ${b.funcion}\n   Se ve: ${b.se_ve}\n   Voz: ${b.voz || '(sin voz)'}\n   En pantalla: ${b.texto || '(nada)'}`).join('\n');

// --- Para Claude Code ----------------------------------------------------------------
export const PLANTILLA: [keyof Pedido, string][] = [
  ['angulo', 'Ángulo'], ['tanda', 'Tanda'], ['conciencia', 'Conciencia'], ['formato', 'Formato'], ['hook', 'Hook'], ['version', 'Versión'],
  ['avatar', 'Avatar'], ['idea', 'Una sola idea'], ['beneficio', 'Beneficio'], ['oferta', 'Oferta'], ['cta', 'CTA'], ['duracion', 'Duración (s)'],
  ['capa', 'En qué capa se queda (lo escribió Eduardo)'], ['dura', 'Cuánto dura (lo escribió Eduardo)'], ['notas', 'Notas'],
];
export const pedidoTexto = (p: Pedido) => PLANTILLA.filter(([k]) => String(p[k]).trim()).map(([k, l]) => `${l}: ${p[k]}`).join('\n');

export const SIN_COSTO = `Lo único de pago que puedes usar sin preguntar es ElevenLabs, y solo para la voz. No uses Higgsfield, KIE, HeyGen, RenderBoy ni ningún servicio o crédito de pago sin preguntarme antes y decirme cuánto cuesta. Antes de instalar algo, dime qué es y espera mi sí.`;

export function promptClaudeCode(o: { slug: string; marca: string; previa: Previa }): string {
  const { previa: v } = o;
  return `Usa la skill ${o.slug} para producir esta pieza de ${o.marca}. El guion ya está aprobado: no lo reescribas. Si algo no cabe o no se puede hacer, dímelo antes de cambiarlo.

NOMBRE DE LA PIEZA (y del archivo final)
${v.nombre}

PEDIDO
${pedidoTexto(v.pedido)}

GUION APROBADO
${guionTexto(v.bloques)}

${v.cuadros.length ? `STORYBOARD APROBADO\n${v.cuadros.map((c, i) => `${i + 1}. ${c.titulo} (${c.segundos}): ${c.se_ve}${c.texto ? ` · En pantalla: "${c.texto}"` : ''}`).join('\n')}\n\n` : ''}REGLAS
${REGLAS_TEXTO}
- ${SIN_COSTO}${/\[(CONFIRMAR|DATO)/i.test(JSON.stringify(v.bloques)) ? '\n- Donde el guion dice [CONFIRMAR], usa las palabras exactas del pedido. Si el dato no está ahí, pregúntame.' : ''}

ENTREGA
MP4 vertical 1080x1920 a 30 cuadros por segundo, llamado ${v.nombre}.mp4, y la hoja de cuadros de la revisión.`;
}
