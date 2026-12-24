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
export interface Variante { id: string; hook: string; hasta: number; cambia: string; guion: string; letreros: Letrero[]; /** A quién le habla y en qué ganador se apoya. Solo lo ve el dueño. */ porque?: string }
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
/** El hook hablado es el primer párrafo del guion; el resto es el cuerpo, igual en todas las variantes. */
export const partes = (guion: string): [string, string] => { const m = guion.trim().match(/^([\s\S]*?)\n[ \t]*\n([\s\S]*)$/); return m ? [m[1].trim(), m[2].trim()] : [guion.trim(), '']; };
/** Los letreros que son parte del hook: los que ya salieron cuando el hook termina. */
export const delHook = (v: Variante, l: Letrero) => l.a <= v.hasta + 0.1;
/** El nombre corto de la variante sale de lo que de verdad dice, para que nunca quede distinto al guion. */
const conHook = (v: Variante): Variante => ({ ...v, hook: v.guion.trim() ? partes(v.guion)[0].replace(/\[(?!CONFIRMAR)[^\]]*\]\s*/g, '').replace(/Fil Ink/g, 'Feel Ink') : v.letreros.filter((l) => delHook(v, l)).map((l) => l.texto).join(' ') });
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
  | { op: 'variante'; id: string; campos: Partial<Record<'guion' | 'cambia' | 'hook', string>> }
  | { op: 'variante_nueva'; desde: string } | { op: 'variante_borrar'; id: string } | { op: 'cuerpo'; id: string }
  | { op: 'letrero'; id: string; i: number; campos: { texto?: string; a?: number; b?: number } } | { op: 'letrero_nuevo'; id: string } | { op: 'letrero_borrar'; id: string; i: number }
  | { op: 'datos'; campos: Partial<Record<'titulo' | 'editor' | 'entrega' | 'nota' | 'subtitulos' | 'audio', string>> }
  | { op: 'estado'; estado: Estado } | { op: 'comentar'; texto: string }
  | { op: 'link'; activo: boolean };

const corto = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const DEL_EDITOR: Estado[] = ['haciendo', 'revision'];

/** Aplica un cambio y regresa la tarea nueva. Lanza un error si esa persona no puede hacerlo. */
export function aplicar(t: Tarea, o: Op, quien: Quien, ctx: { id: string; ahora: string }): Tarea {
  const solo = () => { if (quien !== 'dueno') throw new Error('Eso solo lo puede cambiar quien creó la tarea.'); };
  const indice = (id: string) => { const i = t.tomas.findIndex((x) => x.id === id); if (i < 0) throw new Error('Esa toma ya no existe. Recarga la página.'); return i; };
  const variante = (id: string, f: (v: Variante) => Variante): Tarea => {
    if (!t.variantes.some((v) => v.id === id)) throw new Error('Esa variante ya no existe. Recarga la página.');
    return { ...t, variantes: t.variantes.map((v) => (v.id === id ? conHook(f(v)) : v)) };
  };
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
      const { guion, cambia, hook } = o.campos ?? {};
      if (cambia !== undefined || hook !== undefined) solo();
      return variante(o.id, (v) => {
        const n = { ...v };
        // Un hook reescrito a mano ya no se apoya en lo que decía la nota.
        if (typeof hook === 'string' && hook.trim() !== partes(v.guion)[0]) delete n.porque;
        if (typeof guion === 'string') n.guion = corto(guion, 8000);
        if (typeof cambia === 'string') n.cambia = corto(cambia, 400).trim();
        if (typeof hook === 'string') {
          const frase = corto(hook, 1000).trim().replace(/\n\s*\n/g, '\n').replace(/Feel Ink/gi, 'Fil Ink');
          if (!frase) throw new Error('El hook no puede quedar vacío.');
          n.guion = [frase, partes(v.guion)[1]].filter(Boolean).join('\n\n');
        }
        return n;
      });
    }
    case 'variante_nueva': {
      solo();
      const base = t.variantes.find((v) => v.id === o.desde);
      if (!base) throw new Error('Esa variante ya no existe. Recarga la página.');
      if (t.variantes.length >= 12) throw new Error('Ya son 12 variantes.');
      // Los números no se reciclan: una entrega vieja nunca cae en una variante nueva.
      const usados = [...t.variantes.map((v) => v.id), ...t.entregas.map((e) => e.variante)].map((x) => Number(x.slice(1)) || 0);
      return { ...t, variantes: [...t.variantes, { ...base, id: `V${Math.max(...usados) + 1}`, letreros: base.letreros.map((l) => ({ ...l })) }] };
    }
    case 'variante_borrar': {
      solo();
      if (t.variantes.length < 2) throw new Error('La tarea necesita al menos una variante.');
      if (t.entregas.some((e) => e.variante === o.id)) throw new Error(`${o.id} ya tiene un video entregado, por eso no se puede quitar.`);
      return { ...t, variantes: t.variantes.filter((v) => v.id !== o.id) };
    }
    case 'cuerpo': {
      solo();
      const cuerpo = partes(t.variantes.find((v) => v.id === o.id)?.guion ?? '')[1];
      if (!cuerpo) throw new Error('Este guion no tiene cuerpo: separa el hook del resto con un renglón en blanco.');
      return { ...t, variantes: t.variantes.map((v) => (v.guion.trim() ? { ...v, guion: `${partes(v.guion)[0]}\n\n${cuerpo}` } : v)) };
    }
    case 'letrero': {
      solo();
      return variante(o.id, (v) => {
        const l = v.letreros[o.i];
        if (!l) throw new Error('Ese letrero ya no existe. Recarga la página.');
        const fin = t.tomas[t.tomas.length - 1]?.b ?? t.duracion_s, s = (x: unknown, antes: number) => (x === undefined ? antes : red(Math.min(fin, Math.max(0, Number(x)))));
        const n = { a: s(o.campos?.a, l.a), b: s(o.campos?.b, l.b), texto: o.campos?.texto === undefined ? l.texto : corto(o.campos.texto, 400) };
        if (!(n.b > n.a)) throw new Error('El letrero tiene que terminar después de empezar.');
        if (!n.texto.trim()) throw new Error('El letrero no puede quedar vacío. Para quitarlo, usa el bote de basura.');
        return { ...v, letreros: v.letreros.map((x, i) => (i === o.i ? n : x)) };
      });
    }
    case 'letrero_nuevo': solo(); return variante(o.id, (v) => { if (v.letreros.length >= 40) throw new Error('Ya son 40 letreros.'); return { ...v, letreros: [...v.letreros, { a: 0, b: v.hasta || t.duracion_s, texto: 'Letrero nuevo' }] }; });
    case 'letrero_borrar': solo(); return variante(o.id, (v) => ({ ...v, letreros: v.letreros.filter((_, i) => i !== o.i) }));
    case 'datos': {
      solo();
      const c: Record<string, string> = {};
      for (const [k, n] of [['titulo', 160], ['editor', 80], ['entrega', 10], ['nota', 2000], ['subtitulos', 200], ['audio', 200]] as const) if (typeof o.campos?.[k] === 'string') c[k] = corto(o.campos[k], n);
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
  return { ...p, variantes: p.variantes.map(({ porque, ...v }) => { void porque; return v; }) };
}
