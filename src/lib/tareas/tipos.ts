// Tareas para el editor: la forma, los textos que se copian y cada cambio que
// se le puede hacer. Sin servidor: lo usan la API y las dos pantallas.
import type { GuionVideo } from '@/lib/cerebro/guion-tipos';

export const ESTADOS = { por_hacer: 'Por hacer', haciendo: 'Editando', revision: 'Por revisar', cambios: 'Pide cambios', aprobada: 'Aprobada' } as const;
export type Estado = keyof typeof ESTADOS;
export type Quien = 'dueno' | 'editor';

export interface Audio { url: string; duracion: number; texto: string; voz: string; fecha: string }
export interface TomaTarea { id: string; tiempo: string; funcion: string; original: string; se_ve: string; se_dice: string; texto_pantalla: string; nota: string; prompt_video: string; audio?: Audio | null }
export interface Tarea {
  id: string; brand_id: string; marca: string; creative_id: string; titulo: string; estado: Estado; editor: string; entrega: string; instrucciones: string; avatar: string;
  duracion_s: number; duracion_original: number | null; referencia_url: string; referencia_nombre: string;
  tomas: TomaTarea[]; hooks: { se_ve: string; se_dice: string; texto_pantalla: string }[]; necesitas: string[]; cuidado: string[];
  voz: { id: string; nombre: string; velocidad: number }; audio: Audio | null; audios_editor: number;
  entregas: { id: string; url: string; nota: string; fecha: string }[]; comentarios: { id: string; de: Quien; texto: string; fecha: string }[];
  token: string; link_activo: boolean; creada: string;
}
/** Lo que ve el editor: sin el token ni datos internos. */
export type TareaPublica = Omit<Tarea, 'token' | 'brand_id' | 'creative_id' | 'link_activo'>;

