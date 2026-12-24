'use client';
// =============================================================================
// Una tarea de clonado, como mesa de edición: el original partido en tomas sobre
// una línea de tiempo, el guion para copiar y un lugar de entrega por variante.
// La misma pantalla para quien la crea (que además corrige) y para el editor.
// =============================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2, Merge, Pause, Play, Plus, Repeat, Scissors, Send, Trash2, Upload } from 'lucide-react';
import { createBrowserClient } from '@/lib/supabase-browser';
import CopyButton from './CopyButton';
import { Aviso, CAMPO, fecha, Panel, PRIMARIO, SECUNDARIO } from './cerebro-ui';
import { cuadros } from '@/lib/tareas/cortes';
import { delHook, enHook, ESTADOS, letrerosDe, partes, reloj, tomaEn, type Estado, type Quien, type TareaPublica, type Toma, type Variante } from '@/lib/tareas/tipos';
import type { Pedido } from '@/lib/tareas/servidor';

export type Enviar = (p: Pedido) => Promise<{ subida?: { path: string; token: string } }>;
const PX_POR_SEGUNDO = 46;
const COPIA = '!px-2.5 !py-1.5 !bg-surface !text-accent';
const CONTROL = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink-2 hover:border-line-strong disabled:opacity-40';

/** Se guarda solo al dejar de escribir. Mientras se escribe, lo que llega del servidor no lo pisa. */
function Campo({ valor, etiqueta, onGuardar, filas = 1, clase = '' }: { valor: string; etiqueta: string; onGuardar: (v: string) => Promise<unknown>; filas?: number; clase?: string }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const [estado, setEstado] = useState<'' | 'guardando' | 'error'>('');
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guardar = async (x: string) => {
    if (espera.current) clearTimeout(espera.current);
    if (x === valor) { setBorrador(null); setEstado(''); return; }
    setEstado('guardando');
    try { await onGuardar(x); setBorrador((b) => (b === x ? null : b)); setEstado(''); } catch { setEstado('error'); }
  };
  useEffect(() => () => { if (espera.current) clearTimeout(espera.current); }, []);
  return (
    <span className="relative block">
      <textarea aria-label={etiqueta} rows={filas} value={borrador ?? valor}
        onChange={(e) => { const x = e.target.value; setBorrador(x); if (espera.current) clearTimeout(espera.current); espera.current = setTimeout(() => void guardar(x), 1200); }}
        onBlur={() => { if (borrador != null) void guardar(borrador); }}
        className={`${CAMPO} resize-y leading-relaxed [field-sizing:content] ${clase}`} />
      {estado && <span role="status" className={`absolute -bottom-4 right-1 text-[10px] ${estado === 'error' ? 'text-danger' : 'text-ink-4'}`}>{estado === 'error' ? 'No se guardó' : 'Guardando…'}</span>}
    </span>
  );
}

/** Los links de una nota se pueden abrir. */
function Nota({ texto }: { texto: string }) {
  return <p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-2">{texto.split(/(https?:\/\/\S+)/g).map((x, i) => (/^https?:\/\//.test(x) ? <a key={i} href={x} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{x.replace(/^https?:\/\/(www\.|next\.)?/, '').split('/')[0]}</a> : x))}</p>;
}

