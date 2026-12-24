// Tareas para el editor: un video de referencia partido en tomas, y sus
// variantes. El editor sigue la línea de tiempo, sustituye cada toma, copia el
// guion y entrega un video por variante. Sin servidor: lo usan la API y las pantallas.
import type { GuionVideo } from '@/lib/cerebro/guion-tipos';

export const ESTADOS = { por_hacer: 'Por hacer', haciendo: 'Editando', revision: 'Por revisar', cambios: 'Pide cambios', aprobada: 'Aprobada' } as const;
export type Estado = keyof typeof ESTADOS;
export type Quien = 'dueno' | 'editor';

/** `a` y `b` son segundos del video original. */
export interface Toma { id: string; a: number; b: number; se_ve: string }
/** Un titular o letrero que se replica. Los subtítulos palabra por palabra no van aquí. */
export interface Letrero { a: number; b: number; texto: string }
/** Lo único que cambia entre variantes: el hook (hasta el segundo `hasta`), su primera toma y sus letreros. */
export interface Variante { id: string; hook: string; hasta: number; cambia: string; guion: string; letreros: Letrero[] }
export interface Entrega { id: string; url: string; nota: string; fecha: string; variante: string }
export interface Tarea {
  id: string; brand_id: string; marca: string; creative_id: string; titulo: string; estado: Estado; editor: string; entrega: string; nota: string;
  duracion_s: number; referencia_url: string; referencia_nombre: string; subtitulos: string; audio: string;
  tomas: Toma[]; variantes: Variante[]; hechas: string[]; entregas: Entrega[];
  comentarios: { id: string; de: Quien; texto: string; fecha: string }[];
  token: string; link_activo: boolean; creada: string;
}
/** Lo que ve el editor: sin el token ni datos internos. */
export type TareaPublica = Omit<Tarea, 'token' | 'brand_id' | 'creative_id' | 'link_activo'>;