export const segundos = (t: string): [number, number] => {
  const ns = [...String(t ?? '').matchAll(/(?:(\d+):)?(\d+)(?:\.\d+)?/g)].map((m) => Number(m[1] ?? 0) * 60 + Number(m[2]));
  return [ns[0] ?? 0, ns[1] ?? ns[0] ?? 0];
};
export const vozCompleta = (t: Pick<Tarea, 'tomas'>) => t.tomas.map((x) => x.se_dice.trim()).filter(Boolean).join('\n\n');
export const textosPantalla = (t: Pick<Tarea, 'tomas'>) => t.tomas.filter((x) => x.texto_pantalla.trim()).map((x) => `${x.tiempo}  ${x.texto_pantalla.trim()}`).join('\n');
export const porConfirmar = (t: Pick<Tarea, 'tomas'>) => t.tomas.reduce((s, x) => s + (`${x.se_dice} ${x.texto_pantalla} ${x.se_ve}`.match(/\[CONFIRMAR/gi) ?? []).length, 0);
export function guionCompleto(t: TareaPublica): string {
  return `${t.titulo} · ${t.marca} · ${t.duracion_s} s\n${t.instrucciones ? `\nINSTRUCCIONES\n${t.instrucciones}\n` : ''}\n${t.tomas.map((x, i) => `${i + 1}. [${x.tiempo}] ${x.funcion}\n   Pon: ${x.se_ve}\n   Voz: ${x.se_dice || '(sin voz)'}\n   Texto en pantalla: ${x.texto_pantalla || '(ninguno)'}${x.nota ? `\n   Nota: ${x.nota}` : ''}`).join('\n\n')}\n\nREFERENCIA\n${t.referencia_url}`;
}

interface Cuadro { timestamp?: string; description?: string; said?: string | null; text_on_screen?: string | null }
/** Qué pasa en el original en el tramo equivalente: si las duraciones difieren, se escala. */
export function originalEn(tiempo: string, cuadros: Cuadro[], escala: number): string {
  const [a, b] = segundos(tiempo).map((s) => s * escala);
  const con = cuadros.map((c) => ({ c, s: segundos(c.timestamp ?? '')[0] }));
  let en = con.filter((x) => x.s >= a - 0.5 && x.s < Math.max(b, a + 1) - 0.5);
  if (!en.length) en = con.filter((x) => x.s <= a).slice(-1);
  return en.slice(0, 4).map(({ c }) => `${c.description ?? ''}${c.text_on_screen ? ` · Texto: “${c.text_on_screen}”` : ''}`).filter(Boolean).join(' → ');
}
export function tomasDeGuion(g: GuionVideo, cuadros: Cuadro[], duracionOriginal: number | null, id: () => string): TomaTarea[] {
  const escala = duracionOriginal && g.duracion_s ? duracionOriginal / g.duracion_s : 1;
  return g.tomas.map((t) => ({ id: id(), tiempo: t.tiempo, funcion: t.funcion, original: originalEn(t.tiempo, cuadros, escala), se_ve: t.se_ve, se_dice: t.se_dice, texto_pantalla: t.texto_pantalla, nota: '', prompt_video: t.prompt_video, audio: null }));
}

// ---------------------------------------------------------------------------
// Cambios
// ---------------------------------------------------------------------------
export type Op =
  | { op: 'toma'; tomaId: string; campos: Partial<Record<'tiempo' | 'funcion' | 'se_ve' | 'se_dice' | 'texto_pantalla' | 'nota' | 'prompt_video', string>> }
  | { op: 'agregar'; despues: string | null } | { op: 'quitar'; tomaId: string } | { op: 'mover'; tomaId: string; a: -1 | 1 }
  | { op: 'datos'; campos: Partial<Record<'titulo' | 'editor' | 'entrega' | 'instrucciones', string>> }
  | { op: 'voz'; id: string; nombre: string; velocidad?: number }
  | { op: 'estado'; estado: Estado } | { op: 'comentar'; texto: string }
  | { op: 'link'; activo: boolean };

const EDITABLES = ['tiempo', 'funcion', 'se_ve', 'se_dice', 'texto_pantalla', 'nota', 'prompt_video'] as const;
const corto = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const DEL_EDITOR: Estado[] = ['haciendo', 'revision'];

/** Aplica un cambio y regresa la tarea nueva. Lanza un error si esa persona no puede hacerlo. */
export function aplicar(t: Tarea, o: Op, quien: Quien, ctx: { id: string; ahora: string }): Tarea {
  const solo = () => { if (quien !== 'dueno') throw new Error('Eso solo lo puede cambiar quien creó la tarea.'); };
  switch (o.op) {
    case 'toma': {
      if (!t.tomas.some((x) => x.id === o.tomaId)) throw new Error('Esa toma ya no existe. Recarga la página.');
      const c: Record<string, string> = {};
      for (const k of EDITABLES) if (typeof o.campos?.[k] === 'string') c[k] = corto(o.campos[k], 2000);
      return { ...t, tomas: t.tomas.map((x) => (x.id === o.tomaId ? { ...x, ...c } : x)) };
    }
    case 'agregar': {
      if (t.tomas.length >= 60) throw new Error('Ya son 60 tomas.');
      const i = o.despues ? t.tomas.findIndex((x) => x.id === o.despues) + 1 : t.tomas.length;
      const antes = t.tomas[i - 1]; const fin = antes?.tiempo.split('-')[1]?.trim() ?? '0:00';
      const n: TomaTarea = { id: ctx.id, tiempo: `${fin}-${fin}`, funcion: '', original: '', se_ve: '', se_dice: '', texto_pantalla: '', nota: '', prompt_video: '', audio: null };
      return { ...t, tomas: [...t.tomas.slice(0, i), n, ...t.tomas.slice(i)] };
    }
    case 'quitar': return { ...t, tomas: t.tomas.filter((x) => x.id !== o.tomaId) };
    case 'mover': {
      const i = t.tomas.findIndex((x) => x.id === o.tomaId), j = i + (o.a === 1 ? 1 : -1);
      if (i < 0 || j < 0 || j >= t.tomas.length) return t;
      const l = [...t.tomas]; [l[i], l[j]] = [l[j], l[i]]; return { ...t, tomas: l };
    }
    case 'datos': {
      solo();
      const c: Record<string, string> = {};
      for (const [k, n] of [['titulo', 160], ['editor', 80], ['entrega', 10], ['instrucciones', 4000]] as const) if (typeof o.campos?.[k] === 'string') c[k] = corto(o.campos[k], n);
      return { ...t, ...c };
    }
    case 'voz': solo(); return { ...t, voz: { id: corto(o.id, 60), nombre: corto(o.nombre, 120), velocidad: Math.min(1.2, Math.max(0.7, Number(o.velocidad) || 1)) } };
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
export function publica(t: Tarea): TareaPublica {
  const { token, brand_id, creative_id, link_activo, ...p } = t;
  void token; void brand_id; void creative_id; void link_activo;
  return p;
}
