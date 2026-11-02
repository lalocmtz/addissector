// =============================================================================
// Diagnóstico de la cuenta — lo que harían Sam Piliero y Charley Tichenor si
// estuvieran al frente, en reglas deterministas. Sin IA: mismos datos, mismo
// diagnóstico, todos los días.
//
//   Sam  (The Moonlighters): CBO de prospección + lotes. Ganador = ≥ 5% del
//        gasto de 14–30 d y arriba del KPI. Potencial alto / bajo. No pausar al
//        que más gasta: topar. Subir presupuesto solo si 30/14/7/3 están arriba
//        del King Goal, en saltos según qué tan arriba, cada 7–14 días.
//   Charley (Disrupter Academy): 4PI (gasto, frecuencia diaria, CPM, costo por
//        resultado) para leer el rol de cada anuncio; anillos olímpicos (cada
//        anuncio en el trabajo para el que se hizo); 3:2:2 para reemplazar el
//        eslabón más débil; escalar 5% varias veces por semana, nunca el mismo
//        día que cambias creativo.
//
// Todo sale de computeHoy (src/lib/hoy.ts). Esta capa no lee la base.
// =============================================================================

import type { Economics } from '@/lib/meta';
import { LUCES, ROL_INFO, ROL_LABEL, type Luz, type Rol, type Umbrales } from '@/lib/semaforo';

export type Formato = 'video' | 'estatico';
export type Fuente = 'Sam' | 'Charley' | 'Ambos';
export type Severidad = 'alta' | 'media' | 'baja';
export type Area = 'presupuesto' | 'embudo' | 'creativos' | 'estructura' | 'pruebas';
export type Paso = 'hook' | 'cuerpo' | 'pagina' | 'oferta' | 'replicar' | 'formato';

export interface MetricasAd {
  spend: number; purchases: number | null; roas: number | null; cpa: number | null;
  cpm: number | null; ctr: number | null; cvr: number | null; hook: number | null; freq: number | null;
  roasIncr: number | null;
}
export interface AdDiag {
  ad_id: string; nombre: string; campana: string | null; conjunto: string | null;
  luz: Luz; cayendo: boolean; share14: number; share7: number;
  rol: Rol | null; formato: Formato; familia: string; nuevo: boolean;
  d14: MetricasAd | null; d7: MetricasAd | null;
}
export interface VentanaDiag {
  id: string; spend: number; roas: number | null; roasIncr: number | null; cpa: number | null;
  cpm: number | null; ctr: number | null; cvr: number | null; hook: number | null; freq: number | null;
}

export interface Hallazgo {
  id: string; severidad: Severidad; area: Area; fuente: Fuente;
  titulo: string; detalle: string; accion: string;
}
export interface RolResumen {
  rol: Rol; label: string; trabajo: string; formatosIdeales: string; seJuzga: string;
  share: number; rango: [number, number]; estado: 'bajo' | 'ok' | 'alto';
  anuncios: number; spend: number; roas: number | null; cpa: number | null; cpm: number | null;
  cpmVsCuenta: number | null; costo1000: number | null; ctr: number | null; cvr: number | null; hook: number | null;
  video: number; estatico: number; familiaTop: { nombre: string; share: number } | null;
  ganadores: number; top: { ad_id: string; nombre: string; share: number; roas: number | null; luz: Luz }[];
}
export interface Hueco { id: string; rol: Rol | null; titulo: string; porque: string; queHacer: string; fuente: Fuente }
export interface Iteracion {
  ad_id: string; nombre: string; luz: Luz; luzTitulo: string; rol: Rol | null; formato: Formato;
  prioridad: 1 | 2 | 3; paso: Paso; porque: string; queHacer: string;
  share14: number; roas14: number | null; hook: number | null; ctr: number | null; cvr: number | null; cpm: number | null;
}
export interface Consejo { tema: string; sam: string; charley: string; juntos: string }

const r2 = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));
const mx = (n: number | null | undefined) => (n == null ? '—' : `$${Math.round(n).toLocaleString('es-MX')}`);
const pc = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 100)}%`);
const p1 = (n: number | null | undefined) => (n == null ? '—' : `${n.toFixed(1)}%`);
const ratio = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null && b > 0 ? a / b : null);

// --- Lectura del nombre ------------------------------------------------------

/** Video o estático. El nombre manda (STATIC/ESTÁTICO/VIDEO); luego el tipo del
 *  asset; si no, un hook rate casi nulo delata un estático. */
export function formatoDe(nombre: string, kind: string | null, hookRate: number | null): Formato {
  const n = nombre.toUpperCase();
  if (/STATIC|EST[AÁ]TIC|IMAGEN|\bIMG\b|CARRUSEL|CAROUSEL/.test(n)) return 'estatico';
  if (/VIDEO|\bVID/.test(n)) return 'video';
  if (kind === 'image') return 'estatico';
  if (kind === 'video') return 'video';
  return hookRate != null && hookRate < 2 ? 'estatico' : 'video';
}

/** Familia de concepto leída del nombre: quita copias, prefijos de iteración y
 *  fechas. "IT | OSCAR 23 | 2 AGO | F" y "OSCAR 23 | 2 AGO - Copia 2" → "OSCAR 23";
 *  "#102-08| ITERATION| VS" → "#102"; "B22_K" → "B22"; "FI-004-A10" → "FI-004". */
export function familiaDe(nombre: string): string {
  let n = nombre.toUpperCase().replace(/\s+-\s+COPIA(\s+\d+)?/g, '').trim();
  for (let i = 0; i < 3; i++) n = n.replace(/^(IT|ITERACI[OÓ]N|ITERATION|WINNER\s*\d*|CC|NUEVO)\s*\|\s*/, '').trim();
  const esFecha = (x: string) => /^\d{1,2}\s+(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC)$/.test(x);
  const seg = n.split('|').map((x) => x.trim()).filter((x) => x && !esFecha(x))[0] ?? n;
  let m = seg.match(/^#(\d+)-/);
  if (m) return `#${m[1]}`;
  m = seg.match(/^([A-Z]+-\d+)-/);
  if (m) return m[1];
  m = seg.match(/^(.+?)_/);
  if (m) return m[1].trim();
  const limpio = seg.replace(/\s+/g, ' ');
  const sinFecha = limpio.replace(/\s+\d{1,2}\s+(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC)\b.*$/, '').trim();
  // "OSCAR 3 OCT" no es "OSCAR": si quitar la fecha se lleva el número, se queda.
  return sinFecha && (/\d/.test(sinFecha) || !/\d/.test(limpio)) ? sinFecha : limpio;
}

