'use client';

// =============================================================================
// /clonador/[id] — un video ganador y sus variantes.
//
//   1. Referencia y ficha     el video que vendió + lo que se puede afirmar
//   2. Desarme                hook, beats con segundos, ritmo, por qué vende
//   3. Variantes              la matriz: un cuerpo × hooks × cierres
//   4. Producción por variante: tomas (Kie) → voz (ElevenLabs) → montaje → MP4
//   5. Registro               link publicado y resultados a los 3-7 días
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Loader2, Sparkles, Wand2, Film, Mic, Download, Trash2, Upload, RefreshCw,
  CheckCircle2, AlertTriangle, ChevronDown, ChevronRight, Save,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useMe } from '@/lib/use-me';
import { createBrowserClient } from '@/lib/supabase-browser';
import type { FichaProducto, Resultados, TextoPantalla, Toma, Trabajo, Variante } from '@/lib/clonador/tipos';
import { FichaEditor, INPUT, subirArchivo } from '@/components/clonador/comun';

const BTN = 'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:opacity-90 disabled:opacity-50';
const BTN2 = 'inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-50';
const CARD = 'rounded-xl border border-line bg-surface p-4';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init ? { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) } } : undefined);
  const d = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(d.error ?? `El servidor respondió ${r.status}`);
  return d;
}

const ESTADOS: Record<string, string> = { guion: 'Guion', tomas: 'Tomas listas', listo: 'Video listo', publicado: 'Publicado' };

