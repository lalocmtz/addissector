// Motor de guion: formatos, cierres, lo que se guarda y lo que se revisa sin IA.
// Sin servidor: lo usan la API y la pantalla /guiones.
import { mintAdName } from '@/lib/batch';
import { CONCIENCIA } from '@/lib/cerebro/guion-tipos';
import { guionTexto, revisarTextos, type Bloque } from '@/lib/previa/tipos';

export type FormatoId = 'cara' | 'demo' | 'unboxing' | 'antes' | 'tutorial' | 'storytime' | 'lista' | 'carrusel' | 'meme';
export interface Formato { id: FormatoId; codigo: string; nombre: string; dura: [number, number]; arma: string; falla: string }
/** Los nueve de vyral (viral-short-form/references/formats.md), con duraciones ajustadas a lo que la cuenta ya probó. */
export const FORMATOS_GUION: Formato[] = [
  { id: 'cara', codigo: 'CARA', nombre: 'Cara a cámara', dura: [18, 40], arma: 'Afirmación o duda → razón o prueba → pago → cierre. Corte en cada frase; cambio de encuadre o toma de apoyo cada 2 o 3 s.', falla: 'Monótono, sin cambio visual, o el punto llega tarde.' },
  { id: 'demo', codigo: 'DEMO', nombre: 'Demostración', dura: [15, 30], arma: 'El resultado o el problema ya a la vista → el producto trabajando → el cambio → cierre. Se enseña, no se narra.', falla: 'Explicar antes de enseñar.' },
  { id: 'unboxing', codigo: 'UNBOX', nombre: 'Unboxing', dura: [18, 40], arma: 'Expectativa → se revela por partes → primera impresión o resultado → cierre. No todo en el primer segundo.', falla: 'Sin tensión.' },
  { id: 'antes', codigo: 'ANTES', nombre: 'Antes y después', dura: [12, 25], arma: 'Destello del después → el antes → el proceso, rápido → el después completo → cierre.', falla: 'Contraste débil o proceso largo.' },
  { id: 'tutorial', codigo: 'TUTORIAL', nombre: 'Tutorial', dura: [20, 45], arma: 'Promesa del resultado y qué tan fácil es → pasos numerados en pantalla → resultado → cierre. Máximo 4 pasos.', falla: 'Demasiados pasos o no enseñar el resultado.' },
  { id: 'storytime', codigo: 'STORY', nombre: 'Storytime', dura: [25, 45], arma: 'El final o lo que está en juego, de entrada → la tensión sube → el giro → se cierra la historia → cierre. Es una escena o un personaje inventado y se nota, nunca un testimonio.', falla: 'Dar vueltas o resolver demasiado pronto.' },
  { id: 'lista', codigo: 'LISTA', nombre: 'Lista', dura: [15, 35], arma: 'El número y la promesa → puntos rápidos con contador en pantalla → el más fuerte al final → cierre. El segundo mejor va primero.', falla: 'Puntos de relleno.' },
  { id: 'carrusel', codigo: 'CARRUSEL', nombre: 'Carrusel', dura: [6, 8], arma: 'Lámina 1: puro hook. Lámina 2: por qué importa. Las de en medio: una idea por lámina, la más fuerte primero. Penúltima: resumen para guardar. Última: cierre.', falla: 'Varias ideas por lámina o hook escondido.' },
  { id: 'meme', codigo: 'MEME', nombre: 'Meme', dura: [6, 15], arma: 'Situación que todos reconocen, dicha seca → remate. El texto en pantalla carga el chiste. El producto es parte del chiste, no un anuncio pegado.', falla: 'Explicar el chiste.' },
];
export const formatoDe = (id: string) => FORMATOS_GUION.find((f) => f.id === id);

