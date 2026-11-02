// =============================================================================
// Semáforo de creativos — Sam Piliero + Charley Tichenor en una sola regla.
//
// Cada anuncio cae en UNA luz y cada luz tiene UNA acción. Los cortes salen de
// la economía de la marca (brands.economics), nunca de constantes:
//
//   CPA objetivo  = economics.cac (o AOV / King Goal)
//   apagar        = vida ≥ 2 × CPA sin compras · vida ≥ 3 × CPA con ≤ 1 compra
//                   · 14 d ≥ 3 × CPA con ROAS < 50% del King Goal (Sam: "3× CPA
//                   y más de 50% lejos del KPI") · 14 d ≥ 5 × CPA con ROAS < 85%
//                   del equilibrio
//   sin juicio    = gasto 14 d < 2 × CPA            → no tocar, es pronto
//   limitar       = ≥ 10% del gasto de 14 d y ROAS 14 d debajo del equilibrio:
//                   Sam no pausa al que más gasta, le pone tope al conjunto
//   escalar       = GANADOR de Sam: ≥ 5% del gasto de 14 d Y ROAS 14 d ≥ King
//                   Goal, con 7 d sin desplomarse y el incremental cubriendo
//                   el equilibrio. No se toca: se itera en un lote nuevo.
//   potencial     = POTENCIAL ALTO: ≥ 5% del gasto, entre el equilibrio y el
//                   King Goal. Meta ya lo eligió; hay que diagnosticar en qué
//                   paso del embudo pierde (CPM, clic o compra) e iterar ese paso
//   iterar        = POTENCIAL BAJO: ROAS 14 d ≥ King Goal con < 5% del gasto.
//                   Convierte pero Meta no lo empuja: hooks nuevos
//   mantener      = entre el equilibrio y el King Goal, con poco gasto
//   debajo        = debajo del equilibrio, sin llegar todavía al corte
//
// Los ids 'escalar' e 'iterar' se conservan (Lanzar y el generador de guiones
// los leen como "lo que funciona").
// =============================================================================

import { targetCpa, type Economics } from '@/lib/meta';

export type Luz = 'escalar' | 'potencial' | 'iterar' | 'mantener' | 'debajo' | 'limitar' | 'apagar' | 'sin_juicio';
export type Color = 'verde' | 'ambar' | 'rojo' | 'gris';

export interface VentanaAd {
  spend: number;
  purchases: number | null;
  revenue: number | null;
  roas: number | null;
  /** ROAS con atribución incremental de Meta; null si no hay datos. */
  roasIncr?: number | null;
}

export interface EntradaSemaforo {
  vida: VentanaAd;
  d3: VentanaAd | null;
  d7: VentanaAd | null;
  d14: VentanaAd | null;
  /** Parte del gasto de 14 días de la cuenta que se llevó este anuncio (0–1). */
  share14: number;
  cuentaRoas7: number | null;
  cuentaRoas14: number | null;
}

export interface Semaforo {
  luz: Luz;
  color: Color;
  titulo: string;
  porque: string;
  accion: string;
  /** El ROAS de 7 días cayó más que `fatigueDrop` contra el de 14. */
  cayendo: boolean;
}

export const LUCES: Record<Luz, { titulo: string; color: Color; accion: string; orden: number }> = {
  escalar: { titulo: 'Ganador', color: 'verde', accion: 'No lo pauses ni lo edites. Itera su cuerpo con hooks nuevos y lánzalo como lote nuevo.', orden: 0 },
  potencial: { titulo: 'Potencial alto', color: 'ambar', accion: 'Meta ya lo eligió: arregla el paso del embudo donde pierde y lanza la iteración.', orden: 1 },
  iterar: { titulo: 'Potencial bajo', color: 'verde', accion: 'Convierte pero no recibe gasto: ponle 3 hooks nuevos sobre el mismo cuerpo.', orden: 2 },
  apagar: { titulo: 'Apagar', color: 'rojo', accion: 'Apaga este anuncio (no el conjunto).', orden: 3 },
  limitar: { titulo: 'Limitar', color: 'rojo', accion: 'No lo pauses: ponle tope de gasto a su conjunto dentro de la CBO.', orden: 4 },
  debajo: { titulo: 'Debajo del equilibrio', color: 'rojo', accion: 'Vigílalo: si llega al corte, se apaga.', orden: 5 },
  mantener: { titulo: 'Mantener', color: 'ambar', accion: 'Deja que corra. No escalar.', orden: 6 },
  sin_juicio: { titulo: 'Sin juicio', color: 'gris', accion: 'No tocar: todavía no gasta lo suficiente.', orden: 7 },
};