function Mesa({ tarea, variante, quien, enviar, onError }: { tarea: TareaPublica; variante: Variante; quien: Quien; enviar: Enviar; onError: (m: string) => void }) {
  const { tomas, duracion_s: total, referencia_url: url } = tarea;
  const video = useRef<HTMLVideoElement>(null), aguja = useRef<HTMLDivElement>(null), tira = useRef<HTMLDivElement>(null), lista = useRef<HTMLOListElement>(null);
  const [actual, setActual] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [repetir, setRepetir] = useState(true);
  const [lento, setLento] = useState(false);
  const [imagenes, setImagenes] = useState<Record<string, string>>({});
  // La palomita se pinta al tocarla; si no se guarda, se quita y sale el aviso.
  const [marcas, setMarcas] = useState<Record<string, boolean>>({});
  const hechas = useMemo(() => new Set(tomas.filter((x) => marcas[x.id] ?? tarea.hechas.includes(x.id)).map((x) => x.id)), [tomas, marcas, tarea.hechas]);
  const listas = tomas.filter((t) => hechas.has(t.id)).length;
  const pct = (s: number) => `${(s / total) * 100}%`;

  // Los cuadros salen del mismo video. Si se unen o cortan tomas, se vuelven a sacar.
  const huella = tomas.map((t) => `${t.id}:${t.a}:${t.b}`).join('|');
  const paraCuadros = useRef(tomas);
  useEffect(() => { paraCuadros.current = tomas; }, [tomas]);
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    void cuadros(url, paraCuadros.current, (id, im) => { if (vivo) setImagenes((x) => ({ ...x, [id]: im })); }, () => vivo).catch(() => undefined);
    return () => { vivo = false; };
  }, [url, huella]);

  const pintar = useCallback((s: number) => { if (aguja.current) aguja.current.style.left = `${(s / total) * 100}%`; }, [total]);
  const mostrar = useCallback((i: number) => {
    const fila = lista.current?.children[i] as HTMLElement | undefined;
    if (fila && lista.current) lista.current.scrollTo({ top: fila.offsetTop - lista.current.clientHeight / 3, behavior: 'smooth' });
    if (tira.current) tira.current.scrollTo({ left: (tomas[i].a / total) * tira.current.scrollWidth - tira.current.clientWidth / 3, behavior: 'smooth' });
  }, [tomas, total]);

  useEffect(() => {
    if (!tocando) return;
    let cuadro = 0;
    const paso = () => {
      const v = video.current;
      if (v) {
        const t = tomas[actual];
        if (repetir && t && (v.currentTime >= t.b - 0.03 || v.currentTime < t.a - 0.3)) v.currentTime = t.a + 0.01;
        else { const i = tomaEn(tomas, v.currentTime); if (i !== actual && !repetir) { setActual(i); mostrar(i); } }
        pintar(v.currentTime);
      }
      cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [tocando, repetir, actual, tomas, pintar, mostrar]);

  const irA = (i: number, tocar = true) => {
    const v = video.current, t = tomas[i];
    if (!v || !t) return;
    setActual(i); mostrar(i); v.currentTime = t.a + 0.01; pintar(t.a);
    if (tocar) { setRepetir(true); void v.play().catch(() => undefined); }
  };
  const completo = () => { const v = video.current; if (!v) return; setRepetir(false); v.currentTime = 0; setActual(0); void v.play().catch(() => undefined); };
  const pausa = () => { const v = video.current; if (!v) return; if (v.paused) void v.play().catch(() => undefined); else v.pause(); };
  const mandar = (p: Pedido) => void enviar(p).catch((e: Error) => onError(e.message));
  const marcar = (id: string, valor: boolean) => { setMarcas((m) => ({ ...m, [id]: valor })); enviar({ op: 'hecha', tomaId: id, valor }).catch((e: Error) => { setMarcas((m) => ({ ...m, [id]: !valor })); onError(e.message); }); };
  const t = tomas[actual] ?? tomas[0];

  const letrero = (x: Toma) => letrerosDe(variante, x);
  return (
    <section aria-label="Línea de tiempo" className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="grid lg:grid-cols-[19rem_minmax(0,1fr)]">
        <div className="border-b border-line p-4 lg:border-b-0 lg:border-r">
          <video ref={video} src={url} playsInline preload="auto" onClick={pausa} onPlay={() => setTocando(true)} onPause={() => setTocando(false)}
            onTimeUpdate={(e) => pintar(e.currentTarget.currentTime)} className="mx-auto max-h-[24rem] rounded-lg bg-surface-2 lg:max-h-[27rem]" />
          {t && <p className="mt-3 text-center text-sm font-semibold tabular-nums text-ink">Toma {actual + 1} de {tomas.length} <span className="font-normal text-ink-3">del {reloj(t.a)} al {reloj(t.b)}</span></p>}
          <div className="mt-2 grid grid-cols-[2.25rem_1fr_2.25rem] gap-2">
            <button aria-label="Toma anterior" className={CONTROL} disabled={actual === 0} onClick={() => irA(actual - 1)}><ChevronLeft className="h-4 w-4" /></button>
            <button className={CONTROL} onClick={() => { if (tocando && repetir) pausa(); else irA(actual); }}>{tocando && repetir ? <Pause className="h-3.5 w-3.5" /> : <Repeat className="h-3.5 w-3.5" />}{tocando && repetir ? 'Pausar' : 'Repetir esta toma'}</button>
            <button aria-label="Toma siguiente" className={CONTROL} disabled={actual >= tomas.length - 1} onClick={() => irA(actual + 1)}><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button className={CONTROL} onClick={completo}><Play className="h-3.5 w-3.5" />Ver completo</button>
            <button aria-pressed={lento} className={`${CONTROL} ${lento ? '!border-accent !bg-accent-soft !text-accent' : ''}`} onClick={() => { const n = !lento; setLento(n); if (video.current) video.current.playbackRate = n ? 0.5 : 1; }}>Lento</button>
          </div>
          {quien === 'dueno' && <button className={`${CONTROL} mt-2 w-full`} onClick={() => { const v = video.current; if (v) { v.pause(); mandar({ op: 'cortar', t: v.currentTime }); } }}><Scissors className="h-3.5 w-3.5" />Cortar donde está el video</button>}
        </div>

        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">Sustituye cada toma</h2>
            <p className="text-xs tabular-nums text-ink-3">{listas} de {tomas.length} listas</p>
          </div>
          <ol ref={lista} className="relative max-h-[32rem] divide-y divide-line overflow-y-auto lg:max-h-[33rem]">
            {tomas.map((x, i) => {
              const hecha = hechas.has(x.id), esta = i === actual, hook = enHook(variante, x);
              return (
                <li key={x.id} aria-current={esta || undefined} className={`flex items-center gap-3 px-4 py-2.5 ${esta ? 'bg-accent-soft' : ''}`}>
                  <button onClick={() => irA(i)} aria-label={`Ver la toma ${i + 1}`} className="relative h-[5.5rem] w-[3.1rem] shrink-0 overflow-hidden rounded-md bg-surface-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {imagenes[x.id] ? <img src={imagenes[x.id]} alt="" className={`h-full w-full object-cover ${hecha ? 'opacity-40' : ''}`} /> : <span className="flex h-full items-center justify-center text-xs text-ink-4">{i + 1}</span>}
                  </button>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-semibold tabular-nums text-ink">{reloj(x.a)} a {reloj(x.b)} <span className="ml-1 text-xs font-normal text-ink-3">{(x.b - x.a).toFixed(1)} s</span></p>
                    {hook && i === 0 && <p className="text-sm text-accent">En {variante.id}: {variante.cambia}</p>}
                    {quien === 'dueno' ? <Campo etiqueta={`Qué se ve en la toma ${i + 1}`} valor={x.se_ve} onGuardar={(v) => enviar({ op: 'toma', tomaId: x.id, se_ve: v })} clase="!px-2 !py-1" /> : <p className={`break-words text-sm ${hecha ? 'text-ink-4' : 'text-ink-2'}`}>{x.se_ve}</p>}
                  </div>
                  {quien === 'dueno' && i < tomas.length - 1 && <button title="Unir con la siguiente" aria-label={`Unir la toma ${i + 1} con la siguiente`} onClick={() => mandar({ op: 'unir', tomaId: x.id })} className="rounded p-1.5 text-ink-4 hover:text-ink"><Merge className="h-4 w-4" /></button>}
                  <button role="checkbox" aria-checked={hecha} aria-label={`Toma ${i + 1} sustituida`} onClick={() => marcar(x.id, !hecha)}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${hecha ? 'border-ok bg-ok text-on-accent' : 'border-line-strong bg-surface text-transparent hover:border-ok'}`}><Check className="h-4 w-4" /></button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div ref={tira} className="overflow-x-auto border-t border-line bg-inset px-4 pb-4 pt-3">
        <div className="relative" style={{ minWidth: `${Math.round(total * PX_POR_SEGUNDO)}px` }}>
          <div className="relative h-4 text-[10px] tabular-nums text-ink-3">{Array.from({ length: Math.floor(total / 2) + 1 }, (_, k) => k * 2).filter((s) => s < total - 0.5).map((s) => <span key={s} className="absolute" style={{ left: pct(s) }}>{s} s</span>)}</div>
          <div className="relative h-20">
            {tomas.map((x, i) => (
              <button key={x.id} onClick={() => irA(i)} aria-label={`Toma ${i + 1}, del ${reloj(x.a)} al ${reloj(x.b)}`} style={{ left: pct(x.a), width: `calc(${pct(x.b - x.a)} - 2px)`, backgroundImage: imagenes[x.id] ? `url(${imagenes[x.id]})` : undefined }}
                className={`absolute inset-y-0 overflow-hidden rounded bg-surface-2 bg-cover bg-center ${i === actual ? 'z-10 outline outline-2 outline-accent' : ''}`}>
                {hechas.has(x.id) && <span className="absolute inset-0 flex items-center justify-center bg-ok/60 text-on-accent"><Check className="h-4 w-4" /></span>}
              </button>
            ))}
          </div>
          {variante.letreros.length > 0 && (
            <div className="relative mt-1 h-7">{variante.letreros.map((l, i) => <span key={i} title={l.texto} style={{ left: pct(l.a), width: `calc(${pct(l.b - l.a)} - 2px)`, top: variante.letreros.some((m, k) => k < i && m.b > l.a + 0.1 && m.a < l.b - 0.1) ? '50%' : 0 }} className="absolute h-3 truncate rounded-sm bg-accent px-1 text-[9px] leading-3 text-on-accent">{l.texto.replace(/\n/g, ' ')}</span>)}</div>
          )}
          <div ref={aguja} aria-hidden className="pointer-events-none absolute bottom-0 top-3 z-20 w-0.5 bg-danger" style={{ left: 0 }} />
        </div>
      </div>
      {t && letrero(t).length > 0 && <p className="border-t border-line px-4 py-2.5 text-sm text-ink-2"><span className="text-ink-3">Letrero en esta toma: </span>{letrero(t).map((l) => l.texto.replace(/\n/g, ' ')).join(' / ')}</p>}
    </section>
  );
}

export default function TareaVista({ tarea, quien, enviar, arriba }: { tarea: TareaPublica; quien: Quien; enviar: Enviar; arriba?: React.ReactNode }) {
  const archivo = useRef<HTMLInputElement>(null);
  const [cual, setCual] = useState('V1');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comentario, setComentario] = useState('');
  const v = tarea.variantes.find((x) => x.id === cual) ?? tarea.variantes[0];
  const hacer = async (id: string, f: () => Promise<unknown>) => { setOcupado(id); setError(null); try { await f(); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setOcupado(null); } };
  const estado = (e: Estado) => hacer(`e-${e}`, () => enviar({ op: 'estado', estado: e }));
  const entregar = (f: File) => hacer('entrega', async () => {
    if (f.size > 500 * 1024 * 1024) throw new Error('El video pasa de 500 MB.');
    const { subida } = await enviar({ op: 'subida', nombre: f.name });
    if (!subida) throw new Error('No pude preparar la subida.');
    const r = await createBrowserClient().storage.from('creative-videos').uploadToSignedUrl(subida.path, subida.token, f, { contentType: f.type || undefined });
    if (r.error) throw new Error(r.error.message);
    await enviar({ op: 'entregar', path: subida.path, variante: v.id });
  });
  if (!v) return <Aviso>Esta tarea no tiene variantes.</Aviso>;
  const entregas = tarea.entregas.filter((e) => e.variante === v.id);
  const conVoz = tarea.variantes.some((x) => x.guion.trim());

  const dueno = quien === 'dueno';
  const cambiar = (id: string, p: Pedido) => hacer(id, () => enviar(p));
  const nueva = () => hacer('nueva', async () => { await enviar({ op: 'variante_nueva', desde: v.id }); setCual(`V${Math.max(...[...tarea.variantes.map((x) => x.id), ...tarea.entregas.map((e) => e.variante)].map((x) => Number(x.slice(1)) || 0)) + 1}`); });
  const quitar = () => { if (confirm(`¿Quitar ${v.id}? Se borran su hook y su guion.`)) void hacer('quitar', async () => { await enviar({ op: 'variante_borrar', id: v.id }); setCual(tarea.variantes.find((x) => x.id !== v.id)?.id ?? 'V1'); }); };
  const [hook, cuerpo] = partes(v.guion);
  const otras = tarea.variantes.some((x) => x.guion.trim() && partes(x.guion)[1] !== cuerpo);
  const rotulo = 'block text-xs text-ink-3';

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words font-[family-name:var(--font-serif)] text-xl font-bold tracking-tight text-ink">{tarea.titulo}</h1>
          <p className="mt-1 text-sm text-ink-3">{ESTADOS[tarea.estado]}{tarea.entrega ? `, entrega ${fecha(`${tarea.entrega}T12:00:00-06:00`)}` : ''}</p>
        </div>
        {quien === 'dueno' && tarea.estado === 'revision' && <div className="flex gap-2"><button className={SECUNDARIO} disabled={Boolean(ocupado)} onClick={() => void estado('cambios')}>Pedir cambios</button><button className={PRIMARIO} disabled={Boolean(ocupado)} onClick={() => void estado('aprobada')}>Aprobar</button></div>}
      </header>
      {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
      {arriba}

      <div role="group" aria-label="Variantes" className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
        {tarea.variantes.map((x) => {
          const lista = tarea.entregas.some((e) => e.variante === x.id);
          return (
            <button key={x.id} aria-pressed={x.id === v.id} onClick={() => setCual(x.id)} className={`flex min-w-0 items-start gap-2 rounded-lg border px-3 py-2.5 text-left ${x.id === v.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-line-strong'}`}>
              <span className={`text-sm font-semibold ${x.id === v.id ? 'text-accent' : 'text-ink'}`}>{x.id}</span>
              <span className="line-clamp-2 min-w-0 flex-1 text-xs leading-snug text-ink-2">{x.hook.replace(/\n/g, ' ')}</span>
              {lista && <Check aria-label="Entregada" className="h-4 w-4 shrink-0 text-ok" />}
            </button>
          );
        })}
        {dueno && tarea.variantes.length < 12 && <button disabled={Boolean(ocupado)} onClick={() => void nueva()} className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-xs font-medium text-accent disabled:opacity-50"><Plus className="h-3.5 w-3.5" />Agregar variante</button>}
      </div>

      {dueno && (
        <Panel titulo={`Hook de ${v.id}`} pista="Se guarda solo. Lo que cambies aquí también cambia en el guion y en lo que ve tu editor."
          accion={tarea.variantes.length > 1 ? <button className={SECUNDARIO} disabled={Boolean(ocupado)} onClick={quitar}><Trash2 className="h-3.5 w-3.5" />Quitar {v.id}</button> : undefined}>
          <div className="grid gap-4 sm:grid-cols-2">
            {hook && <div className="space-y-1"><span className={rotulo}>Lo que se dice al inicio</span><Campo key={`h${v.id}`} etiqueta={`Hook de ${v.id}`} valor={hook} filas={2} onGuardar={(x) => enviar({ op: 'variante', id: v.id, campos: { hook: x } })} /></div>}
            {v.letreros.map((l, i) => delHook(v, l) && <div key={`${v.id}-${i}`} className="space-y-1"><span className={rotulo}>Letrero, {reloj(l.a)} a {reloj(l.b)}</span><Campo etiqueta={`Letrero del hook ${i + 1}`} valor={l.texto} filas={2} onGuardar={(x) => enviar({ op: 'letrero', id: v.id, i, campos: { texto: x } })} /></div>)}
            {v.porque && <p className="text-xs text-ink-3 sm:col-span-2 sm:order-last">Por qué este hook: {v.porque}</p>}
            <div className="space-y-1"><span className={rotulo}>Con qué toma abre. Vacío: la misma del original</span><Campo key={`c${v.id}`} etiqueta={`Primera toma de ${v.id}`} valor={v.cambia} filas={2} onGuardar={(x) => enviar({ op: 'variante', id: v.id, campos: { cambia: x } })} /></div>
          </div>
        </Panel>
      )}

      <Mesa tarea={tarea} variante={v} quien={quien} enviar={enviar} onError={setError} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          {conVoz && (
            <Panel titulo={`Guion de ${v.id}`} pista={`Cópialo y pégalo en ElevenLabs.${/Fil Ink/.test(v.guion) ? ' “Fil Ink” es para que lo pronuncie bien; en pantalla se escribe Feel Ink.' : ''}`} accion={<CopyButton text={v.guion} label="Copiar guion" className="!border-accent !bg-accent !text-on-accent" />}>
              <Campo key={v.id} etiqueta={`Guion de ${v.id}`} valor={v.guion} filas={6} onGuardar={(x) => enviar({ op: 'variante', id: v.id, campos: { guion: x } })} />
              {dueno && cuerpo && otras && <div className="mt-5 flex flex-wrap items-center gap-3"><button className={SECUNDARIO} disabled={Boolean(ocupado)} onClick={() => void cambiar('cuerpo', { op: 'cuerpo', id: v.id })}>Usar este cuerpo en todas</button><span className="text-xs text-ink-3">El cuerpo no es igual en todas las variantes. Cada una conserva su hook.</span></div>}
            </Panel>
          )}
          {(v.letreros.length > 0 || dueno) && (
            <Panel titulo={`Letreros de ${v.id}`} accion={<div className="flex gap-2">{dueno && <button className={SECUNDARIO} disabled={Boolean(ocupado)} onClick={() => void cambiar('letrero', { op: 'letrero_nuevo', id: v.id })}><Plus className="h-3.5 w-3.5" />Agregar</button>}{v.letreros.length > 0 && <CopyButton text={v.letreros.map((l) => l.texto).join('\n\n')} label="Copiar todos" className={COPIA} />}</div>}>
              {!v.letreros.length && <p className="text-xs text-ink-3">Este video no lleva letreros.</p>}
              <ul className="divide-y divide-line">{v.letreros.map((l, i) => (
                <li key={`${v.id}-${i}`} className={`flex items-start gap-3 py-2.5 ${dueno ? 'flex-wrap sm:flex-nowrap' : ''}`}>
                  {dueno ? <span className="flex shrink-0 items-center gap-1 text-xs text-ink-3">{(['a', 'b'] as const).map((k) => <input key={`${k}${l[k]}`} type="number" step="0.1" min="0" aria-label={`Letrero ${i + 1}, segundo en que ${k === 'a' ? 'aparece' : 'se va'}`} defaultValue={l[k]} onBlur={(e) => { const n = Number(e.target.value), campo = e.target; if (e.target.value === '' || !Number.isFinite(n)) campo.value = String(l[k]); else if (n !== l[k]) void enviar({ op: 'letrero', id: v.id, i, campos: { [k]: n } }).catch((x: Error) => { campo.value = String(l[k]); setError(x.message); }); }} className={`${CAMPO} !w-[4.25rem] !px-2 !py-1 !text-xs tabular-nums`} />)}s</span> : <span className="w-24 shrink-0 pt-1.5 text-xs tabular-nums text-ink-3">{reloj(l.a)} a {reloj(l.b)}</span>}
                  <div className={dueno ? 'order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-0' : 'min-w-0 flex-1'}>{quien === 'dueno' ? <Campo etiqueta={`Letrero ${i + 1}`} valor={l.texto} onGuardar={(x) => enviar({ op: 'letrero', id: v.id, i, campos: { texto: x } })} clase="!px-2 !py-1" /> : <p className="whitespace-pre-wrap break-words pt-1 text-sm font-medium text-ink">{l.texto}</p>}</div>
                  <CopyButton text={l.texto} className={COPIA} />
                  {dueno && <button aria-label={`Quitar el letrero ${i + 1}`} title="Quitar" disabled={Boolean(ocupado)} onClick={() => void cambiar('letrero', { op: 'letrero_borrar', id: v.id, i })} className="rounded p-1.5 text-ink-4 hover:text-danger"><Trash2 className="h-4 w-4" /></button>}
                </li>))}</ul>
            </Panel>
          )}
          {dueno && <Panel titulo="Subtítulos y audio" pista="Iguales para todas las variantes."><div className="grid gap-4 sm:grid-cols-2">{(['subtitulos', 'audio'] as const).map((k) => <div key={k} className="space-y-1"><span className={rotulo}>{k === 'audio' ? 'Audio' : 'Subtítulos'}</span><Campo etiqueta={k === 'audio' ? 'Audio' : 'Subtítulos'} valor={tarea[k]} filas={2} onGuardar={(x) => enviar({ op: 'datos', campos: { [k]: x } })} /></div>)}</div></Panel>}
          {!dueno && (tarea.subtitulos || tarea.audio) && <dl className="space-y-1 text-sm text-ink-2">{tarea.subtitulos && <div><dt className="inline text-ink-3">Subtítulos: </dt><dd className="inline">{tarea.subtitulos}</dd></div>}{tarea.audio && <div><dt className="inline text-ink-3">Audio: </dt><dd className="inline">{tarea.audio}</dd></div>}</dl>}
        </div>

        <div className="min-w-0 space-y-5">
          <Panel titulo={`Entrega de ${v.id}`}>
            <div className="space-y-4">
              {quien === 'editor' && <>
                <button className={`${PRIMARIO} w-full`} disabled={Boolean(ocupado)} onClick={() => archivo.current?.click()}>{ocupado === 'entrega' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{ocupado === 'entrega' ? 'Subiendo…' : entregas.length ? `Subir otra versión de ${v.id}` : `Subir ${v.id} terminada`}</button>
                <input ref={archivo} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void entregar(f); }} />
              </>}
              {entregas.length === 0 ? (quien === 'dueno' && <p className="text-xs text-ink-3">Todavía no entregan {v.id}.</p>) : <ul className="space-y-4">{entregas.map((e, i) => <li key={e.id} className="space-y-1"><video src={e.url} controls playsInline preload="metadata" className="max-h-96 w-full rounded-lg bg-surface-2" /><p className="text-xs text-ink-3">Versión {entregas.length - i}, {fecha(e.fecha)}. <a className="text-accent" href={`${e.url}?download`}>Descargar</a></p></li>)}</ul>}
            </div>
          </Panel>
          {quien === 'editor' && tarea.nota && <Panel titulo="Nota"><Nota texto={tarea.nota} /></Panel>}
          <Panel titulo="Comentarios">
            <ul className="mb-3 space-y-2">{tarea.comentarios.map((c) => <li key={c.id} className="text-sm"><span className="text-xs text-ink-4">{c.de === quien ? 'Tú' : c.de === 'dueno' ? tarea.marca : tarea.editor || 'Editor'}, {fecha(c.fecha)}</span><p className="whitespace-pre-wrap break-words text-ink-2">{c.texto}</p></li>)}</ul>
            <div className="flex gap-2"><input className={CAMPO} aria-label="Comentario" placeholder="Escribe un comentario" value={comentario} onChange={(e) => setComentario(e.target.value)} /><button className={SECUNDARIO} disabled={!comentario.trim() || Boolean(ocupado)} onClick={() => void hacer('comentar', async () => { await enviar({ op: 'comentar', texto: comentario }); setComentario(''); })}><Send className="h-3.5 w-3.5" />Enviar</button></div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