export type Objetivo = 'anuncio' | 'organico';
export type CierreId = 'clic' | 'carrito' | 'pregunta' | 'palabra' | 'guardar' | 'enviar' | 'propio';
/** Adónde manda el video. En anuncio se dice qué hacer con todas sus letras; en orgánico se pide una acción que sí se gana. */
export const CIERRES: { id: CierreId; para: Objetivo[]; nombre: string; escribir: string; ejemplo: string }[] = [
  { id: 'clic', para: ['anuncio'], nombre: 'Haz clic', escribir: 'Dice que le den clic aquí abajo y para qué, en tono tranquilo.', ejemplo: 'Dale clic aquí abajo y elige el tuyo.' },
  { id: 'carrito', para: ['anuncio', 'organico'], nombre: 'Carrito de TikTok Shop', escribir: 'Dice que está en el carrito naranja, en tono tranquilo. Solo para TikTok Shop.', ejemplo: 'Está en el carrito naranja.' },
  { id: 'pregunta', para: ['organico'], nombre: 'Que opinen', escribir: 'Una pregunta con respuestas distintas y fáciles, que salga del tema del video.', ejemplo: '¿Cuál te pondrías primero?' },
  { id: 'palabra', para: ['organico'], nombre: 'Que comenten una palabra', escribir: 'Pide comentar la palabra exacta que dio el equipo y dice qué reciben a cambio. No inventes ni la palabra ni el regalo.', ejemplo: 'Comenta JAGUA y te mando la guía.' },
  { id: 'guardar', para: ['organico'], nombre: 'Que lo guarden', escribir: 'Pide guardarlo para un momento concreto en el que lo van a necesitar.', ejemplo: 'Guárdalo para cuando te llegue el tuyo.' },
  { id: 'enviar', para: ['organico'], nombre: 'Que lo manden', escribir: 'Pide mandárselo a una persona muy concreta, la que todos tienen.', ejemplo: 'Mándaselo al amigo que lleva tres años diciendo que se tatúa.' },
  { id: 'propio', para: ['anuncio', 'organico'], nombre: 'Yo lo escribo', escribir: 'Usa exactamente las palabras del equipo.', ejemplo: '' },
];
export const cierreDe = (id: string) => CIERRES.find((c) => c.id === id);

export interface Referencia { id: string; tipo: 'ganador' | 'medio' | 'perdio' | 'outlier' | 'guardada'; nombre: string; gasto: number | null; roas: number | null; hook: number | null; hold: number | null; vistas?: number; seguidores?: number; duracion: number | null; texto: string }
export interface Outlier { link: string; vistas: number; seguidores: number; texto: string }
export interface Pedido { cantidad: number; formatos: FormatoId[]; objetivo: Objetivo; cierre: CierreId; cierreTexto: string; tema: string; avatar: string; oferta: string; nota: string; outliers: Outlier[] }
export interface Plan { formato: FormatoId; referencia: string; formula: string; angulo: string; conciencia: string; avatar: string; hook: string; titulo: string; historia: { quiere: string; problema: string; guia: string; plan: string; gana: string; pierde: string } }
export const EJES = { hook: 'Hook', retencion: 'Retención', marca: 'Claridad de marca', venta: 'Fuerza de venta' } as const;
export type Eje = keyof typeof EJES;
export type Notas = Record<Eje, { nota: number; porque: string }>;
export interface Guion { id: string; lote: string; brand_id: string; n: number; version: number; plan: Plan; estado: 'plan' | 'lista' | 'error'; error?: string; intentos: number; duracion: number; bloques: Bloque[]; hooks: string[]; oferta: string; cierre: string; tomas: string[]; notas: Notas | null; antes: Notas | null; avisos: string[] }
export interface Lote { id: string; brand_id: string; marca: string; tanda: number; pedido: Pedido; referencias: Referencia[]; evitar: string[]; creado: string; total: number; nota?: string }
export interface Resultado { gasto: number; roas: number | null; hook: number | null; hold: number | null }