export interface Umbrales {
  cpa: number;
  juicio: number;
  corte: number;
  /** 14 d ≥ corte con ROAS debajo de esto → apagar (50% del King Goal). */
  killRoas: number;
  /** 14 d ≥ 5 × CPA con ROAS debajo de esto → apagar (85% del equilibrio). */
  corteLargo: number;
  killRoasLargo: number;
  /** Parte del gasto con ROAS debajo del equilibrio que pide tope. */
  limitShare: number;
  limitRoas: number;
  /** Parte del gasto que hace "ganador" (Sam: 5%). */
  share: number;
}

export function umbralesDe(eco: Economics): Umbrales {
  const cpa = targetCpa(eco) ?? eco.kill / 2;
  return {
    cpa,
    juicio: 2 * cpa,
    corte: 3 * cpa,
    killRoas: eco.target * 0.5,
    corteLargo: 5 * cpa,
    killRoasLargo: eco.breakeven * 0.85,
    limitShare: 0.10,
    limitRoas: eco.breakeven,
    share: 0.05,
  };
}

const r2 = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));
const mx = (n: number) => `$${Math.round(n).toLocaleString('es-MX')}`;

export function semaforoDe(x: EntradaSemaforo, eco: Economics): Semaforo {
  const u = umbralesDe(eco);
  const r7 = x.d7?.roas ?? null;
  const r14 = x.d14?.roas ?? null;
  const s14 = x.d14?.spend ?? 0;
  const p14 = x.d14?.purchases ?? 0;
  const comprasVida = x.vida.purchases ?? 0;
  const cayendo = r7 != null && r14 != null && r14 > 0 && r7 / r14 - 1 <= eco.fatigueDrop;
  const pct = `${Math.round(x.share14 * 100)}% del gasto`;

  const sale = (luz: Luz, porque: string): Semaforo => ({
    luz, color: LUCES[luz].color, titulo: LUCES[luz].titulo, accion: LUCES[luz].accion, porque, cayendo,
  });

  // 1 · Apagar: lo que ya gastó lo suficiente para saber que no regresa.
  if (x.vida.spend >= u.juicio && comprasVida === 0) {
    return sale('apagar', `Gastó ${mx(x.vida.spend)} sin una sola compra (corte: ${mx(u.juicio)}, 2 × CPA).`);
  }
  if (x.vida.spend >= u.corte && comprasVida <= 1) {
    return sale('apagar', `Gastó ${mx(x.vida.spend)} con ${comprasVida} compra (corte: ${mx(u.corte)}, 3 × CPA).`);
  }
  if (s14 >= u.corte && r14 != null && r14 < u.killRoas) {
    return sale('apagar', `ROAS 14 d de ${r2(r14)} con ${mx(s14)}: a más de 50% del King Goal (corte ${r2(u.killRoas)}).`);
  }
  if (s14 >= u.corteLargo && r14 != null && r14 < u.killRoasLargo) {
    return sale('apagar', `ROAS 14 d de ${r2(r14)} con ${mx(s14)} gastados: debajo de ${r2(u.killRoasLargo)} con datos de sobra.`);
  }

  // 2 · Sin juicio: muy poco gasto para opinar.
  if (s14 < u.juicio) {
    return sale('sin_juicio', `Lleva ${mx(s14)} en 14 d; se juzga a partir de ${mx(u.juicio)}.`);
  }

  // 3 · Limitar: se come el presupuesto y no cubre el equilibrio.
  if (x.share14 >= u.limitShare && r14 != null && r14 < u.limitRoas) {
    return sale('limitar', `Se lleva ${pct} con ROAS ${r2(r14)}, debajo del equilibrio (${r2(eco.breakeven)}). Pausarlo tumba la entrega; topa su conjunto.`);
  }

  const i14 = x.d14?.roasIncr ?? null;
  const incrOk = i14 == null || i14 >= eco.breakeven;
  const r7ok = r7 == null || r7 >= eco.breakeven;

  // 4 · Ganador (Sam): ≥ 5% del gasto y arriba del KPI.
  if (x.share14 >= u.share && r14 != null && r14 >= eco.target && incrOk && r7ok) {
    const inc = i14 != null ? `; incremental ${r2(i14)}` : '';
    const caida = cayendo ? ' Su 7 d ya cae: el reemplazo es urgente.' : '';
    return sale('escalar', `Se lleva ${pct} con ROAS 14 d de ${r2(r14)} (7 d ${r2(r7)})${inc}.${caida}`);
  }

  // 5 · Potencial alto: Meta lo eligió, pero no llega al KPI.
  if (x.share14 >= u.share && r14 != null && r14 >= eco.breakeven) {
    const extra = r14 >= eco.target
      ? (!incrOk ? ` Su ROAS incremental (${r2(i14)}) no cubre el equilibrio.` : ` Su 7 d (${r2(r7)}) cayó debajo del equilibrio.`)
      : '';
    return sale('potencial', `Se lleva ${pct} con ROAS 14 d de ${r2(r14)}: deja margen pero no llega al King Goal (${r2(eco.target)}).${extra}`);
  }

  // 6 · Potencial bajo: convierte y no recibe gasto.
  if (r14 != null && r14 >= eco.target) {
    return sale('iterar', `ROAS 14 d de ${r2(r14)} con ${p14} compras y solo ${pct}. Meta no lo empuja: el hook no gana la subasta.`);
  }

  // 7 · Mantener o debajo.
  if (r14 != null && r14 >= eco.breakeven) {
    return sale('mantener', `ROAS 14 d de ${r2(r14)}: deja margen, pero no llega al King Goal (${r2(eco.target)}).`);
  }
  return sale('debajo', `ROAS 14 d de ${r2(r14)}: debajo del equilibrio (${r2(eco.breakeven)}).`);
}

