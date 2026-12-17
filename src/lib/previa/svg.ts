/* eslint-disable no-restricted-syntax -- los hex son colores del dibujo (paleta de Feel Ink y tonos de piel) dentro de un SVG que se descarga, no colores de la UI */
// =============================================================================
// El storyboard: 4 cuadros 9:16 en un solo SVG. Claude dibuja las figuras de
// cada cuadro; aquí se limpian (solo formas, nada que ejecute o cargue algo) y
// se les ponen los textos, para que siempre se lean y digan lo aprobado.
// =============================================================================
import type { Cuadro } from './tipos';

export const W = 270, H = 480;
const ETIQUETAS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop']);
const CASO: Record<string, string> = { lineargradient: 'linearGradient', radialgradient: 'radialGradient' };
const ATRIBUTOS = new Set(['d', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'width', 'height', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'transform', 'id', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform']);
const CASO_ATR: Record<string, string> = { gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform' };
const FORMAS = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const MAX = 24_000;

/** Deja solo formas y atributos conocidos, cierra lo abierto y separa los ids por cuadro. '' si no quedó un dibujo. */
export function limpiarSvg(crudo: unknown, prefijo: string): string {
  const s = String(crudo ?? '').slice(0, MAX);
  const pila: string[] = [], fuera: string[] = [];
  let formas = 0;
  for (const m of s.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>/g)) {
    const [, cierre, bruta, atrs, solo] = m, tag = bruta.toLowerCase();
    if (!ETIQUETAS.has(tag)) continue;
    const nombre = CASO[tag] ?? tag;
    if (cierre) {
      const i = pila.lastIndexOf(nombre);
      if (i >= 0) while (pila.length > i) fuera.push(`</${pila.pop()}>`);
      continue;
    }
    const buenos: string[] = [];
    for (const a of atrs.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const k = a[1].toLowerCase(); let v = (a[2] ?? a[3] ?? '').trim();
      if (!ATRIBUTOS.has(k) || /[&\\;]|javascript|data:|https?:|\/\//i.test(v)) continue;
      const ref = /url\(/i.test(v) ? /^url\(\s*#([\w-]+)\s*\)$/i.exec(v) : null;
      if (/url\(/i.test(v) && !ref) continue;
      if (ref) v = `url(#${prefijo}${ref[1]})`;
      if (k === 'id') { if (!/^[\w-]+$/.test(v)) continue; v = `${prefijo}${v}`; }
      buenos.push(`${CASO_ATR[k] ?? k}="${v}"`);
    }
    if (FORMAS.has(tag)) formas++;
    const vacia = solo || FORMAS.has(tag) || tag === 'stop';
    fuera.push(`<${nombre}${buenos.length ? ` ${buenos.join(' ')}` : ''}${vacia ? '/' : ''}>`);
    if (!vacia) pila.push(nombre);
  }
  while (pila.length) fuera.push(`</${pila.pop()}>`);
  return formas >= 4 ? fuera.join('') : '';
}

// --- Dibujos de respaldo: si Claude no entrega uno que sirva, el cuadro no queda vacío -------
const fondo = (a: string, b: string, id: string) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#${id})"/>`;
function piel(p: string): string {
  const onda = (y: number, a: number, n: number) => Array.from({ length: n * 2 }, (_, i) => `Q${((i + 0.5) * W) / (n * 2)} ${y + (i % 2 ? a : -a)} ${((i + 1) * W) / (n * 2)} ${y}`).join(' ');
  const c = (y: number, a: number, n: number, color: string) => `<path d="M0 ${y} ${onda(y, a, n)} V${H} H0 Z" fill="${color}"/>`;
  const puntos = Array.from({ length: 26 }, (_, i) => `<circle cx="${206 + ((i * 17) % 44)}" cy="${264 + ((i * 11) % 50)}" r="${2 + (i % 3)}" fill="#14142A"/>`).join('');
  const foliculo = (x: number) => `<path d="M${x} 188 C${x + 2} 240 ${x - 8} 280 ${x - 14} 318" stroke="#E2A489" stroke-width="15" fill="none" stroke-linecap="round"/><path d="M${x + 18} 128 C${x + 6} 160 ${x + 1} 190 ${x} 220 C${x - 1} 260 ${x - 9} 285 ${x - 13} 310" stroke="#24120C" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  const grasa = Array.from({ length: 28 }, (_, i) => `<ellipse cx="${20 + (i % 7) * 39 + (Math.floor(i / 7) % 2) * 18}" cy="${378 + Math.floor(i / 7) * 30}" rx="19" ry="15" fill="#F6C04D" stroke="#C98A1E" stroke-width="1.5"/>`).join('');
  return `${fondo('#5A2A17', '#1C0B07', `${p}f`)}${c(186, 3, 5, '#EDB591')}${c(200, 3, 5, '#D98E68')}${c(244, 10, 8, '#B83A34')}${c(356, 6, 4, '#D9962B')}${grasa}<path d="M0 336 Q70 320 135 336 T270 334" stroke="#D32222" stroke-width="7" fill="none"/><path d="M0 348 Q70 334 135 349 T270 346" stroke="#2F55A8" stroke-width="7" fill="none"/><path d="M14 180 L78 178 Q90 176 94 164 L90 178 L78 184 L14 186 Z" fill="#F4F7FA" stroke="#9AA5B1" stroke-width="1.5"/><path d="M104 188 H176 V218 Q140 226 104 218 Z" fill="#1B2250"/>${puntos}${foliculo(190)}`;
}
const figura = (x: number, color: string) => `<circle cx="${x}" cy="250" r="34" fill="${color}"/><path d="M${x - 60} 400 Q${x - 58} 298 ${x} 298 Q${x + 58} 298 ${x + 60} 400 Z" fill="${color}"/>`;
export function respaldo(i: number, p: string, esPiel: boolean): string {
  if (i === 1 && esPiel) return piel(p);
  if (i === 0) return `${fondo('#0062FC', '#003A99', `${p}f`)}${figura(135, '#0B1B3A')}<path d="M178 330 Q226 300 206 236" stroke="#0B1B3A" stroke-width="24" fill="none" stroke-linecap="round"/><circle cx="122" cy="246" r="4" fill="#fff"/><circle cx="148" cy="246" r="4" fill="#fff"/>`;
  if (i === 1) return `${fondo('#DAF93E', '#A9C81E', `${p}f`)}${figura(82, '#14210A')}${figura(196, '#3A4F12')}<path d="M116 220 H162 M150 210 L162 220 L150 230" stroke="#14210A" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  if (i === 2) return `${fondo('#6ADBD0', '#2E9C92', `${p}f`)}<path d="M40 380 C70 300 90 250 150 226 L206 206 Q232 198 236 220 Q238 238 214 246 L168 266 C130 300 116 340 112 400 Z" fill="#C98A66"/><path d="M104 318 L120 290 L132 312 L150 280" stroke="#14142A" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `${fondo('#0062FC', '#0048BC', `${p}f`)}<rect x="62" y="226" width="146" height="112" rx="12" fill="#003A99"/><rect x="62" y="226" width="146" height="20" rx="8" fill="#DAF93E"/><rect x="46" y="362" width="178" height="42" rx="21" fill="#DAF93E"/>`;
}

// --- Armado --------------------------------------------------------------------------------------
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
/** Reparte parejo: el renglón más corto posible sin sumar renglones, para no dejar una palabra sola. */
function parejo(t: string, max: number, tope: number): string[] {
  let r = renglones(t, max, tope);
  for (let m = max - 1; m > 5; m--) { const x = renglones(t, m, tope); if (x.length > r.length || x.some((l) => l.length > max || l.endsWith('…'))) break; r = x; }
  return r;
}
export function renglones(t: string, max: number, tope: number): string[] {
  const r: string[] = [''];
  for (const p of t.trim().split(/\s+/).filter(Boolean)) { if (r.at(-1) && `${r.at(-1)} ${p}`.length > max) r.push(p); else r[r.length - 1] = `${r.at(-1)} ${p}`.trim(); }
  if (r.length > tope) { r.length = tope; r[tope - 1] = `${r[tope - 1].slice(0, max - 1)}…`; }
  return r.filter(Boolean);
}
export function storyboardSvg(cuadros: Cuadro[], esPiel: boolean, nombre: string): string {
  const M = 24, G = 20, PIE = 92, AN = M * 2 + W * 4 + G * 3, AL = 64 + H + PIE;
  const fuente = 'font-family="Inter, Helvetica, Arial, sans-serif"';
  const uno = (c: Cuadro, i: number) => {
    const p = `c${i}-`, x = M + i * (W + G);
    // El tamaño baja con el largo: un texto de pantalla nunca se sale ni tapa el dibujo.
    const tam = c.texto.length <= 22 ? 27 : c.texto.length <= 44 ? 22 : 18, ls = parejo(c.texto, Math.floor(236 / (tam * 0.58)), 4);
    const alto = ls.length * tam * 1.14 + 20;
    const texto = ls.length ? `<rect x="10" y="66" width="250" height="${alto}" rx="10" fill="#0A0A0A" fill-opacity="0.82"/>${ls.map((l, k) => `<text x="135" y="${66 + 10 + tam * (0.86 + k * 1.14)}" text-anchor="middle" font-size="${tam}" font-weight="800" fill="#FFFFFF">${esc(l)}</text>`).join('')}` : '';
    const pie = renglones(c.se_ve, 46, 3).map((l, k) => `<text x="0" y="${H + 40 + k * 15}" font-size="11.5" fill="#4B5563">${esc(l)}</text>`).join('');
    return `<g transform="translate(${x} 48)"><clipPath id="${p}r"><rect width="${W}" height="${H}" rx="16"/></clipPath><g clip-path="url(#${p}r)"><rect width="${W}" height="${H}" fill="#E5E7EB"/>${c.svg || respaldo(i, p, esPiel)}${texto}</g><rect width="${W}" height="${H}" rx="16" fill="none" stroke="#D1D5DB"/><text x="0" y="${H + 22}" font-size="14" font-weight="700" fill="#111827">${i + 1}. ${esc(c.titulo)}</text><text x="${W}" y="${H + 22}" text-anchor="end" font-size="12" fill="#6B7280">${esc(c.segundos)}</text>${pie}</g>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${AN} ${AL}" width="${AN}" height="${AL}" ${fuente}><rect width="${AN}" height="${AL}" fill="#FFFFFF"/><text x="${M}" y="30" font-size="15" font-weight="700" fill="#111827">${esc(nombre)}</text>${cuadros.slice(0, 4).map(uno).join('')}</svg>`;
}
/** Se muestra como <img>: ahí un SVG no puede ejecutar ni cargar nada, aunque algo se colara. */
export const comoImagen = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