export const MINIMA = 7, MAX_LOTE = 20, MAX_INTENTOS = 2;
/** No más de 2 iguales por cada 10. */
export const topeIguales = (n: number) => 2 * Math.ceil(n / 10);

/** Reparte los formatos en orden, sin pasar del tope. Si los elegidos no alcanzan, completa con los demás y lo regresa en `extra`. */
export function repartir(n: number, elegidos: FormatoId[]): { lista: FormatoId[]; extra: FormatoId[] } {
  const tope = topeIguales(n), propios = FORMATOS_GUION.map((f) => f.id).filter((f) => elegidos.includes(f));
  const otros = FORMATOS_GUION.map((f) => f.id).filter((f) => !propios.includes(f)), lista: FormatoId[] = [], extra = new Set<FormatoId>();
  for (const [grupo, esExtra] of [[propios, false], [otros, true]] as const)
    for (let v = 0; v < tope && lista.length < n; v++) for (const f of grupo) if (lista.length < n) { lista.push(f); if (esExtra) extra.add(f); }
  return { lista, extra: [...extra] };
}

// --- La ficha: sin estos datos el motor no escribe -----------------------------------
export interface FichaMotor { marca: string; texto: string; campos: Record<string, string>; avatares: string[]; angulos: string[]; objeciones: string }
const porConfirmar = (t: string) => /por confirmar|confirmar si|en prueba|pendiente/i.test(t);
export function faltaEnFicha(f: Pick<FichaMotor, 'campos' | 'avatares' | 'angulos' | 'objeciones'> | null, p?: Pick<Pedido, 'oferta' | 'objetivo'>): { dato: string; pregunta: string }[] {
  if (!f) return [{ dato: 'ficha', pregunta: 'Esta marca todavía no tiene ficha. Créala en el Estudio IA.' }];
  const c = f.campos, r: { dato: string; pregunta: string }[] = [], vacio = (x?: string) => !String(x ?? '').trim();
  if (vacio(c.resumen)) r.push({ dato: 'producto', pregunta: '¿Qué es el producto, qué hace y cuánto cuesta?' });
  if (p?.objetivo !== 'organico' && vacio(p?.oferta)) {
    if (vacio(c.oferta)) r.push({ dato: 'oferta', pregunta: '¿Cuál es la oferta vigente, con su número?' });
    else if (porConfirmar(c.oferta)) r.push({ dato: 'oferta', pregunta: 'La oferta de la ficha dice que falta confirmarla. ¿Cuál es la vigente hoy?' });
  }
  if (vacio(c.avatares) && !f.avatares.length) r.push({ dato: 'avatares', pregunta: '¿A quién le vendes? Con nombre, edad y situación.' });
  if (!f.angulos.length && vacio(c.notas)) r.push({ dato: 'ángulos', pregunta: '¿Qué ángulos quieres probar?' });
  if (vacio(f.objeciones)) r.push({ dato: 'objeciones', pregunta: '¿Qué te dicen los que no compran?' });
  if (vacio(c.prohibido)) r.push({ dato: 'prohibido', pregunta: '¿Qué palabras y promesas no se pueden usar?' });
  return r;
}

