'use client';

// =============================================================================
// /clonador/[id] — un video ganador y sus variantes (modo simple).
//
//   1. Se analiza solo al abrir.
//   2. "Esto entendí" + qué cambiar (persona, hook, guion, más corto) → Crear.
//   3. Cada variante se produce sola: persona → voz → video → MP4.
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Loader2, Wand2, Download, Trash2, RefreshCw, UserRound, AlertTriangle, ChevronDown, ChevronRight, Check, Upload, Sparkles, X } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useMe } from '@/lib/use-me';
import type { Cambios, Trabajo, Variante } from '@/lib/clonador/tipos';
import { INPUT, subirArchivo } from '@/components/clonador/comun';
import { createBrowserClient } from '@/lib/supabase-browser';

const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-50';
const BTN2 = 'inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-2 disabled:opacity-50';
const CARD = 'rounded-xl border border-line bg-surface p-4';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init ? { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) } } : undefined);
  const d = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(d.error ?? `El servidor respondió ${r.status}`);
  return d;
}

export default function TrabajoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me, activeBrand, setActiveBrandId } = useMe();
  const [job, setJob] = useState<Trabajo | null>(null);
  const [vars, setVars] = useState<Variante[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const auto = useRef(false);

  const analizar = useCallback(async () => {
    setAnalizando(true);
    setError(null);
    try {
      const d = await api<{ item: Trabajo }>(`/api/clonador/${id}/analizar`, { method: 'POST', body: '{}' });
      setJob(d.item);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo analizar');
    } finally {
      setAnalizando(false);
    }
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(async () => {
      try {
        const d = await api<{ item: Trabajo; variantes: Variante[] }>(`/api/clonador/${id}`);
        setJob(d.item);
        setVars(d.variantes.filter((v) => v.pipeline));
        // El análisis se lanza solo, y también se rehace si es de antes de la versión simple.
        if ((!d.item.analysis || d.item.analysis.productoVisual === undefined) && !auto.current) {
          auto.current = true;
          void analizar();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'No se pudo cargar');
      }
    });
  }, [id, analizar]);

  const cambiar = useCallback((v: Variante) => setVars((xs) => xs.map((x) => (x.id === v.id ? v : x))), []);

  const borrarTodo = async () => {
    if (!confirm('¿Borrar este video y todas sus variantes?')) return;
    await api(`/api/clonador/${id}`, { method: 'DELETE' });
    router.push('/clonador');
  };

  return (
    <main className="flex-1 min-h-screen">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={setActiveBrandId} />
      <section className="px-4 sm:px-6 py-6">
        <div className="max-w-[1100px] mx-auto space-y-5">
          <div className="flex items-center justify-between">
            <Link href="/clonador" className="text-xs text-ink-3 hover:text-ink inline-flex items-center gap-1"><ArrowLeft className="h-3.5 w-3.5" /> Clonador</Link>
            {job && <button className={BTN2} onClick={borrarTodo}><Trash2 className="h-3.5 w-3.5" /> Borrar</button>}
          </div>
          {error && <p className="text-xs text-danger rounded-lg border border-danger/40 bg-danger-soft px-3 py-2">{error}</p>}

          {!job ? (
            <p className="flex items-center gap-2 text-xs text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p>
          ) : (
            <>
              <Entendi job={job} analizando={analizando} onReanalizar={analizar} onJob={setJob}
                onCreadas={(vs) => setVars((xs) => [...vs, ...xs])} onError={setError} />
              {vars.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {vars.map((v) => (
                    <Tarjeta key={v.id} v={v} onChange={cambiar} onDelete={() => setVars((xs) => xs.filter((x) => x.id !== v.id))} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Lo que entendió del video + qué cambiar
// ---------------------------------------------------------------------------

const OPCIONES: Array<{ k: keyof Cambios; label: string }> = [
  { k: 'persona', label: 'Otra persona' },
  { k: 'lugar', label: 'Otro lugar' },
  { k: 'hook', label: 'Hook nuevo' },
  { k: 'guion', label: 'Guion potenciado' },
  { k: 'corto', label: 'Más corto' },
];

function Entendi({ job, analizando, onReanalizar, onCreadas, onError, onJob }: {
  job: Trabajo; analizando: boolean; onReanalizar: () => void; onJob: (j: Trabajo) => void;
  onCreadas: (v: Variante[]) => void; onError: (e: string | null) => void;
}) {
  const [cambios, setCambios] = useState<Cambios>({ persona: true, lugar: true, hook: true, guion: true, corto: false });
  const [n, setN] = useState(3);
  const [extra, setExtra] = useState('');
  const [creando, setCreando] = useState(false);
  const [modo, setModo] = useState<'variantes' | 'exacto'>(job.exacto ? 'exacto' : 'variantes');
  const a = job.analysis;
  const listo = a && a.productoVisual !== undefined && !analizando;
  const [saldo, setSaldo] = useState<{ creditos: number | null; usd: number | null } | null>(null);
  useEffect(() => { void api<{ creditos: number | null; usd: number | null }>('/api/clonador/saldo').then(setSaldo).catch(() => {}); }, []);
  // Estimado por variante: foto ($0.09) + video hablando (~$0.05 por segundo).
  const segundos = cambios.corto ? 15 : Math.min(40, a?.ritmo.duracion ?? 25);
  const porVariante = (cambios.persona || cambios.lugar ? 0.09 : 0) + segundos * 0.0505;

  const crear = async () => {
    setCreando(true);
    onError(null);
    try {
      const d = await api<{ items: Variante[] }>(`/api/clonador/${job.id}/crear`, { method: 'POST', body: JSON.stringify({ cambios, n, extra }) });
      onCreadas(d.items);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No se pudieron crear');
    } finally {
      setCreando(false);
    }
  };

  return (
    <div className={`${CARD} grid gap-5 md:grid-cols-[200px_1fr]`}>
      {job.video_url
        ? <video src={job.video_url} controls playsInline className="w-full rounded-lg bg-inset aspect-[9/16] object-cover" />
        : <div className="aspect-[9/16] rounded-lg bg-inset" />}
      <div className="space-y-4 min-w-0">
        {!listo ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 py-10 text-sm text-ink-2">
            <Loader2 className="h-6 w-6 animate-spin" />
            Viendo tu video… (30 a 90 segundos)
          </div>
        ) : (
          <>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">Esto entendí</p>
              <div className="mt-2 space-y-1.5 text-sm">
                <p><span className="text-ink-3">Hook:</span> <span className="font-semibold">“{a.hook || a.headline || 'sin voz'}”</span></p>
                <p><span className="text-ink-3">Por qué vende:</span> {a.porQueFunciona}</p>
                <p><span className="text-ink-3">Quién sale:</span> {a.persona || 'nadie a cámara'}</p>
                <p className="text-xs text-ink-3">{a.formato} · {a.ritmo.duracion ?? '?'} s</p>
              </div>
              <button className="mt-1 text-[11px] text-ink-4 underline" onClick={onReanalizar}>¿No es así? Vuelve a verlo</button>
            </div>

            <div className="inline-flex rounded-lg border border-line p-0.5">
              {([['variantes', 'Variantes nuevas'], ['exacto', 'Clonar exacto']] as const).map(([k, label]) => (
                <button key={k} onClick={() => setModo(k)}
                  className={`rounded-md px-3 py-1.5 text-xs ${modo === k ? 'bg-accent text-on-accent font-semibold' : 'text-ink-3'}`}>{label}</button>
              ))}
            </div>
            {modo === 'exacto' ? <ClonExacto job={job} onJob={onJob} onCreadas={onCreadas} onError={onError} /> : <>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">¿Qué le cambio?</p>
              <div className="flex flex-wrap gap-2">
                {OPCIONES.map((o) => (
                  <button key={o.k} onClick={() => setCambios((c) => ({ ...c, [o.k]: !c[o.k] }))}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs ${cambios[o.k] ? 'border-accent bg-accent-soft font-semibold text-ink' : 'border-line text-ink-3'}`}>
                    {cambios[o.k] && <Check className="h-3.5 w-3.5" />} {o.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-ink-3">¿Cuántas?</span>
                {[1, 3, 5].map((x) => (
                  <button key={x} onClick={() => setN(x)}
                    className={`h-8 w-8 rounded-lg border text-xs ${n === x ? 'border-accent bg-accent-soft font-semibold' : 'border-line text-ink-3'}`}>{x}</button>
                ))}
              </div>
              <input className={INPUT} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Algo más (opcional): ej. una mujer de 40, un hook de envidia…" />
            </div>

            <button className={`${BTN} w-full sm:w-auto`} disabled={creando} onClick={crear}>
              {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {creando ? 'Escribiendo las variantes…' : `Crear ${n} variante${n > 1 ? 's' : ''} · ≈ $${(porVariante * n).toFixed(2)} USD`}
            </button>
            <p className="text-[11px] text-ink-3">
              Kie.ai: ≈ ${porVariante.toFixed(2)} por variante (foto + {segundos} s de video). La voz usa caracteres de tu plan de ElevenLabs.
              {saldo?.creditos != null && <> · Saldo en Kie: <strong>{Math.round(saldo.creditos).toLocaleString('es-MX')} créditos (≈ ${saldo.usd?.toFixed(2)})</strong></>}
            </p>
            </>}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Una variante: se produce sola
// ---------------------------------------------------------------------------

const PASOS = [
  { k: 'imagen', label: 'Persona' },
  { k: 'voz', label: 'Voz' },
  { k: 'video', label: 'Video' },
  { k: 'montaje', label: 'Subtítulos' },
] as const;

const PASOS_EXACTO = [
  { k: 'voz', label: 'Cambiando la voz' },
  { k: 'video', label: 'Clonando el video (2 a 6 min)' },
  { k: 'montaje', label: 'Uniendo' },
] as const;

function Tarjeta({ v, onChange, onDelete }: { v: Variante; onChange: (v: Variante) => void; onDelete: () => void }) {
  const p = v.pipeline!;
  const [guion, setGuion] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const listo = p.paso === 'listo';
  const esperando = (p.paso === 'imagen' && !!p.imagenTask) || (p.paso === 'video' && !!p.videoTask);

  // Avanza sola: un paso a la vez; si está esperando a Kie, revisa cada 10 s.
  useEffect(() => {
    if (listo || p.error) return;
    let cancelado = false;
    const t = setTimeout(() => {
      void api<{ item: Variante }>(`/api/clonador/variante/${v.id}/avanzar`, { method: 'POST', body: '{}' })
        .then((d) => { if (!cancelado) onChange(d.item); })
        .catch(() => { if (!cancelado) setTimeout(() => onChange({ ...v, updated_at: new Date().toISOString() }), 10000); });
    }, esperando ? 10000 : 400);
    return () => { cancelado = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.updated_at, listo, p.error]);

  const accion = async (body: Record<string, boolean>) => {
    setOcupado(true);
    try {
      const d = await api<{ item: Variante }>(`/api/clonador/variante/${v.id}/avanzar`, { method: 'POST', body: JSON.stringify(body) });
      onChange(d.item);
    } finally {
      setOcupado(false);
    }
  };

  const pasos = p.modo === 'exacto' ? PASOS_EXACTO : PASOS;
  const iPaso = pasos.findIndex((x) => x.k === p.paso);

  return (
    <div className={`${CARD} space-y-3`}>
      <div className="relative aspect-[9/16] rounded-lg bg-inset overflow-hidden">
        {listo && v.final_url ? (
          <video src={v.final_url} controls playsInline className="h-full w-full object-cover" />
        ) : (
          <>
            {p.imagenUrl && <img src={p.imagenUrl} alt="" className="h-full w-full object-cover opacity-80" />}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30 text-white text-xs">
              {p.error ? <AlertTriangle className="h-6 w-6" /> : <Loader2 className="h-6 w-6 animate-spin" />}
              <span className="px-3 text-center">{p.error ? 'Se detuvo' : `${pasos[iPaso]?.label ?? 'Preparando'}…`}</span>
            </div>
          </>
        )}
      </div>

      {!listo && (
        <div className="flex gap-1">
          {pasos.map((x, i) => (
            <div key={x.k} className={`h-1 flex-1 rounded-full ${i < iPaso ? 'bg-accent' : i === iPaso ? (p.error ? 'bg-danger' : 'bg-accent/50 animate-pulse') : 'bg-inset'}`} />
          ))}
        </div>
      )}

      <div className="space-y-1">
        <p className="text-sm font-semibold">{v.hook_type}</p>
        <p className="text-[11px] text-ink-3 flex items-center gap-1"><UserRound className="h-3 w-3" /> {v.avatar}</p>
        <p className="text-xs text-ink-2">“{v.hook}”</p>
      </div>

      {p.error && (
        <div className="rounded-lg border border-danger/40 bg-danger-soft px-2.5 py-2 text-[11px] text-danger space-y-1.5">
          <p>{p.error}</p>
          <button className={BTN2} disabled={ocupado} onClick={() => void accion({ reintentar: true })}><RefreshCw className="h-3 w-3" /> Reintentar</button>
        </div>
      )}
      {v.checks && !v.checks.ok && (
        <p className="text-[11px] text-warn flex items-start gap-1"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" /> {v.checks.problemas.join(' · ')}</p>
      )}

      {(p.costo?.imagenUsd || p.costo?.videoUsd || p.costo?.vozCaracteres) ? (
        <p className="text-[11px] text-ink-3">
          Costó ≈ <strong className="text-ink-2">${((p.costo?.imagenUsd ?? 0) + (p.costo?.videoUsd ?? 0)).toFixed(2)} USD</strong> en Kie
          {p.costo?.vozCaracteres ? ` · ${p.costo.vozCaracteres.toLocaleString('es-MX')} caracteres de ElevenLabs` : ''}
        </p>
      ) : null}
      <button className="text-[11px] text-ink-3 inline-flex items-center gap-1" onClick={() => setGuion((x) => !x)}>
        {guion ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />} Guion
      </button>
      {guion && <p className="text-xs text-ink-2 whitespace-pre-line">{v.script}</p>}

      <div className="flex flex-wrap gap-2 pt-1">
        {listo && v.final_url && (
          <a href={v.final_url} download={`${v.code ?? 'variante'}.mp4`} target="_blank" rel="noreferrer" className={BTN2}><Download className="h-3 w-3" /> Descargar</a>
        )}
        {(listo || p.error) && p.modo !== 'exacto' && (
          <button className={BTN2} disabled={ocupado} onClick={() => void accion({ otraPersona: true })}><UserRound className="h-3 w-3" /> Otra persona</button>
        )}
        <button className={`${BTN2} ml-auto`} title="Borrar"
          onClick={() => { if (confirm('¿Borrar esta variante?')) void api(`/api/clonador/variante/${v.id}`, { method: 'DELETE' }).then(onDelete); }}>
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Clonar exacto: mismo video, otra persona
// ---------------------------------------------------------------------------

function ClonExacto({ job, onJob, onCreadas, onError }: {
  job: Trabajo; onJob: (j: Trabajo) => void; onCreadas: (v: Variante[]) => void; onError: (e: string | null) => void;
}) {
  const [genero, setGenero] = useState<'mujer' | 'hombre' | 'mezcla'>('hombre');
  const [n, setN] = useState(3);
  const [instruccion, setInstruccion] = useState('');
  const [ref, setRef] = useState<{ url: string; nombre: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [elegidos, setElegidos] = useState<string[]>([]);
  const ex = job.exacto;
  const candidatos = ex?.candidatos ?? [];
  const generando = candidatos.some((c) => c.estado === 'generando');
  const dur = ex?.duracion ?? Math.min(30, job.analysis?.ritmo.duracion ?? 20);
  const porClon = dur * 0.063;

  // Revisa cada 8 s mientras haya fotos generándose.
  useEffect(() => {
    if (!generando) return;
    const t = setInterval(() => {
      void api<{ item: Trabajo }>(`/api/clonador/${job.id}/personas`).then((d) => onJob(d.item)).catch(() => {});
    }, 8000);
    return () => clearInterval(t);
  }, [generando, job.id, onJob]);

  const correr = async (nombre: string, fn: () => Promise<void>) => {
    setOcupado(nombre);
    onError(null);
    try { await fn(); } catch (e) { onError(e instanceof Error ? e.message : 'Falló'); } finally { setOcupado(null); }
  };

  const generar = () => correr('generar', async () => {
    const d = await api<{ item: Trabajo }>(`/api/clonador/${job.id}/personas`, { method: 'POST', body: JSON.stringify({ genero, n, instruccion, refUrl: ref?.url ?? null }) });
    onJob(d.item);
  });

  const subirRef = (f: File | undefined) => f && correr('ref', async () => {
    const up = await subirArchivo(createBrowserClient(), f, 'foto');
    setRef({ url: up.url, nombre: f.name });
  });

  const subirPropias = (files: FileList | null) => files?.length && correr('propias', async () => {
    const urls: string[] = [];
    for (const f of Array.from(files).slice(0, 8)) urls.push((await subirArchivo(createBrowserClient(), f, 'foto')).url);
    const d = await api<{ item: Trabajo }>(`/api/clonador/${job.id}/personas`, { method: 'PATCH', body: JSON.stringify({ agregar: urls }) });
    onJob(d.item);
    const nuevos = d.item.exacto?.candidatos.slice(0, urls.length).map((c) => c.id) ?? [];
    setElegidos((xs) => [...xs, ...nuevos]);
  });

  const quitar = (id: string) => correr('quitar', async () => {
    const d = await api<{ item: Trabajo }>(`/api/clonador/${job.id}/personas`, { method: 'PATCH', body: JSON.stringify({ quitar: id }) });
    onJob(d.item);
    setElegidos((xs) => xs.filter((x) => x !== id));
  });

  const clonar = () => correr('clonar', async () => {
    const d = await api<{ items: Variante[] }>(`/api/clonador/${job.id}/clonar`, {
      method: 'POST', body: JSON.stringify({ ids: elegidos, genero: genero === 'mezcla' ? undefined : genero }),
    });
    onCreadas(d.items);
    setElegidos([]);
  });

  const toggle = (id: string) => setElegidos((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const PILL = (on: boolean) => `rounded-lg border px-3 py-1.5 text-xs ${on ? 'border-accent bg-accent-soft font-semibold text-ink' : 'border-line text-ink-3'}`;

  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-3">El mismo video, con los mismos movimientos y la misma voz cambiada de persona. Primero eliges a la persona.</p>

      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">1 · Personas</p>
        <div className="flex flex-wrap items-center gap-2">
          {([['hombre', 'Hombre'], ['mujer', 'Mujer'], ['mezcla', 'Mezcla']] as const).map(([k, l]) => (
            <button key={k} className={PILL(genero === k)} onClick={() => setGenero(k)}>{l}</button>
          ))}
          <span className="ml-2 text-xs text-ink-3">¿Cuántas?</span>
          {[2, 3, 4].map((x) => <button key={x} className={PILL(n === x)} onClick={() => setN(x)}>{x}</button>)}
        </div>
        <input className={INPUT} value={instruccion} onChange={(e) => setInstruccion(e.target.value)}
          placeholder="Instrucción (opcional): ej. que el tatuaje del brazo sea un dragón japonés a color" />
        <div className="flex flex-wrap items-center gap-2">
          <label className={`${BTN2} cursor-pointer`}>
            {ocupado === 'ref' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
            {ref ? 'Cambiar imagen de referencia' : 'Imagen de referencia (opcional)'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => void subirRef(e.target.files?.[0])} />
          </label>
          {ref && (
            <span className="inline-flex items-center gap-1 text-[11px] text-ink-2">
              <img src={ref.url} alt="" className="h-7 w-7 rounded object-cover" /> {ref.nombre}
              <button onClick={() => setRef(null)} className="text-ink-4 hover:text-ink"><X className="h-3 w-3" /></button>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN} disabled={!!ocupado} onClick={generar}>
            {ocupado === 'generar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {ocupado === 'generar' ? 'Preparando el video…' : `Generar ${n} personas · ≈ $${(n * 0.09).toFixed(2)}`}
          </button>
          <label className={`${BTN2} cursor-pointer`}>
            {ocupado === 'propias' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />} O sube tus imágenes
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => void subirPropias(e.target.files)} />
          </label>
        </div>
        <p className="text-[11px] text-ink-4">Tus imágenes deben tener la misma pose y encuadre que el inicio del video (cabeza, hombros y torso a la vista).</p>
      </div>

      {candidatos.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">2 · Elige a quién clonar</p>
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {ex?.frame0Url && (
              <div className="space-y-1">
                <img src={ex.frame0Url} alt="" className="aspect-[9/16] w-full rounded-lg object-cover opacity-60" />
                <p className="text-[10px] text-ink-4 text-center">Original</p>
              </div>
            )}
            {candidatos.map((c) => {
              const on = elegidos.includes(c.id);
              return (
                <div key={c.id} className="relative space-y-1">
                  <button disabled={c.estado !== 'listo'} onClick={() => toggle(c.id)}
                    className={`relative block w-full aspect-[9/16] rounded-lg overflow-hidden bg-inset border-2 ${on ? 'border-accent' : 'border-transparent'}`}>
                    {c.url && <img src={c.url} alt="" className="h-full w-full object-cover" />}
                    {c.estado === 'generando' && <span className="absolute inset-0 flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-ink-3" /></span>}
                    {c.estado === 'fallo' && <span className="absolute inset-0 flex items-center justify-center p-1 text-[10px] text-danger text-center">{c.error ?? 'Falló'}</span>}
                    {on && <span className="absolute top-1 right-1 rounded-full bg-accent p-0.5 text-on-accent"><Check className="h-3 w-3" /></span>}
                  </button>
                  <button onClick={() => void quitar(c.id)} className="absolute top-1 left-1 rounded-full bg-black/50 p-0.5 text-white" title="Quitar"><X className="h-3 w-3" /></button>
                </div>
              );
            })}
          </div>
          <button className={BTN} disabled={!!ocupado || !elegidos.length} onClick={clonar}>
            {ocupado === 'clonar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            {elegidos.length ? `Clonar con ${elegidos.length} · ≈ $${(elegidos.length * porClon).toFixed(2)} USD` : 'Toca las personas que quieres'}
          </button>
          <p className="text-[11px] text-ink-3">Kie.ai: ≈ ${porClon.toFixed(2)} por clon ({Math.round(dur)} s a 720p). La voz usa tu plan de ElevenLabs.{ex?.costoFotos ? ` Fotos generadas: ≈ $${ex.costoFotos.toFixed(2)}.` : ''}</p>
        </div>
      )}
    </div>
  );
}