// --- Motor -------------------------------------------------------------------

export function diagnosticar(input: {
  anuncios: AdDiag[];
  cuenta: Record<string, VentanaDiag | undefined>;
  eco: Economics & { targetCpa: number | null };
  u: Umbrales;
  estructura: { porConjunto: number | null };
}) {
  const { anuncios, cuenta, eco, u } = input;
  const d3 = cuenta.d3, d7 = cuenta.d7, d14 = cuenta.d14, d30 = cuenta.d30;
  const cpa = u.cpa;
  const gasto14 = d14?.spend ?? 0;
  const gastoDia = (d7?.spend ?? 0) / 7;
  const hookBueno: number | null = eco.hook.good, hookMalo: number | null = eco.hook.bad;
  const conJuicio = anuncios.filter((a) => a.luz !== 'sin_juicio');
  const dolores: Hallazgo[] = [];
  const add = (h: Hallazgo) => dolores.push(h);

  // --- Embudo por rol ---------------------------------------------------------
  const cpmCuenta = d14?.cpm ?? null;
  const roles: RolResumen[] = (Object.keys(ROL_INFO) as Rol[]).map((rol) => {
    const xs = anuncios.filter((a) => a.rol === rol && (a.d14?.spend ?? 0) > 0);
    const s = xs.reduce((t, a) => t + (a.d14?.spend ?? 0), 0);
    const sum = (f: (m: MetricasAd) => number | null | undefined) => xs.reduce((t, a) => t + (a.d14 ? f(a.d14) ?? 0 : 0), 0);
    const rev = sum((m) => (m.roas != null ? m.roas * m.spend : 0));
    const compras = sum((m) => m.purchases ?? 0);
    // CPM, CTR, CVR y hook ponderados por gasto: aproximación sin impresiones.
    const w = (f: (m: MetricasAd) => number | null) => {
      let num = 0, den = 0;
      for (const a of xs) { const v = a.d14 ? f(a.d14) : null; if (v != null) { num += v * a.d14!.spend; den += a.d14!.spend; } }
      return den > 0 ? num / den : null;
    };
    const cpm = w((m) => m.cpm), freq = w((m) => m.freq);
    const fams = new Map<string, number>();
    for (const a of xs) fams.set(a.familia, (fams.get(a.familia) ?? 0) + (a.d14?.spend ?? 0));
    const famTop = [...fams.entries()].sort((a, b) => b[1] - a[1])[0];
    const share = gasto14 > 0 ? s / gasto14 : 0;
    const info = ROL_INFO[rol];
    return {
      rol, label: ROL_LABEL[rol], trabajo: info.trabajo, formatosIdeales: info.formatos, seJuzga: info.seJuzga,
      share, rango: info.rango, estado: share < info.rango[0] ? 'bajo' : share > info.rango[1] ? 'alto' : 'ok',
      anuncios: xs.length, spend: s, roas: s > 0 ? rev / s : null, cpa: compras > 0 ? s / compras : null,
      cpm, cpmVsCuenta: ratio(cpm, cpmCuenta), costo1000: cpm != null && freq != null ? cpm * freq : null,
      ctr: w((m) => m.ctr), cvr: w((m) => m.cvr), hook: w((m) => m.hook),
      video: xs.filter((a) => a.formato === 'video').length, estatico: xs.filter((a) => a.formato === 'estatico').length,
      familiaTop: famTop && s > 0 ? { nombre: famTop[0], share: famTop[1] / s } : null,
      ganadores: xs.filter((a) => a.luz === 'escalar').length,
      top: [...xs].sort((a, b) => b.share14 - a.share14).slice(0, 4)
        .map((a) => ({ ad_id: a.ad_id, nombre: a.nombre, share: a.share14, roas: a.d14?.roas ?? null, luz: a.luz })),
    } satisfies RolResumen;
  });
  const R = Object.fromEntries(roles.map((r) => [r.rol, r])) as Record<Rol, RolResumen>;

  // --- Dolores: tendencia y presupuesto --------------------------------------
  const r3 = d3?.roas ?? null, r7 = d7?.roas ?? null, r14 = d14?.roas ?? null, r30 = d30?.roas ?? null;
  if (r7 != null && r7 < eco.breakeven) {
    add({ id: 'roas7', severidad: 'alta', area: 'presupuesto', fuente: 'Sam',
      titulo: `La semana no cubre el equilibrio: ROAS 7 d ${r2(r7)} vs ${r2(eco.breakeven)}`,
      detalle: `Cada peso que entra hoy pierde dinero. 14 d ${r2(r14)} · 30 d ${r2(r30)}.`,
      accion: 'Baja 15 a 20% el presupuesto de la CBO y no lances cambios de estructura hasta que el 7 d regrese.' });
  } else if (r3 != null && r3 < eco.breakeven) {
    add({ id: 'roas3', severidad: 'alta', area: 'presupuesto', fuente: 'Ambos',
      titulo: `Los últimos 3 días cayeron debajo del equilibrio (${r2(r3)} vs ${r2(eco.breakeven)})`,
      detalle: `El 7 d (${r2(r7)}) todavía aguanta. Tres días son ruido hasta que dejan de serlo.`,
      accion: 'No subas ni muevas nada hoy. Si mañana el 7 d cae debajo del equilibrio, baja 15–20%.' });
  } else if (r7 != null && r7 < eco.target) {
    add({ id: 'kg', severidad: 'media', area: 'presupuesto', fuente: 'Sam',
      titulo: `Arriba del equilibrio pero debajo del King Goal (7 d ${r2(r7)} vs ${r2(eco.target)})`,
      detalle: 'Hay margen, no hay permiso para escalar.',
      accion: 'Mantén el presupuesto. La palanca es creativa.' });
  }
  const cpm7 = d7?.cpm ?? null, cpm3 = d3?.cpm ?? null;
  const subeCpm = ratio(cpm7, cpmCuenta), subeCpm3 = ratio(cpm3, cpmCuenta);
  if ((subeCpm != null && subeCpm > 1.15) || (subeCpm3 != null && subeCpm3 > 1.2)) {
    add({ id: 'cpm', severidad: 'media', area: 'creativos', fuente: 'Charley',
      titulo: `El CPM sube: ${mx(cpm3)} (3 d) · ${mx(cpm7)} (7 d) vs ${mx(cpmCuenta)} (14 d)`,
      detalle: 'Meta cobra más cuando la experiencia empeora (anuncios cansados) o cuando sube la competencia en la subasta.',
      accion: 'Revisa si los que más gastan están cayendo; entra creativo nuevo arriba del embudo.' });
  }
  const f7 = d7?.freq ?? null;
  if (f7 != null && f7 > 1.3) {
    add({ id: 'freq', severidad: 'media', area: 'embudo', fuente: 'Charley',
      titulo: `La cuenta repite gente: frecuencia diaria 7 d de ${r2(f7)}`,
      detalle: 'Arriba de 1.3 la mayor parte del gasto va a gente que ya te vio.',
      accion: 'Faltan anuncios que alcancen gente nueva (arriba del embudo).' });
  }

  // --- Dolores: creativos -----------------------------------------------------
  const ganadores = anuncios.filter((a) => a.luz === 'escalar');
  if (ganadores.length === 0) {
    add({ id: 'sin-ganador', severidad: 'alta', area: 'creativos', fuente: 'Sam',
      titulo: 'No hay un solo ganador',
      detalle: `Ningún anuncio gasta ≥ 5% de los 14 d con ROAS arriba de ${r2(eco.target)}. La cuenta corre con anuncios que solo empatan.`,
      accion: 'Volumen: lotes nuevos cada semana, y los potenciales altos se iteran en el paso donde pierden.' });
  } else if (ganadores.length === 1) {
    const g = ganadores[0];
    add({ id: 'un-ganador', severidad: 'media', area: 'creativos', fuente: 'Sam',
      titulo: `Un solo ganador: ${g.nombre}`,
      detalle: `Se lleva ${pc(g.share14)} con ROAS ${r2(g.d14?.roas)}. Si se cansa, no hay quién lo reemplace.`,
      accion: 'Itera ese cuerpo con 3 hooks nuevos esta semana, en un lote nuevo.' });
  }
  const limitar = anuncios.filter((a) => a.luz === 'limitar');
  for (const a of limitar) {
    add({ id: `limitar-${a.ad_id}`, severidad: 'alta', area: 'creativos', fuente: 'Sam',
      titulo: `${a.nombre} se come ${pc(a.share14)} del gasto con ROAS ${r2(a.d14?.roas)}`,
      detalle: `Debajo del equilibrio (${r2(eco.breakeven)}). Es el que más pesa en el ROAS de la cuenta.`,
      accion: 'Tope de gasto a su conjunto (unos 20 puntos debajo de su parte actual) e itéralo; no lo pauses de golpe.' });
  }
  const gastoDebajo = conJuicio.filter((a) => (a.d14?.roas ?? 0) < eco.breakeven).reduce((t, a) => t + (a.d14?.spend ?? 0), 0);
  const pDebajo = gasto14 > 0 ? gastoDebajo / gasto14 : 0;
  if (pDebajo > 0.35) {
    add({ id: 'gasto-debajo', severidad: pDebajo > 0.5 ? 'alta' : 'media', area: 'creativos', fuente: 'Ambos',
      titulo: `${pc(pDebajo)} del gasto de 14 d está en anuncios debajo del equilibrio`,
      detalle: 'Con ese peso muerto, ningún ganador alcanza a jalar el promedio.',
      accion: 'Apaga lo que ya llegó al corte y topa los grandes; mete creativo nuevo para que Meta tenga a dónde mover el gasto.' });
  }
  const cayendo = anuncios.filter((a) => a.cayendo && (a.luz === 'escalar' || a.luz === 'potencial'));
  if (cayendo.length) {
    add({ id: 'fatiga', severidad: 'media', area: 'creativos', fuente: 'Charley',
      titulo: `Fatiga: ${cayendo.map((a) => a.nombre).slice(0, 3).join(', ')}`,
      detalle: 'Su ROAS de 7 d cae más de 20% contra el de 14. Los anuncios suben, bajan y se nivelan: el reemplazo tiene que estar listo antes.',
      accion: 'Itéralos ya; no esperes a que dejen de vender.' });
  }
  // Familia de concepto que domina.
  const fams = new Map<string, number>();
  for (const a of anuncios) fams.set(a.familia, (fams.get(a.familia) ?? 0) + (a.d14?.spend ?? 0));
  const famOrden = [...fams.entries()].sort((a, b) => b[1] - a[1]);
  if (famOrden[0] && gasto14 > 0 && famOrden[0][1] / gasto14 > 0.4) {
    add({ id: 'familia', severidad: 'media', area: 'creativos', fuente: 'Charley',
      titulo: `La cuenta depende de una familia: ${famOrden[0][0]} (${pc(famOrden[0][1] / gasto14)} del gasto)`,
      detalle: 'Las variaciones de producción (recorte, color, fondo) no son conceptos nuevos. Si esa idea se cansa, se cae todo.',
      accion: 'El próximo lote tiene que ser un concepto distinto, no otra versión del mismo.' });
  }

  // --- Dolores: embudo --------------------------------------------------------
  if (R.arriba.share < R.arriba.rango[0]) {
    add({ id: 'poco-arriba', severidad: 'media', area: 'embudo', fuente: 'Charley',
      titulo: `Poco arriba del embudo: ${pc(R.arriba.share)} del gasto (sano: ${pc(R.arriba.rango[0])}+)`,
      detalle: 'Sin gente nueva entrando, cada aumento de presupuesto empeora los resultados (problema de escala).',
      accion: `Crea para arriba: ${ROL_INFO.arriba.formatos}` });
  }
  const abajoRt = R.abajo.share + R.retargeting.share;
  if (abajoRt > 0.45) {
    add({ id: 'mucho-abajo', severidad: 'alta', area: 'embudo', fuente: 'Charley',
      titulo: `La cuenta vive de gente que ya te conoce: ${pc(abajoRt)} abajo + retargeting`,
      detalle: 'Los velocistas dan flujo rápido pero se acaban su audiencia. Escalar así rompe.',
      accion: 'Mete maratonistas: anuncios de arriba que alcancen gente nueva barata.' });
  } else if (abajoRt < 0.08 && gasto14 > 0) {
    add({ id: 'poco-abajo', severidad: 'media', area: 'embudo', fuente: 'Charley',
      titulo: `Casi nada cierra: ${pc(abajoRt)} abajo + retargeting`,
      detalle: 'Mucha gente entra y nadie la convierte (problema de eficiencia).',
      accion: `Crea para abajo: ${ROL_INFO.abajo.formatos}` });
  }
  if (R.retargeting.share > R.retargeting.rango[1]) {
    add({ id: 'mucho-rt', severidad: 'media', area: 'embudo', fuente: 'Charley',
      titulo: `Retargeting en ${pc(R.retargeting.share)} del gasto`,
      detalle: 'Arriba de ~15% la cuenta se come a su propia audiencia caliente.',
      accion: 'No subas lo que tiene frecuencia diaria > 1.35; el crecimiento viene de arriba.' });
  }
  if (R.medio.share < R.medio.rango[0] && gasto14 > 0) {
    add({ id: 'poco-medio', severidad: 'baja', area: 'embudo', fuente: 'Charley',
      titulo: `El medio está vacío: ${pc(R.medio.share)} del gasto`,
      detalle: 'Nada aclara el valor entre el primer contacto y la compra.',
      accion: `Crea para el medio: ${ROL_INFO.medio.formatos}` });
  }
  if (R.arriba.cpmVsCuenta != null && R.arriba.cpmVsCuenta > 1.0) {
    add({ id: 'cpm-arriba', severidad: 'media', area: 'embudo', fuente: 'Charley',
      titulo: `Arriba del embudo sale más caro que el promedio (CPM ${mx(R.arriba.cpm)} vs ${mx(cpmCuenta)})`,
      detalle: 'Meta premia con el CPM más barato al anuncio que da buena experiencia a desconocidos. Si arriba es caro, el anuncio no está haciendo su trabajo.',
      accion: 'Hooks de problema, más nativos y menos de venta, en los anuncios de arriba.' });
  }

  // --- Dolores: estructura y pruebas ------------------------------------------
  const conTope = [...new Set(anuncios.filter((a) => (a.d7?.spend ?? 0) > 0 && /COST\s*CAP|BID\s*CAP|\bCAP\s*\d/i.test(a.campana ?? '')).map((a) => a.campana!))];
  if (conTope.length) {
    add({ id: 'cost-cap', severidad: 'media', area: 'estructura', fuente: 'Sam',
      titulo: `Hay campañas con tope de costo: ${conTope.join(', ')}`,
      detalle: 'Sam no usa cost cap ni bid cap hasta un volumen muy alto, y nunca mezclado con la campaña de mayor volumen: le quita entrega a la CBO.',
      accion: 'Pausa la campaña con tope y deja que esos anuncios compitan en su lote normal.' });
  }
  if ((input.estructura.porConjunto ?? 0) > 8) {
    add({ id: 'por-conjunto', severidad: 'baja', area: 'estructura', fuente: 'Sam',
      titulo: `Demasiados anuncios por conjunto (${r2(input.estructura.porConjunto)})`,
      detalle: 'Arriba de 8 el gasto se queda en 1 o 2 y el resto nunca se prueba.',
      accion: 'Lotes de 4 a 8 anuncios; nunca agregues anuncios a un conjunto viejo.' });
  }
  const gastoNuevo7 = anuncios.filter((a) => a.nuevo).reduce((t, a) => t + (a.d7?.spend ?? 0), 0);
  const pNuevo = (d7?.spend ?? 0) > 0 ? gastoNuevo7 / d7!.spend : 0;
  const nuevos = anuncios.filter((a) => a.nuevo);
  if (pNuevo < 0.05) {
    add({ id: 'sin-prueba', severidad: 'media', area: 'pruebas', fuente: 'Ambos',
      titulo: `Casi nada del gasto va a creativo nuevo (${pc(pNuevo)} en 7 d)`,
      detalle: 'Sin pruebas no hay reemplazos: cuando los actuales se cansen no habrá a quién pasar el gasto.',
      accion: `Lanza un lote con gasto mínimo de ${mx(cpa)}/día por 7 días.` });
  } else if (pNuevo > 0.3) {
    add({ id: 'mucha-prueba', severidad: 'media', area: 'pruebas', fuente: 'Sam',
      titulo: `${pc(pNuevo)} del gasto de 7 d está en anuncios nuevos`,
      detalle: 'La suma de gastos mínimos de los lotes no debe pasar de 20% del presupuesto: le estás quitando aire a lo que ya vende.',
      accion: 'No lances más lotes hasta que los actuales cumplan sus 7 días.' });
  }

  // --- Huecos: qué anuncios faltan --------------------------------------------
  const huecos: Hueco[] = [];
  for (const r of roles) {
    if (r.estado === 'bajo') {
      huecos.push({ id: `rol-${r.rol}`, rol: r.rol, fuente: 'Charley',
        titulo: `Faltan anuncios para ${r.label.toLowerCase()}`,
        porque: `${pc(r.share)} del gasto; sano: ${pc(r.rango[0])}–${pc(r.rango[1])}. Trabajo: ${r.trabajo.toLowerCase()}`,
        queHacer: r.formatosIdeales });
    }
    if (r.share >= 0.08 && r.estatico === 0) {
      const que = r.rol === 'arriba' ? 'Estático de producto limpio, sin texto de venta: el estático que más alcanza.'
        : r.rol === 'medio' ? 'Estáticos de recordatorio (antes/después, comparativo, razones para creer) y estáticos animados: un zoom o un paneo, el texto quieto.'
        : r.rol === 'abajo' ? 'Estático de oferta directa: precio, garantía y urgencia en un solo cuadro.'
        : 'Estático de reseña o testimonio.';
      huecos.push({ id: `est-${r.rol}`, rol: r.rol, fuente: 'Charley', titulo: `${r.label}: cero estáticos`, porque: `Todo el ${r.label.toLowerCase()} es video.`, queHacer: que });
    }
    if (r.share >= 0.08 && r.video === 0) {
      huecos.push({ id: `vid-${r.rol}`, rol: r.rol, fuente: 'Charley', titulo: `${r.label}: cero videos`, porque: 'El movimiento carga emoción e historia; sin video el alcance se limita.',
        queHacer: r.rol === 'arriba' ? 'UGC que abra con el problema.' : r.rol === 'medio' ? 'Demo de cómo funciona.' : 'Explicativo largo o testimonio en video.' });
    }
    if (r.familiaTop && r.anuncios >= 2 && r.familiaTop.share > 0.6 && r.share >= 0.1) {
      huecos.push({ id: `fam-${r.rol}`, rol: r.rol, fuente: 'Charley',
        titulo: `${r.label} depende de un solo concepto: ${r.familiaTop.nombre} (${pc(r.familiaTop.share)})`,
        porque: 'Una sola idea cargando un anillo entero. Las versiones del mismo concepto no cuentan como respaldo.',
        queHacer: `Un concepto distinto con el mismo trabajo: ${r.formatosIdeales}` });
    }
    if (r.share >= 0.1 && r.ganadores === 0 && !r.top.some((t) => (t.roas ?? 0) >= eco.target)) {
      huecos.push({ id: `kg-${r.rol}`, rol: r.rol, fuente: 'Sam',
        titulo: `${r.label}: ningún anuncio arriba del King Goal`,
        porque: `Gasta ${pc(r.share)} con ROAS ${r2(r.roas)}.`,
        queHacer: 'Itera el de más gasto de ese rol en el paso donde pierde (ver "Qué iterar").' });
    }
  }

  // --- Qué iterar -------------------------------------------------------------
  const ctrC = d14?.ctr ?? null, cvrC = d14?.cvr ?? null;
  const pasoDe = (a: AdDiag): { paso: Paso; porque: string; queHacer: string } => {
    const m = a.d14!;
    const cpmR = ratio(m.cpm, cpmCuenta), ctrR = ratio(m.ctr, ctrC), cvrR = ratio(m.cvr, cvrC);
    if (cpmR != null && cpmR > 1.25) {
      return { paso: 'hook', porque: `Meta lo cobra caro: CPM ${mx(m.cpm)} vs ${mx(cpmCuenta)} de la cuenta (+${Math.round((cpmR - 1) * 100)}%).`,
        queHacer: 'Primeros 3 segundos nuevos y más nativos (menos anuncio, más contenido). Mismo cuerpo.' };
    }
    if (ctrR != null && ctrR < 0.8) {
      if (a.formato === 'video' && m.hook != null && hookMalo != null && m.hook < hookMalo) {
        return { paso: 'hook', porque: `No detiene: hook ${p1(m.hook)} (malo < ${p1(hookMalo)}) y clic ${p1(m.ctr)} vs ${p1(ctrC)}.`, queHacer: '3 hooks nuevos que abran con el problema; corta los primeros 3 s actuales.' };
      }
      return { paso: 'cuerpo', porque: `Detiene pero no da razón para hacer clic: clic ${p1(m.ctr)} vs ${p1(ctrC)} de la cuenta.`, queHacer: 'Cuerpo nuevo: promesa más clara y CTA con la oferta al final. Conserva el hook.' };
    }
    if (cvrR != null && cvrR < 0.8) {
      return { paso: 'pagina', porque: `Hace clic pero no compra: conversión ${p1(m.cvr)} vs ${p1(cvrC)} de la cuenta.`, queHacer: 'La promesa del anuncio no coincide con la página u oferta: alinea el mensaje o mándalo a otra página.' };
    }
    return { paso: 'oferta', porque: `El embudo está parejo con la cuenta (CPM ${mx(m.cpm)}, clic ${p1(m.ctr)}, conversión ${p1(m.cvr)}); solo es caro.`, queHacer: 'Prueba otra oferta o ángulo con el mismo formato (p. ej. compra 2 llévate 3 o garantía al frente).' };
  };
  const iterar: Iteracion[] = [];
  const base = (a: AdDiag) => ({
    ad_id: a.ad_id, nombre: a.nombre, luz: a.luz, luzTitulo: LUCES[a.luz].titulo, rol: a.rol, formato: a.formato,
    share14: a.share14, roas14: a.d14?.roas ?? null, hook: a.d14?.hook ?? null, ctr: a.d14?.ctr ?? null, cvr: a.d14?.cvr ?? null, cpm: a.d14?.cpm ?? null,
  });
  for (const a of anuncios) {
    if (!a.d14) continue;
    if (a.luz === 'escalar') {
      iterar.push({ ...base(a), prioridad: 1, paso: 'replicar',
        porque: `Ganador: ${pc(a.share14)} del gasto con ROAS ${r2(a.d14.roas)}${a.cayendo ? ', y ya empieza a caer' : ''}.`,
        queHacer: `Sam: mismo cuerpo con 3 hooks nuevos. Charley: un 3:2:2 del mismo concepto en ${a.formato === 'video' ? 'estático' : 'video'} para el mismo rol.` });
    } else if (a.luz === 'potencial' || a.luz === 'limitar') {
      iterar.push({ ...base(a), prioridad: a.luz === 'limitar' ? 1 : 2, ...pasoDe(a) });
    } else if (a.luz === 'iterar' && a.rol !== 'retargeting') {
      // Retargeting (catálogo, recordatorios) no se arregla con hooks.
      const hookAlto = a.formato === 'video' && a.d14.hook != null && hookBueno != null && a.d14.hook >= hookBueno;
      iterar.push({ ...base(a), prioridad: 3, paso: hookAlto ? 'formato' : 'hook',
        porque: `Convierte (ROAS ${r2(a.d14.roas)}, conversión ${p1(a.d14.cvr)}) con solo ${pc(a.share14)} del gasto.`,
        queHacer: hookAlto ? 'Su hook ya es bueno: llévalo a otro formato o a un rol distinto.' : 'Injértale los hooks que más detienen de la cuenta sobre este mismo cuerpo.' });
    }
  }
  iterar.sort((a, b) => a.prioridad - b.prioridad || b.share14 - a.share14);

  // Injertos: hooks que detienen + cuerpos que convierten.
  // Una sola pieza por familia (la de más gasto): una copia no es otro donante.
  const unoPorFamilia = (xs: AdDiag[]) => {
    const vistos = new Set<string>();
    return [...xs].sort((a, b) => (b.d14?.spend ?? 0) - (a.d14?.spend ?? 0)).filter((a) => !vistos.has(a.familia) && vistos.add(a.familia));
  };
  const conDatos = unoPorFamilia(anuncios.filter((a) => a.d14 && a.d14.spend >= u.juicio));
  const hooks = conDatos.filter((a) => a.formato === 'video' && a.d14!.hook != null)
    .sort((a, b) => (b.d14!.hook ?? 0) - (a.d14!.hook ?? 0)).slice(0, 4)
    .map((a) => ({ ad_id: a.ad_id, nombre: a.nombre, hook: a.d14!.hook, cvr: a.d14!.cvr, share: a.share14 }));
  const cuerpos = conDatos.filter((a) => a.d14!.cvr != null && (a.d14!.purchases ?? 0) >= 3)
    .sort((a, b) => (b.d14!.cvr ?? 0) - (a.d14!.cvr ?? 0)).slice(0, 4)
    .map((a) => ({ ad_id: a.ad_id, nombre: a.nombre, hook: a.d14!.hook, cvr: a.d14!.cvr, roas: a.d14!.roas, share: a.share14 }));
  const hookIds = new Set(hooks.map((h) => h.ad_id));
  const injertoUtil = hooks.length > 0 && cuerpos.some((c) => !hookIds.has(c.ad_id));
  if (injertoUtil && hooks[0] && cuerpos[0] && hooks[0].ad_id !== cuerpos[0].ad_id) {
    add({ id: 'injerto', severidad: 'baja', area: 'creativos', fuente: 'Ambos',
      titulo: 'Los que detienen no son los que convierten',
      detalle: `${hooks[0].nombre} detiene (hook ${p1(hooks[0].hook)}) pero convierte ${p1(hooks[0].cvr)}; ${cuerpos[0].nombre} convierte ${p1(cuerpos[0].cvr)}.`,
      accion: `Injerta el hook de ${hooks[0].nombre} sobre el cuerpo de ${cuerpos[0].nombre}.` });
  }

  // --- Presupuesto: Sam y Charley --------------------------------------------
  const ventanasSam = [['30 d', r30], ['14 d', r14], ['7 d', r7], ['3 d', r3]] as const;
  const fallan = ventanasSam.filter(([, r]) => r == null || r < eco.target);
  const i7 = d7?.roasIncr ?? null;
  const incrOk = i7 == null || i7 >= eco.breakeven;
  const minR = Math.min(...ventanasSam.map(([, r]) => r ?? 0));
  const samSi = fallan.length === 0 && incrOk;
  const salto = minR >= eco.target * 1.5 ? '+50% (hasta duplicar)' : minR >= eco.target * 1.2 ? '+20 a 30%' : '+5 a 10%';
  const samTxt = samSi
    ? `Todas las ventanas arriba de ${r2(eco.target)} (la más baja ${r2(minR)}): sube ${salto} y espera 7 a 14 días antes del siguiente salto.`
    : `No: ${fallan.map(([w, r]) => `${w} ${r2(r)}`).join(', ') || ''}${fallan.length ? ` debajo de ${r2(eco.target)}` : ''}${!incrOk ? `${fallan.length ? '; ' : ''}incremental 7 d ${r2(i7)} no cubre el equilibrio` : ''}.`;
  const estable = r3 != null && r7 != null && r7 > 0 && r3 / r7 >= 0.9 && r7 >= eco.target;
  const charleyTxt = estable
    ? 'Campaña estable: +5% hasta tres veces por semana, nunca el mismo día que lanzas o cambias creativo.'
    : `Primero estabilidad: ${r7 != null && r7 < eco.target ? `el 7 d (${r2(r7)}) no llega al objetivo` : `el 3 d (${r2(r3)}) se separa del 7 d (${r2(r7)})`}. Estabiliza el creativo con 3:2:2 y luego escala.`;
  const bajar = r7 != null && r7 < eco.breakeven;
  const juntosPres = samSi && estable
    ? `Sube ${salto === '+5 a 10%' ? '5–10%' : '10%'} hoy y nada más; el siguiente salto en 7 días si todo sigue arriba de ${r2(eco.target)}. No lances creativo el mismo día.`
    : bajar ? `Baja 15–20% la CBO: el 7 d (${r2(r7)}) está debajo del equilibrio (${r2(eco.breakeven)}).`
    : 'No toques el presupuesto. Todo el esfuerzo va a creativo.';
  const presupuesto = { subir: samSi && estable, bajar, porque: juntosPres };

  // --- Pruebas ----------------------------------------------------------------
  // Sam: la suma de mínimos de los lotes ≤ 20% del presupuesto de la CBO de
  // prospección. Se toma la campaña con más gasto en 7 d como esa CBO.
  const porCampana = new Map<string, number>();
  for (const a of anuncios) if (a.campana) porCampana.set(a.campana, (porCampana.get(a.campana) ?? 0) + (a.d7?.spend ?? 0));
  const cbo = [...porCampana.entries()].sort((a, b) => b[1] - a[1])[0];
  const cboDia = cbo ? cbo[1] / 7 : gastoDia;
  const lotesPosibles = cpa > 0 ? Math.max(0, Math.floor((cboDia * 0.2) / cpa)) : 0;
  const pruebas = {
    gastoDia, cbo: cbo?.[0] ?? null, cboDia, minimoLote: cpa, lotesPosibles, pctNuevo: pNuevo,
    nuevos: nuevos.length,
    nuevosConVenta: nuevos.filter((a) => (a.d14?.purchases ?? 0) > 0).length,
    nuevosBuenos: nuevos.filter((a) => a.luz === 'escalar' || a.luz === 'iterar' || a.luz === 'potencial').length,
  };

  // --- Qué crear: el eslabón más débil ----------------------------------------
  const debil = [...roles].sort((a, b) => (a.share - a.rango[0]) - (b.share - b.rango[0]))[0];
  const debilTxt = debil && debil.estado === 'bajo' ? debil : null;
  const topIter = iterar[0];

  const consejo: Consejo[] = [
    {
      tema: 'Presupuesto',
      sam: samTxt,
      charley: charleyTxt,
      juntos: juntosPres,
    },
    {
      tema: 'Qué apagar y qué topar',
      sam: `Apagar: ${anuncios.filter((a) => a.luz === 'apagar').length} anuncio(s) que ya llegaron al corte (2 × CPA sin compras, o 3 × CPA a más de 50% del KPI). Topar: ${limitar.length} que se comen ≥ 10% debajo del equilibrio. Al que más gasta no se le pausa: se le pone tope.`,
      charley: `"Entrena, no cortes": lee el rol antes de juzgar. Arriba se mide por alcance barato (CPM ${mx(R.arriba.cpm)} vs ${mx(cpmCuenta)}) y hook, no solo por ROAS; los maratonistas alimentan las ventas de mañana.`,
      juntos: 'Apaga lo que llegó al corte, topa a los grandes debajo del equilibrio, y a los de arriba baratos que no llegan al KPI déjalos si la campaña aguanta.',
    },
    {
      tema: 'Qué crear esta semana',
      sam: topIter
        ? `Iterar lo que Meta ya eligió: ${topIter.nombre} (${topIter.luzTitulo.toLowerCase()}) → ${topIter.queHacer} Iteraciones moderadas: hook nuevo, cortar los primeros 3 s o cuerpo nuevo; no micro cambios.`
        : 'Sin candidatos claros: volumen de conceptos nuevos.',
      charley: debilTxt
        ? `Reemplaza el eslabón más débil: ${debilTxt.label.toLowerCase()} (${pc(debilTxt.share)} del gasto). ${debilTxt.formatosIdeales} Un solo concepto con hipótesis, salido de lo que dicen los clientes.`
        : 'El embudo está balanceado: el eslabón más débil es el anuncio de más gasto debajo del KPI.',
      juntos: [topIter ? `1) ${topIter.nombre}: ${topIter.queHacer}` : null, debilTxt ? `${topIter ? '2' : '1'}) Un concepto nuevo para ${debilTxt.label.toLowerCase()}.` : null].filter(Boolean).join(' ') || 'Un concepto nuevo con hipótesis escrita.',
    },
    {
      tema: 'Cómo se prueba',
      sam: `Lote = conjunto nuevo dentro de la CBO, 4 a 8 anuncios normales (sin dinámicos), gasto mínimo ${mx(cpa)}/día por 7 días, quitar el mínimo el día 8. Suma de mínimos ≤ 20% del presupuesto de la CBO (${cbo?.[0] ?? 'principal'}, ~${mx(cboDia)}/día) → hoy caben ${lotesPosibles} lote(s) a la vez. Nunca agregues anuncios a un conjunto viejo.`,
      charley: '3:2:2: tres creativos del mismo formato, dos textos y dos títulos en un anuncio; conjunto de prueba junto al de control. Gana solo si la campaña mejora. Poda 1–2 peores cada pocos días.',
      juntos: `Un lote = un concepto con hipótesis escrita ("si [evidencia], entonces [CPA ≤ ${mx(cpa)}], porque [mecanismo]"). Dentro, 3 a 6 anuncios del mismo formato con 2 textos y 2 títulos. ${mx(cpa)}/día mínimo por 7 días. Día 8: ganador si gasta ≥ 5% arriba de ${r2(eco.target)} y la cuenta no empeoró.`,
    },
    {
      tema: 'Estructura',
      sam: 'Una CBO de prospección + retención. Sin cost cap ni bid cap. Audiencias: segmentos de clientes configurados. Atribución 7 d clic / 1 d vista. No editar lo que ya funciona.',
      charley: 'Separa variables: no cambies creativo y presupuesto el mismo día. Mide el éxito a nivel campaña, no por anuncio.',
      juntos: conTope.length
        ? `Quita las campañas con tope (${conTope.join(', ')}) y deja quieta la CBO 7 días; un cambio por día, y nunca presupuesto + creativo juntos.`
        : 'Deja quieta la estructura. Un cambio por día, y nunca presupuesto + creativo juntos.',
    },
  ];

  // --- Salud y titular --------------------------------------------------------
  const sevOrden: Record<Severidad, number> = { alta: 0, media: 1, baja: 2 };
  dolores.sort((a, b) => sevOrden[a.severidad] - sevOrden[b.severidad]);
  const altas = dolores.filter((d) => d.severidad === 'alta').length;
  const nota: 'sana' | 'atencion' | 'critica' = bajar || altas >= 3 ? 'critica' : altas > 0 || dolores.some((d) => d.severidad === 'media') ? 'atencion' : 'sana';
  const titular = dolores[0]?.titulo ?? 'Sin alertas: la cuenta está dentro de las reglas.';

  return {
    salud: { nota, titular },
    dolores,
    embudo: { roles, cpmCuenta, ctrCuenta: ctrC, cvrCuenta: cvrC },
    huecos,
    iterar: iterar.slice(0, 12),
    injertos: { hooks, cuerpos },
    consejo,
    presupuesto,
    pruebas,
  };
}

export type Diagnostico = ReturnType<typeof diagnosticar>;