// --- Revisión sin IA: si falla, se reescribe aunque la nota sea alta ------------------
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const palabrasDe = (t: string) => (String(t ?? '').match(/[\p{L}\p{N}$%]+/gu) ?? []).length;
export function fallas(g: Pick<Guion, 'bloques' | 'plan' | 'oferta' | 'cierre' | 'duracion'>, p: Pick<Pedido, 'objetivo' | 'cierre' | 'cierreTexto'>): string[] {
  const b = g.bloques, f: string[] = [], D = g.duracion, car = g.plan.formato === 'carrusel', meme = g.plan.formato === 'meme';
  if (b.length < 3) return ['El guion tiene menos de 3 bloques.'];
  const es = (re: RegExp) => b.findIndex((x) => re.test(plano(x.funcion)));
  if (b[0].desde !== 0 || !b[0].texto.trim()) f.push(car ? 'La lámina 1 no trae el hook escrito.' : 'El primer bloque no empieza en 0 con texto en pantalla.');
  if (!car) {
    if (b[0].hasta > 3) f.push(`El hook tarda ${b[0].hasta} s: debe caer en los primeros 2, 3 como máximo.`);
    for (const [i, x] of b.entries()) { const v = palabrasDe(x.voz) / Math.max(0.1, x.hasta - x.desde); if (v > 3.6) f.push(`Bloque ${i + 1}: ${palabrasDe(x.voz)} palabras no caben en ${(x.hasta - x.desde).toFixed(1)} s.`); }
  }
  if (!car && !meme) { const r = es(/re-?hook|giro|segundo golpe/); if (r < 0) f.push('Falta el re-hook a la mitad.'); else if (b[r].desde / D < 0.33 || b[r].desde / D > 0.62) f.push(`El re-hook cae al ${Math.round((100 * b[r].desde) / D)}% del guion: va cerca de la mitad.`); }
  const of = es(/oferta/);
  if (p.objetivo === 'anuncio') { if (of < 0 || !g.oferta.trim()) f.push('Falta la oferta, dicha dentro de la historia.'); else if (of === b.length - 1) f.push('La oferta aparece por primera vez en el último bloque.'); }
  else if (of >= 0 || g.oferta.trim()) f.push('Es orgánico y trae oferta.');
  const fin = plano(`${b.at(-1)!.voz} ${b.at(-1)!.texto} ${g.cierre}`);
  if (p.cierre === 'clic' && !/\bclic\b|\btoca\b|\bpica/.test(fin)) f.push('El cierre no dice que le den clic.');
  if (p.cierre === 'carrito' && !/carrito/.test(fin)) f.push('El cierre no menciona el carrito.');
  if ((p.cierre === 'propio' || p.cierre === 'palabra') && p.cierreTexto.trim() && !palabrasClave(p.cierreTexto).every((w) => fin.includes(w))) f.push('El cierre no usa las palabras que diste.');
  return f;
}
const palabrasClave = (t: string) => (plano(t).match(/[a-z0-9]{4,}/g) ?? []).slice(0, 12);
export const avisosDe = (g: Pick<Guion, 'bloques' | 'hooks' | 'oferta' | 'cierre'>, marca: string) => revisarTextos([...g.bloques.flatMap((b) => [b.voz, b.texto]), ...g.hooks, g.oferta, g.cierre], marca);
export const bajas = (n: Notas | null) => (n ? (Object.keys(EJES) as Eje[]).filter((k) => n[k].nota < MINIMA) : []);
export const promedio = (n: Notas) => Math.round(((Object.keys(EJES) as Eje[]).reduce((s, k) => s + n[k].nota, 0) / 4) * 10) / 10;

/** Los ángulos que se repiten más de lo permitido. */
export function repetidos(planes: Pick<Plan, 'angulo'>[]): string[] {
  const c = new Map<string, number>(), tope = topeIguales(planes.length);
  for (const p of planes) { const k = plano(p.angulo).replace(/[^a-z0-9]/g, ''); c.set(k, (c.get(k) ?? 0) + 1); }
  return [...c].filter(([, n]) => n > tope).map(([k]) => k);
}

// --- Regla 5X: 700 mil vistas Y 5 veces los seguidores --------------------------------
export const esOutlier = (o: Pick<Outlier, 'vistas' | 'seguidores'>) => o.vistas >= 700_000 && o.seguidores > 0 && o.vistas >= 5 * o.seguidores;

