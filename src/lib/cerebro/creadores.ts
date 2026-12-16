// Reconoce al creador por el nombre del anuncio y suma su dinero.
import type { GastoAnuncio } from './gasto';

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/** null si el nombre no dice quién sale. */
export function creadorDe(nombre: string, claves: string[]): string | null {
  const n = sinAcentos(nombre);
  for (const c of [...claves].sort((a, b) => b.length - a.length)) {
    const k = sinAcentos(c).replace(/[^A-Z0-9 ]/g, '').trim();
    // La clave debe ser palabra completa; puede llevar número pegado (OSCAR37).
    if (k && new RegExp(`(^|[^A-Z])${k.replace(/ /g, '\\s+')}(?![A-Z])`).test(n)) return c.toUpperCase();
  }
  const m = /(?:^|\|)\s*CR(?:\s*\|\s*|\s+)([A-Z][A-Z. ]*[A-Z])\s*\d*/.exec(n);
  return m ? m[1].replace(/\s*COLAB$/, '').trim() : null;
}

export interface Creador { creador: string; gasto: number; ingreso: number; compras: number; roas: number | null; anuncios: { ad_id: string; nombre: string; gasto: number; roas: number | null }[] }

export function agruparCreadores(gasto: GastoAnuncio[], claves: string[]): Creador[] {
  const m = new Map<string, Creador>();
  for (const g of gasto) {
    const k = creadorDe(g.ad_name, claves);
    if (!k) continue;
    const c = m.get(k) ?? { creador: k, gasto: 0, ingreso: 0, compras: 0, roas: null, anuncios: [] };
    c.gasto += g.spend; c.ingreso += g.revenue; c.compras += g.purchases;
    c.anuncios.push({ ad_id: g.ad_id, nombre: g.ad_name, gasto: g.spend, roas: g.spend > 0 ? g.revenue / g.spend : null });
    m.set(k, c);
  }
  return [...m.values()].map((c) => ({ ...c, roas: c.gasto > 0 ? c.ingreso / c.gasto : null, anuncios: c.anuncios.sort((a, b) => b.gasto - a.gasto) })).sort((a, b) => b.gasto - a.gasto);
}