/** Rol que Meta le dio al anuncio, leído de su frecuencia DIARIA. */
export type Rol = 'arriba' | 'medio' | 'abajo' | 'retargeting';
export function rolPorFrecuencia(freq: number | null | undefined): Rol | null {
  if (freq == null || !Number.isFinite(freq)) return null;
  if (freq < 1.15) return 'arriba';
  if (freq < 1.25) return 'medio';
  if (freq < 1.35) return 'abajo';
  return 'retargeting';
}
export const ROL_LABEL: Record<Rol, string> = {
  arriba: 'Arriba del embudo',
  medio: 'Medio',
  abajo: 'Abajo',
  retargeting: 'Retargeting',
};

/** Margen de contribución por peso vendido antes de anuncios (0–1), o null. */
export function contribucion(eco: Economics): number | null {
  if (!eco.aov || !eco.unitCost || eco.aov <= 0) return null;
  return 1 - eco.unitCost / eco.aov;
}

/**
 * El trabajo de cada rol (Charley Tichenor, modelo de anillos olímpicos) y el
 * rango sano de gasto. Rangos: arriba alimenta a todo lo demás; si cae debajo
 * de ~45% la cuenta se queda sin gente nueva y escalar rompe.
 */
export const ROL_INFO: Record<Rol, { trabajo: string; rango: [number, number]; formatos: string; seJuzga: string }> = {
  arriba: {
    trabajo: 'Ganar atención de gente que no te conoce.',
    rango: [0.45, 0.70],
    formatos: 'UGC o talking head que abre con el problema (no con el producto) · estático de producto limpio · divertido o fascinante, cierra con un loop abierto.',
    seJuzga: 'CPM debajo del promedio de la cuenta, frecuencia diaria < 1.10, hook alto y costo por 1,000 alcanzados. No solo por ROAS.',
  },
  medio: {
    trabajo: 'Aclarar el valor a quien ya mostró interés.',
    rango: [0.12, 0.30],
    formatos: 'Demo de cómo funciona · estático de recordatorio (antes/después, razones para creer, comparativo) · estático animado.',
    seJuzga: 'Clic y conversión a compra contra el promedio; ROAS cerca del King Goal.',
  },
  abajo: {
    trabajo: 'Convertir la confianza en compra.',
    rango: [0.08, 0.25],
    formatos: 'Explicativo largo o VSL · estático de oferta directa (precio, garantía, urgencia) · reseñas.',
    seJuzga: 'CPA y ROAS: es el velocista, tiene que cerrar.',
  },
  retargeting: {
    trabajo: 'Cerrar a quien ya casi compra.',
    rango: [0.03, 0.15],
    formatos: 'Testimonios, objeciones respondidas, recordatorio de la oferta.',
    seJuzga: 'CPA. Si pasa de ~15% del gasto, la cuenta se está comiendo a su propia audiencia.',
  },
};