export const nombreGuion = (g: Guion, l: Pick<Lote, 'tanda'>) => mintAdName({ angleCode: g.plan.angulo, batchNumber: l.tanda, awareness: g.plan.conciencia, format: formatoDe(g.plan.formato)?.codigo ?? 'VIDEO', hook: g.plan.hook, version: g.version });
export const numerosRef = (r: Referencia) => r.tipo === 'outlier' ? `${((r.vistas ?? 0) / 1e6).toFixed(1)} M de vistas, ${((r.vistas ?? 0) / Math.max(1, r.seguidores ?? 1)).toFixed(1)} veces sus seguidores` : r.tipo === 'guardada' ? 'guardada como referencia, sin números nuestros' : `$${Math.round(r.gasto ?? 0).toLocaleString('es-MX')} en 30 días · ROAS ${r.roas ?? '—'} · hook ${r.hook ?? '—'}% · hold ${r.hold ?? '—'}%`;
export function copiarGuionMotor(g: Guion, l: Lote): string {
  const f = formatoDe(g.plan.formato), r = l.referencias.find((x) => x.id === g.plan.referencia), car = f?.id === 'carrusel';
  const cuerpo = car ? g.bloques.map((b, i) => `Lámina ${i + 1} · ${b.funcion}\n   Se ve: ${b.se_ve}\n   Texto: ${b.texto}${b.voz ? `\n   Apoyo: ${b.voz}` : ''}`).join('\n') : guionTexto(g.bloques);
  return [nombreGuion(g, l), `${f?.nombre} · ${car ? `${g.bloques.length} láminas` : `${g.duracion} s`} · ${g.plan.avatar} · ${CONCIENCIA[g.plan.conciencia] ?? g.plan.conciencia}`, '', cuerpo, '',
    g.oferta && `Oferta: ${g.oferta}`, `Cierre: ${g.cierre}`, g.hooks.length && `Otros inicios:\n${g.hooks.map((h) => `- ${h}`).join('\n')}`, g.tomas.length && `Tomas que hacen falta:\n${g.tomas.map((t) => `- ${t}`).join('\n')}`,
    `Estructura tomada de: ${r ? `${r.nombre} (${numerosRef(r)})` : 'método base'}\nFórmula: ${g.plan.formula}`, g.notas && `Calificación: ${(Object.keys(EJES) as Eje[]).map((k) => `${EJES[k]} ${g.notas![k].nota}`).join(' · ')}`].filter((x) => typeof x === 'string').join('\n');
}
export function limpiarPedidoMotor(x: unknown): Pedido {
  const o = (x ?? {}) as Record<string, unknown>, t = (k: string, n: number) => (typeof o[k] === 'string' ? (o[k] as string).trim().slice(0, n) : '');
  const objetivo: Objetivo = o.objetivo === 'organico' ? 'organico' : 'anuncio', c = cierreDe(String(o.cierre ?? ''));
  const num = (v: unknown) => Math.max(0, Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0));
  return { cantidad: Math.max(1, Math.min(MAX_LOTE, Math.round(Number(o.cantidad) || 5))), formatos: (Array.isArray(o.formatos) ? o.formatos : []).filter((f): f is FormatoId => Boolean(formatoDe(String(f)))), objetivo,
    cierre: c?.para.includes(objetivo) ? c.id : objetivo === 'anuncio' ? 'clic' : 'pregunta', cierreTexto: t('cierreTexto', 200), tema: t('tema', 1500), avatar: t('avatar', 200), oferta: t('oferta', 500), nota: t('nota', 800),
    outliers: (Array.isArray(o.outliers) ? o.outliers : []).slice(0, 20).map((y) => { const z = (y ?? {}) as Record<string, unknown>; return { link: String(z.link ?? '').trim().slice(0, 300), vistas: num(z.vistas), seguidores: num(z.seguidores), texto: String(z.texto ?? '').trim().slice(0, 3000) }; }).filter((y) => y.texto.length > 20) };
}
/** Cerca de lo que cuesta un lote con la clave de la app: planear, escribir, calificar y una reescritura parcial. */
export const costoMotor = (n: number) => 0.12 + n * 0.09;