export default function TrabajoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me, activeBrand, setActiveBrandId } = useMe();
  const [job, setJob] = useState<Trabajo | null>(null);
  const [vars, setVars] = useState<Variante[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [desarmando, setDesarmando] = useState(false);
  const auto = useRef(false);

  const cargar = useCallback(async () => {
    try {
      const d = await api<{ item: Trabajo; variantes: Variante[] }>(`/api/clonador/${id}`);
      setJob(d.item);
      setVars(d.variantes);
      return d.item;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar');
      return null;
    }
  }, [id]);

  const desarmar = useCallback(async () => {
    setDesarmando(true);
    setError(null);
    try {
      const d = await api<{ item: Trabajo }>(`/api/clonador/${id}/analizar`, { method: 'POST', body: '{}' });
      setJob(d.item);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falló el desarme');
    } finally {
      setDesarmando(false);
    }
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(async () => {
      const j = await cargar();
      if (j && !j.analysis && !auto.current && window.location.search.includes('desarmar=1')) {
        auto.current = true;
        void desarmar();
      }
    });
  }, [cargar, desarmar]);

  const reemplazarVariante = (v: Variante) => setVars((xs) => xs.map((x) => (x.id === v.id ? v : x)));

  const borrarTrabajo = async () => {
    if (!confirm('¿Borrar este video, sus variantes y sus archivos? No se puede deshacer.')) return;
    await api(`/api/clonador/${id}`, { method: 'DELETE' });
    router.push('/clonador');
  };

  return (
    <main className="flex-1 min-h-screen">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={setActiveBrandId} />
      <section className="px-4 sm:px-6 py-6">
        <div className="max-w-[1200px] mx-auto space-y-5">
          <div className="flex items-center justify-between gap-3">
            <Link href="/clonador" className="text-xs text-ink-3 hover:text-ink inline-flex items-center gap-1"><ArrowLeft className="h-3.5 w-3.5" /> Clonador</Link>
            {job && <button className={BTN2} onClick={borrarTrabajo}><Trash2 className="h-3.5 w-3.5" /> Borrar</button>}
          </div>
          {error && <p className="text-xs text-danger rounded-lg border border-danger/40 bg-danger-soft px-3 py-2">{error}</p>}
          {!job ? (
            <div className="flex items-center gap-2 text-xs text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>
          ) : (
            <>
              <Referencia job={job} onSaved={setJob} />
              <Desarme job={job} desarmando={desarmando} onDesarmar={desarmar} />
              {job.analysis && <Generador job={job} onNuevas={(vs) => setVars((xs) => [...xs, ...vs])} onError={setError} onRecargar={cargar} />}
              {vars.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-sm font-bold">Variantes ({vars.length})</h2>
                  {vars.map((v) => (
                    <VarianteCard key={v.id} v={v} onChange={reemplazarVariante}
                      onDelete={() => setVars((xs) => xs.filter((x) => x.id !== v.id))} />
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
// 1. Referencia y ficha
// ---------------------------------------------------------------------------

function Referencia({ job, onSaved }: { job: Trabajo; onSaved: (j: Trabajo) => void }) {
  const [ficha, setFicha] = useState<FichaProducto>(job.product ?? {});
  const [titulo, setTitulo] = useState(job.title ?? '');
  const [modo, setModo] = useState(job.mode);
  const [guardando, setGuardando] = useState(false);
  const [abierta, setAbierta] = useState(!job.product?.nombre);

  const guardar = async () => {
    setGuardando(true);
    try {
      const d = await api<{ item: Trabajo }>(`/api/clonador/${job.id}`, { method: 'PATCH', body: JSON.stringify({ product: ficha, title: titulo, mode: modo }) });
      onSaved(d.item);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className={`${CARD} grid gap-4 md:grid-cols-[220px_1fr]`}>
      {job.video_url ? <video src={job.video_url} controls playsInline className="w-full rounded-lg bg-inset aspect-[9/16] object-contain" /> : <div className="aspect-[9/16] rounded-lg bg-inset" />}
      <div className="space-y-3 min-w-0">
        <input className={`${INPUT} text-sm font-semibold`} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        <div className="flex gap-2">
          {(['iterar', 'clonar'] as const).map((m) => (
            <button key={m} onClick={() => setModo(m)}
              className={`rounded-lg border px-2.5 py-1 text-xs ${modo === m ? 'border-accent bg-accent-soft font-semibold' : 'border-line text-ink-3'}`}>
              {m === 'iterar' ? 'Iterar (mismo cuerpo, hooks nuevos)' : 'Clonar (misma estructura, otro producto)'}
            </button>
          ))}
        </div>
        <button className="text-xs font-semibold inline-flex items-center gap-1" onClick={() => setAbierta((x) => !x)}>
          {abierta ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          Ficha del producto {ficha.nombre ? `· ${ficha.nombre}` : '· sin llenar'}
        </button>
        {abierta && <FichaEditor ficha={ficha} onChange={setFicha} />}
        <button className={BTN2} disabled={guardando} onClick={guardar}>
          {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Guardar ficha y modo
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Desarme
// ---------------------------------------------------------------------------

function Desarme({ job, desarmando, onDesarmar }: { job: Trabajo; desarmando: boolean; onDesarmar: () => void }) {
  const a = job.analysis;
  return (
    <div className={CARD}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-bold">Desarme del video</h2>
        <button className={a ? BTN2 : BTN} disabled={desarmando} onClick={onDesarmar}>
          {desarmando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {desarmando ? 'Viendo el video (30-90 s)…' : a ? 'Volver a desarmar' : 'Desarmar video'}
        </button>
      </div>
      {!a ? (
        <p className="text-xs text-ink-3">Gemini ve y oye el video completo y saca el hook, los beats con sus segundos, el ritmo y por qué vende.</p>
      ) : (
        <div className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Dato k="Hook" v={a.hook || '(sin voz)'} />
            <Dato k="Texto inicial" v={a.headline || '—'} />
            <Dato k="Tipo de hook" v={a.hookTipo} />
            <Dato k="Formato" v={a.formato} />
            <Dato k="Framework" v={`${a.framework} — ${a.frameworkComo}`} wide />
            <Dato k="Por qué vende" v={a.porQueFunciona} wide />
            <Dato k="Avatar" v={a.avatar} />
            <Dato k="Objeción que tumba" v={a.objecion || '—'} />
            <Dato k="Ritmo" v={`${a.ritmo.duracion ?? '?'} s · ${a.ritmo.cortesPor10s ?? '?'} cortes/10 s · ${a.ritmo.palabrasPorSegundo ?? '?'} pal/s`} />
            <Dato k="Entra el producto" v={a.productoEntra} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead><tr className="text-left text-ink-3"><th className="py-1 pr-2">Seg</th><th className="pr-2">Rol</th><th className="pr-2">Se ve</th><th className="pr-2">Se dice</th><th>Texto</th></tr></thead>
              <tbody>
                {a.beats.map((b, i) => (
                  <tr key={i} className="border-t border-line align-top">
                    <td className="py-1 pr-2 whitespace-nowrap">{b.t0.toFixed(1)}–{b.t1.toFixed(1)}</td>
                    <td className="pr-2">{b.rol}</td><td className="pr-2">{b.visual}</td><td className="pr-2">{b.voz}</td><td>{b.texto}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Dato({ k, v, wide }: { k: string; v: string; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <p className="text-[10px] uppercase tracking-wide text-ink-4">{k}</p>
      <p className="text-ink">{v}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Generar variantes
// ---------------------------------------------------------------------------

function Generador({ job, onNuevas, onError, onRecargar }: {
  job: Trabajo; onNuevas: (v: Variante[]) => void; onError: (e: string | null) => void; onRecargar: () => Promise<unknown>;
}) {
  const [hooks, setHooks] = useState(3);
  const [ctas, setCtas] = useState(job.product?.oferta ? 2 : 1);
  const [indicaciones, setIndicaciones] = useState('');
  const [reemplazar, setReemplazar] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [lectura, setLectura] = useState<string | null>(job.notes);

  const generar = async () => {
    setTrabajando(true);
    onError(null);
    try {
      const d = await api<{ items: Variante[]; lectura: string }>(`/api/clonador/${job.id}/variantes`, {
        method: 'POST', body: JSON.stringify({ hooks, ctas, indicaciones, reemplazar }),
      });
      setLectura(d.lectura);
      if (reemplazar) await onRecargar(); else onNuevas(d.items);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No se pudieron escribir');
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <div className={CARD}>
      <h2 className="text-sm font-bold mb-1">Variantes</h2>
      <p className="text-[11px] text-ink-3 mb-3">
        Una sola variable por prueba: un cuerpo × {hooks} hooks × {ctas} cierre{ctas > 1 ? 's' : ''}
        {job.mode === 'iterar' ? ' + la versión original con su hook literal' : ''}.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="text-[11px] text-ink-2">Hooks</span>
          <select className={INPUT} value={hooks} onChange={(e) => setHooks(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-ink-2">Cierres</span>
          <select className={INPUT} value={ctas} onChange={(e) => setCtas(Number(e.target.value))}>{[1, 2].map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <label className="space-y-1 flex-1 min-w-[220px]">
          <span className="text-[11px] text-ink-2">Indicaciones (opcional)</span>
          <input className={INPUT} value={indicaciones} onChange={(e) => setIndicaciones(e.target.value)} placeholder="Ej. un hook para Rubén 35-44, otro de envidia" />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-ink-2 pb-1.5">
          <input type="checkbox" checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} /> Reemplazar las que siguen en guion
        </label>
        <button className={BTN} disabled={trabajando} onClick={generar}>
          {trabajando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
          {trabajando ? 'Escribiendo…' : 'Generar variantes'}
        </button>
      </div>
      {lectura && <p className="text-xs text-ink-2 mt-3 border-l-2 border-accent pl-3">{lectura}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Una variante: guion, tomas, voz, montaje y registro
// ---------------------------------------------------------------------------

interface VozItem { id: string; nombre: string; etiquetas: string }
let vocesCache: Promise<VozItem[]> | null = null;
const cargarVoces = () => {
  vocesCache ??= fetch('/api/clonador/voces').then((r) => r.json()).then((d) => (d as { items?: VozItem[] }).items ?? []).catch(() => []);
  return vocesCache;
};

function VarianteCard({ v, onChange, onDelete }: { v: Variante; onChange: (v: Variante) => void; onDelete: () => void }) {
  const [abierta, setAbierta] = useState(v.status !== 'publicado');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const patch = useCallback(async (body: Record<string, unknown>) => {
    try {
      const d = await api<{ item: Variante }>(`/api/clonador/variante/${v.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      onChange(d.item);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se guardó');
    }
  }, [v.id, onChange]);

  const accion = async (nombre: string, fn: () => Promise<void>) => {
    setOcupado(nombre);
    setErr(null);
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : 'Falló'); } finally { setOcupado(null); }
  };

  // Mientras haya tomas generándose, revisa cada 15 s.
  const generando = v.shots.some((t) => t.estado === 'generando');
  useEffect(() => {
    if (!generando) return;
    const t = setInterval(() => {
      void api<{ item: Variante; cambios: number }>(`/api/clonador/variante/${v.id}/tomas`).then((d) => { if (d.cambios) onChange(d.item); }).catch(() => {});
    }, 15000);
    return () => clearInterval(t);
  }, [generando, v.id, onChange]);

  const iaPendientes = v.shots.filter((t) => t.fuente === 'ia' && (t.estado === 'pendiente' || t.estado === 'fallo')).length;
  const listas = v.shots.filter((t) => t.clipUrl).length;

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setAbierta((x) => !x)} className="inline-flex items-center gap-1 text-sm font-bold">
          {abierta ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} {v.code}
        </button>
        <span className="rounded-full bg-inset px-2 py-0.5 text-[10px]">{v.kind === 'original' ? 'Original' : v.hook_type}</span>
        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px]">{ESTADOS[v.status] ?? v.status}</span>
        <span className="text-[11px] text-ink-3 truncate max-w-[420px]">{v.hook || v.headline}</span>
        <span className="ml-auto text-[11px] text-ink-3">{listas}/{v.shots.length} tomas</span>
        {v.checks && (v.checks.ok
          ? <span className="text-[11px] text-ok inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Cumple la ficha</span>
          : <span className="text-[11px] text-warn inline-flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> {v.checks.problemas.length} por revisar</span>)}
        <button className="text-ink-4 hover:text-danger" title="Borrar variante"
          onClick={() => { if (confirm('¿Borrar esta variante?')) void api(`/api/clonador/variante/${v.id}`, { method: 'DELETE' }).then(onDelete); }}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {abierta && (
        <div className="mt-3 space-y-4">
          {err && <p className="text-xs text-danger">{err}</p>}
          {v.checks && !v.checks.ok && (
            <ul className="text-[11px] text-warn list-disc pl-5">{v.checks.problemas.map((p) => <li key={p}>{p}</li>)}</ul>
          )}

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <p className="text-[11px] text-ink-3">Avatar: {v.avatar || '—'}</p>
              <Campo label="Texto en pantalla 0–3 s" valor={v.headline ?? ''} onSave={(x) => patch({ headline: x, overlays: v.overlays.map((o) => (o.lugar === 'arriba' ? { ...o, texto: x } : o)) })} />
              <Campo label="Guion completo (voz)" valor={v.script ?? ''} area onSave={(x) => patch({ script: x })} />
              <Overlays items={v.overlays} onSave={(o) => patch({ overlays: o })} />
            </div>
            <Tomas v={v} onSave={(shots) => patch({ shots })} />
          </div>

          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            <button className={BTN} disabled={!!ocupado || !iaPendientes}
              onClick={() => accion('tomas', async () => {
                const d = await api<{ item: Variante; errores: string[] }>(`/api/clonador/variante/${v.id}/tomas`, { method: 'POST', body: '{}' });
                onChange(d.item);
                if (d.errores.length) setErr(d.errores[0]);
              })}>
              {ocupado === 'tomas' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5" />}
              Generar {iaPendientes} toma{iaPendientes === 1 ? '' : 's'} IA
            </button>
            {generando && <span className="text-[11px] text-ink-3 inline-flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Kie está generando; se revisa sola cada 15 s</span>}
          </div>

          <VozPanel v={v} onChange={onChange} />

          <Montaje v={v} onChange={onChange} />

          <Registro v={v} onSave={patch} />
        </div>
      )}
    </div>
  );
}

function Campo({ label, valor, onSave, area }: { label: string; valor: string; onSave: (v: string) => void; area?: boolean }) {
  const [x, setX] = useState(valor);
  useEffect(() => { void Promise.resolve().then(() => setX(valor)); }, [valor]);
  const props = { className: `${INPUT} ${area ? 'min-h-[120px]' : ''}`, value: x, onChange: (e: { target: { value: string } }) => setX(e.target.value), onBlur: () => { if (x !== valor) onSave(x); } };
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold text-ink-2">{label}</span>
      {area ? <textarea {...props} /> : <input {...props} />}
    </label>
  );
}

function Overlays({ items, onSave }: { items: TextoPantalla[]; onSave: (o: TextoPantalla[]) => void }) {
  if (!items.length) return null;
  const lugar: Record<TextoPantalla['lugar'], string> = { arriba: 'Gancho', medio: 'Atributo', cta: 'Cierre' };
  return (
    <div className="space-y-1">
      <span className="text-[11px] font-semibold text-ink-2">Textos en pantalla</span>
      {items.map((o, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-20 shrink-0 text-[10px] text-ink-3">{lugar[o.lugar]} {o.t0.toFixed(1)}–{o.t1.toFixed(1)}s</span>
          <input className={INPUT} defaultValue={o.texto}
            onBlur={(e) => { if (e.target.value !== o.texto) onSave(items.map((y, j) => (j === i ? { ...y, texto: e.target.value } : y))); }} />
        </div>
      ))}
    </div>
  );
}

function Tomas({ v, onSave }: { v: Variante; onSave: (s: Toma[]) => void }) {
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);

  const subirReal = async (t: Toma, f: File | undefined) => {
    if (!f) return;
    setSubiendo(t.id);
    try {
      const up = await subirArchivo(createBrowserClient(), f, 'toma');
      onSave(v.shots.map((x) => (x.id === t.id ? { ...x, clipUrl: up.url, clipPath: up.path, estado: 'listo', error: null } : x)));
    } finally {
      setSubiendo(null);
    }
  };

  return (
    <div className="space-y-1.5">
      <span className="text-[11px] font-semibold text-ink-2">Tomas ({v.shots.reduce((s, t) => s + t.dur, 0).toFixed(1)} s)</span>
      {v.shots.map((t, i) => (
        <div key={t.id} className="rounded-lg border border-line p-2 flex gap-2">
          {t.clipUrl
            ? <video src={t.clipUrl} muted loop playsInline onMouseEnter={(e) => void e.currentTarget.play()} onMouseLeave={(e) => e.currentTarget.pause()} className="h-20 w-12 rounded object-cover bg-inset shrink-0" />
            : <div className="h-20 w-12 rounded bg-inset shrink-0 flex items-center justify-center text-[10px] text-ink-4">{i + 1}</div>}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${t.fuente === 'real' ? 'bg-warn-soft text-warn' : 'bg-inset text-ink-2'}`}>{t.fuente === 'real' ? 'Toma real' : 'IA'}</span>
              <span className="text-[10px] text-ink-3">{t.dur.toFixed(1)} s · {t.estado === 'generando' ? 'generando…' : t.estado}</span>
              <button className="text-[10px] text-ink-3 underline" onClick={() => setAbierto(abierto === t.id ? null : t.id)}>prompt</button>
              {t.fuente === 'ia' && (
                <button className="text-[10px] text-ink-3 underline" onClick={() => onSave(v.shots.map((x) => (x.id === t.id ? { ...x, fuente: 'real', estado: x.clipUrl ? x.estado : 'pendiente' } : x)))}>usar toma real</button>
              )}
              {t.fuente === 'ia' && t.estado === 'listo' && (
                <button className="text-[10px] text-ink-3 underline" onClick={() => onSave(v.shots.map((x) => (x.id === t.id ? { ...x, estado: 'pendiente', clipUrl: null, clipPath: null } : x)))}>rehacer</button>
              )}
            </div>
            <p className="text-[11px] text-ink">{t.desc}</p>
            {t.error && <p className="text-[10px] text-danger">{t.error}</p>}
            {abierto === t.id && (
              <textarea className={`${INPUT} min-h-[60px] text-[11px]`} defaultValue={t.prompt}
                onBlur={(e) => { if (e.target.value !== t.prompt) onSave(v.shots.map((x) => (x.id === t.id ? { ...x, prompt: e.target.value } : x))); }} />
            )}
            {(t.fuente === 'real' || t.estado === 'fallo') && (
              <label className="inline-flex items-center gap-1 text-[10px] text-accent cursor-pointer">
                {subiendo === t.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                {t.clipUrl ? 'Cambiar clip' : 'Subir clip'}
                <input type="file" accept="video/*" className="hidden" onChange={(e) => void subirReal(t, e.target.files?.[0])} />
              </label>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function VozPanel({ v, onChange }: { v: Variante; onChange: (v: Variante) => void }) {
  const [voces, setVoces] = useState<VozItem[]>([]);
  const [voz, setVoz] = useState(v.voice?.voiceId ?? '');
  const [modelo, setModelo] = useState(v.voice?.modelo ?? 'eleven_multilingual_v2');
  const [vel, setVel] = useState(1.1);
  const [ocupado, setOcupado] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { void cargarVoces().then(setVoces); }, []);

  if (!v.script?.trim()) return <p className="text-[11px] text-ink-3">Formato sin voz: el montaje lleva solo textos (pon el audio de la biblioteca al subirlo).</p>;

  const generar = async () => {
    setOcupado(true);
    setErr(null);
    try {
      const d = await api<{ item: Variante }>(`/api/clonador/variante/${v.id}/voz`, {
        method: 'POST', body: JSON.stringify({ voiceId: voz, voiceName: voces.find((x) => x.id === voz)?.nombre, modelo, velocidad: vel }),
      });
      onChange(d.item);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Falló la voz');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="rounded-lg border border-line p-3 space-y-2">
      <p className="text-xs font-semibold inline-flex items-center gap-1"><Mic className="h-3.5 w-3.5" /> Voz</p>
      <div className="flex flex-wrap items-end gap-2">
        <select className={`${INPUT} max-w-[260px]`} value={voz} onChange={(e) => setVoz(e.target.value)}>
          <option value="">{voces.length ? 'Elige una voz' : 'Sin voces (revisa la clave de ElevenLabs)'}</option>
          {voces.map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.etiquetas ? ` · ${x.etiquetas}` : ''}</option>)}
        </select>
        <select className={`${INPUT} max-w-[200px]`} value={modelo} onChange={(e) => setModelo(e.target.value)}>
          <option value="eleven_multilingual_v2">Multilingual v2</option>
          <option value="eleven_v3">Eleven v3 (etiquetas [sighs]…)</option>
          <option value="eleven_turbo_v2_5">Turbo v2.5</option>
        </select>
        <label className="text-[11px] text-ink-2 flex items-center gap-1">Velocidad
          <input type="number" step={0.05} min={0.7} max={1.2} value={vel} onChange={(e) => setVel(Number(e.target.value))} className={`${INPUT} w-16`} />
        </label>
        <button className={BTN2} disabled={ocupado || !voz} onClick={generar}>
          {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />} {v.voice ? 'Rehacer voz' : 'Generar voz'}
        </button>
      </div>
      {err && <p className="text-[11px] text-danger">{err}</p>}
      {v.voice && (
        <div className="flex items-center gap-2">
          <audio src={v.voice.audioUrl} controls className="h-8" />
          <span className="text-[11px] text-ink-3">{v.voice.voiceName ?? ''} · {v.voice.duracion.toFixed(1)} s · {v.voice.palabras.length} palabras con tiempo</span>
        </div>
      )}
    </div>
  );
}

function Montaje({ v, onChange }: { v: Variante; onChange: (v: Variante) => void }) {
  const [subs, setSubs] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const faltan = v.shots.filter((t) => !t.clipUrl).length;

  const montar = async () => {
    setOcupado(true);
    setErr(null);
    try {
      const d = await api<{ item: Variante; log: string[] }>(`/api/clonador/variante/${v.id}/montaje`, { method: 'POST', body: JSON.stringify({ subtitulos: subs }) });
      onChange(d.item);
      setLog(d.log);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Falló el montaje');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="rounded-lg border border-line p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-semibold inline-flex items-center gap-1"><Film className="h-3.5 w-3.5" /> Montaje</p>
        <label className="text-[11px] text-ink-2 flex items-center gap-1"><input type="checkbox" checked={subs} onChange={(e) => setSubs(e.target.checked)} /> Subtítulos palabra por palabra</label>
        <button className={BTN} disabled={ocupado || faltan > 0} onClick={montar}>
          {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {ocupado ? 'Montando…' : v.final_url ? 'Volver a montar' : 'Montar video'}
        </button>
        {faltan > 0 && <span className="text-[11px] text-ink-3">Faltan {faltan} toma(s)</span>}
      </div>
      {err && <p className="text-[11px] text-danger">{err}</p>}
      {log.length > 0 && <p className="text-[11px] text-ink-3">{log.join(' · ')}</p>}
      {v.final_url && (
        <div className="flex flex-wrap items-end gap-3">
          <video src={v.final_url} controls playsInline className="h-80 rounded-lg bg-inset aspect-[9/16]" />
          <a href={v.final_url} download={`${v.code ?? 'variante'}.mp4`} target="_blank" rel="noreferrer" className={BTN}><Download className="h-3.5 w-3.5" /> Descargar MP4</a>
        </div>
      )}
    </div>
  );
}

function Registro({ v, onSave }: { v: Variante; onSave: (b: Record<string, unknown>) => void }) {
  const r = v.results ?? {};
  const num = (k: keyof Resultados, label: string) => (
    <label className="space-y-1">
      <span className="text-[10px] text-ink-3">{label}</span>
      <input type="number" className={`${INPUT} w-24`} defaultValue={(r[k] as number | null | undefined) ?? ''}
        onBlur={(e) => onSave({ results: { ...r, [k]: e.target.value === '' ? null : Number(e.target.value), fecha: new Date().toISOString().slice(0, 10) } })} />
    </label>
  );
  return (
    <div className="rounded-lg border border-line p-3 space-y-2">
      <p className="text-xs font-semibold">Registro (a los 3-7 días de publicar)</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 flex-1 min-w-[220px]">
          <span className="text-[10px] text-ink-3">Link publicado</span>
          <input className={INPUT} defaultValue={v.published_url ?? ''} placeholder="https://www.tiktok.com/@…/video/…"
            onBlur={(e) => { if (e.target.value !== (v.published_url ?? '')) onSave({ published_url: e.target.value || null }); }} />
        </label>
        {num('vistas', 'Vistas')}{num('clics', 'Clics')}{num('ventas', 'Ventas')}{num('gasto', 'Gasto')}
      </div>
      <input className={INPUT} defaultValue={r.notas ?? ''} placeholder="Qué aprendiste: qué hook retuvo, qué vendió"
        onBlur={(e) => onSave({ results: { ...r, notas: e.target.value } })} />
    </div>
  );
}