export const red = (x: number) => Math.round(x * 100) / 100;
/** 65.25 → "1:05.3" */
export const reloj = (s: number) => { const d = Math.round(s * 10); return `${Math.floor(d / 600)}:${String(Math.floor((d % 600) / 10)).padStart(2, '0')}.${d % 10}`; };
export const tomaEn = (tomas: Toma[], t: number) => { let i = 0; for (let k = 0; k < tomas.length; k++) if (tomas[k].a <= t + 0.01) i = k; return i; };
/** Los letreros que se ven durante una toma, sin contar roces de menos de una décima. */
export const letrerosDe = (v: Variante, t: Toma) => v.letreros.filter((l) => Math.min(l.b, t.b) - Math.max(l.a, t.a) > 0.1);
export const enHook = (v: Variante, t: Toma) => Boolean(v.cambia) && t.a < v.hasta - 0.1;
export const entregadas = (t: Pick<Tarea, 'variantes' | 'entregas'>) => t.variantes.filter((v) => t.entregas.some((e) => e.variante === v.id)).length;
export const porConfirmar = (t: Pick<Tarea, 'variantes'>) => t.variantes.filter((v) => /\[CONFIRMAR/i.test(`${v.guion} ${v.letreros.map((l) => l.texto).join(' ')}`)).map((v) => v.id);

const segundos = (t: string): [number, number] => {
  const ns = [...String(t ?? '').matchAll(/(?:(\d+):)?(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1] ?? 0) * 60 + Number(m[2]));
  return [ns[0] ?? 0, ns[1] ?? ns[0] ?? 0];
};

/** Un guion ya escrito en la plataforma, convertido a tomas y variantes. */
export function desdeGuion(g: Pick<GuionVideo, 'tomas' | 'hooks_alternos' | 'duracion_s'>, duracion: number | null, id: () => string): Pick<Tarea, 'tomas' | 'variantes' | 'duracion_s'> {
  const total = duracion || g.duracion_s || 1, escala = g.duracion_s ? total / g.duracion_s : 1;
  const tomas = g.tomas.map((t) => { const [a, b] = segundos(t.tiempo); return { id: id(), a: red(a * escala), b: red(b * escala), se_ve: t.se_ve }; });
  const esHook = g.tomas.map((t) => /hook/i.test(t.funcion)); const n = Math.max(1, esHook.lastIndexOf(true) + 1);
  const cuerpo = g.tomas.slice(n).map((t) => t.se_dice.trim()).filter(Boolean).join('\n\n');
  const hasta = tomas[n - 1]?.b ?? 0;
  const letreros = g.tomas.flatMap((t, i) => (t.texto_pantalla.trim() ? [{ a: tomas[i].a, b: tomas[i].b, texto: t.texto_pantalla.trim() }] : []));
  const v1: Variante = { id: 'V1', hook: g.tomas[0]?.se_dice.trim() ?? '', hasta, cambia: '', guion: g.tomas.map((t) => t.se_dice.trim()).filter(Boolean).join('\n\n'), letreros };
  const otras = g.hooks_alternos.map((h, i): Variante => ({
    id: `V${i + 2}`, hook: h.se_dice, hasta, cambia: h.se_ve, guion: [h.se_dice, cuerpo].filter(Boolean).join('\n\n'),
    letreros: [...(h.texto_pantalla?.trim() ? [{ a: 0, b: hasta, texto: h.texto_pantalla.trim() }] : []), ...letreros.filter((l) => l.a >= hasta - 0.1)],
  }));
  return { tomas, variantes: [v1, ...otras], duracion_s: total };
}

/** Las tareas guardadas con la forma anterior se leen igual que las nuevas. */
export function normalizar(x: unknown): Tarea {
  const t = (x ?? {}) as Tarea & { hooks?: GuionVideo['hooks_alternos']; instrucciones?: string; duracion_original?: number | null };
  const comun = { ...t, nota: t.nota ?? t.instrucciones ?? '', subtitulos: t.subtitulos ?? '', audio: typeof t.audio === 'string' ? t.audio : '', hechas: t.hechas ?? [], entregas: (t.entregas ?? []).map((e) => ({ ...e, variante: e.variante ?? 'V1' })), comentarios: t.comentarios ?? [] };
  if (Array.isArray(t.variantes)) return comun;
  const viejas = (t.tomas ?? []) as unknown as (GuionVideo['tomas'][number] & { id: string })[];
  const d = desdeGuion({ tomas: viejas, hooks_alternos: t.hooks ?? [], duracion_s: t.duracion_s }, t.duracion_original ?? t.duracion_s, () => '');
  return { ...comun, ...d, tomas: d.tomas.map((y, i) => ({ ...y, id: viejas[i].id })) };
}

// ---------------------------------------------------------------------------
// Cambios
// ---------------------------------------------------------------------------
export type Op =
  | { op: 'hecha'; tomaId: string; valor: boolean }
  | { op: 'toma'; tomaId: string; se_ve: string } | { op: 'unir'; tomaId: string } | { op: 'cortar'; t: number }
  | { op: 'variante'; id: string; campos: Partial<Record<'guion' | 'cambia', string>> } | { op: 'letrero'; id: string; i: number; texto: string }
  | { op: 'datos'; campos: Partial<Record<'titulo' | 'editor' | 'entrega' | 'nota', string>> }
  | { op: 'estado'; estado: Estado } | { op: 'comentar'; texto: string }
  | { op: 'link'; activo: boolean };

const corto = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const DEL_EDITOR: Estado[] = ['haciendo', 'revision'];

/** Aplica un cambio y regresa la tarea nueva. Lanza un error si esa persona no puede hacerlo. */
export function aplicar(t: Tarea, o: Op, quien: Quien, ctx: { id: string; ahora: string }): Tarea {
  const solo = () => { if (quien !== 'dueno') throw new Error('Eso solo lo puede cambiar quien creó la tarea.'); };
  const indice = (id: string) => { const i = t.tomas.findIndex((x) => x.id === id); if (i < 0) throw new Error('Esa toma ya no existe. Recarga la página.'); return i; };
  switch (o.op) {
    case 'hecha': {
      indice(o.tomaId);
      const sin = t.hechas.filter((x) => x !== o.tomaId);
      return { ...t, hechas: o.valor ? [...sin, o.tomaId] : sin, estado: quien === 'editor' && t.estado === 'por_hacer' ? 'haciendo' : t.estado };
    }
    case 'toma': solo(); indice(o.tomaId); return { ...t, tomas: t.tomas.map((x) => (x.id === o.tomaId ? { ...x, se_ve: corto(o.se_ve, 300) } : x)) };
    case 'unir': {
      solo();
      const i = indice(o.tomaId), sig = t.tomas[i + 1];
      if (!sig) throw new Error('Es la última toma.');
      const una = { ...t.tomas[i], b: sig.b };
      return { ...t, tomas: [...t.tomas.slice(0, i), una, ...t.tomas.slice(i + 2)], hechas: t.hechas.filter((x) => x !== sig.id) };
    }
    case 'cortar': {
      solo();
      const s = red(Number(o.t)), i = Number.isFinite(s) ? t.tomas.findIndex((x) => s > x.a + 0.1 && s < x.b - 0.1) : -1;
      if (i < 0) throw new Error('Pon el video a media toma y vuelve a intentarlo.');
      if (t.tomas.length >= 120) throw new Error('Ya son 120 tomas.');
      return { ...t, tomas: [...t.tomas.slice(0, i), { ...t.tomas[i], b: s }, { ...t.tomas[i], id: ctx.id, a: s }, ...t.tomas.slice(i + 1)] };
    }
    case 'variante': {
      if (!t.variantes.some((v) => v.id === o.id)) throw new Error('Esa variante ya no existe. Recarga la página.');
      const c: Partial<Variante> = {};
      if (typeof o.campos?.guion === 'string') c.guion = corto(o.campos.guion, 8000);
      if (typeof o.campos?.cambia === 'string') { solo(); c.cambia = corto(o.campos.cambia, 400); }
      return { ...t, variantes: t.variantes.map((v) => (v.id === o.id ? { ...v, ...c } : v)) };
    }
    case 'letrero': solo(); return { ...t, variantes: t.variantes.map((v) => (v.id === o.id ? { ...v, letreros: v.letreros.map((l, i) => (i === o.i ? { ...l, texto: corto(o.texto, 400) } : l)).filter((l) => l.texto.trim()) } : v)) };
    case 'datos': {
      solo();
      const c: Record<string, string> = {};
      for (const [k, n] of [['titulo', 160], ['editor', 80], ['entrega', 10], ['nota', 2000]] as const) if (typeof o.campos?.[k] === 'string') c[k] = corto(o.campos[k], n);
      return { ...t, ...c };
    }
    case 'estado': {
      if (!(o.estado in ESTADOS)) throw new Error('Ese estado no existe.');
      if (quien === 'editor' && !DEL_EDITOR.includes(o.estado)) solo();
      return { ...t, estado: o.estado };
    }
    case 'comentar': {
      const texto = corto(o.texto, 2000).trim();
      if (!texto) throw new Error('Escribe el comentario.');
      return { ...t, comentarios: [...t.comentarios, { id: ctx.id, de: quien, texto, fecha: ctx.ahora }].slice(-200) };
    }
    case 'link': solo(); return { ...t, link_activo: Boolean(o.activo) };
    default: throw new Error('No reconozco ese cambio.');
  }
}
/** Al entregar la última variante, la tarea pasa a revisión. */
export function conEntrega(t: Tarea, e: Entrega): Tarea {
  const n = { ...t, entregas: [e, ...t.entregas] };
  return { ...n, estado: entregadas(n) >= n.variantes.length ? 'revision' : 'haciendo' };
}
export function publica(t: Tarea): TareaPublica {
  const { token, brand_id, creative_id, link_activo, ...p } = t;
  void token; void brand_id; void creative_id; void link_activo;
  return p;
}
