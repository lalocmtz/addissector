'use client';

// =============================================================================
// /clonador — Clonador de ganadores (modo simple).
//
// Sueltas el video que ya vendió y ya. Se analiza solo, te dice lo que
// entendió, eliges qué cambiar y salen las variantes producidas: otra persona
// en la misma escena, hook nuevo, guion pulido, voz, subtítulos, MP4.
// =============================================================================

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, Loader2, Upload, X, KeyRound, CheckCircle2 } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useMe } from '@/lib/use-me';
import { createBrowserClient } from '@/lib/supabase-browser';
import type { Trabajo } from '@/lib/clonador/tipos';
import { INPUT, subirArchivo } from '@/components/clonador/comun';

const BTN = 'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:opacity-90 disabled:opacity-50';
const BTN2 = 'inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-50';

export default function ClonadorPage() {
  const router = useRouter();
  const { me, activeBrand, activeBrandId, setActiveBrandId } = useMe();
  const [items, setItems] = useState<Trabajo[]>([]);
  const [conteo, setConteo] = useState<Record<string, { total: number; listos: number }>>({});
  const [cargando, setCargando] = useState(true);
  const [claves, setClaves] = useState(false);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    await Promise.resolve();
    try {
      const r = await fetch(`/api/clonador${activeBrandId ? `?brand=${activeBrandId}` : ''}`);
      const d = (await r.json().catch(() => ({}))) as { items?: Trabajo[]; conteo?: Record<string, { total: number; listos: number }>; error?: string };
      if (!r.ok) throw new Error(d.error ?? `El servidor respondió ${r.status}`);
      setItems(d.items ?? []);
      setConteo(d.conteo ?? {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar');
    } finally {
      setCargando(false);
    }
  }, [activeBrandId]);

  useEffect(() => { void Promise.resolve().then(cargar); }, [cargar]);

  const subir = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('video/')) { setError('Eso no es un video'); return; }
    setError(null);
    try {
      setSubiendo('Subiendo el video…');
      const { path } = await subirArchivo(createBrowserClient(), f, 'ref');
      setSubiendo('Listo, abriendo…');
      const r = await fetch('/api/clonador', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brandId: activeBrandId, title: f.name.replace(/\.[^.]+$/, ''), storagePath: path, mode: 'iterar' }),
      });
      const d = (await r.json().catch(() => ({}))) as { item?: Trabajo; error?: string };
      if (!r.ok || !d.item) throw new Error(d.error ?? `El servidor respondió ${r.status}`);
      router.push(`/clonador/${d.item.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir');
      setSubiendo(null);
    }
  };

  return (
    <main className="flex-1 min-h-screen">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={setActiveBrandId} />
      <section className="px-4 sm:px-6 py-6">
        <div className="max-w-[1000px] mx-auto space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-bold font-[family-name:var(--font-serif)] tracking-tight flex items-center gap-2">
              <Copy className="h-5 w-5" /> Clonador de ganadores
            </h1>
            <button className={BTN2} onClick={() => setClaves((x) => !x)}><KeyRound className="h-3.5 w-3.5" /> Claves</button>
          </div>

          {claves && <Claves onClose={() => setClaves(false)} />}

          <label
            onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastrando(false); void subir(e.dataTransfer.files?.[0]); }}
            className={`block rounded-2xl border-2 border-dashed p-12 text-center cursor-pointer transition ${arrastrando ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-accent'}`}
          >
            {subiendo ? (
              <span className="inline-flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> {subiendo}</span>
            ) : (
              <>
                <Upload className="h-8 w-8 mx-auto text-ink-3" />
                <p className="mt-3 text-sm font-semibold text-ink">Suelta aquí el video ganador</p>
                <p className="mt-1 text-xs text-ink-3">MP4 o MOV. Te saco variantes con otras personas, hooks nuevos y el guion potenciado.</p>
              </>
            )}
            <input type="file" accept="video/*" className="hidden" disabled={!!subiendo} onChange={(e) => void subir(e.target.files?.[0])} />
          </label>

          <p className="text-xs text-ink-3">¿Es una imagen? <Link href="/lanzar?puerta=adaptar" className="text-accent">Clónala en el adaptador de estáticos</Link>, que también genera las versiones. ¿Solo quieres el guion? <Link href="/skills?skill=iterar-winner" className="text-accent">Ve a Skills</Link>.</p>

          {error && <p className="text-xs text-danger">{error}</p>}

          {cargando ? (
            <div className="flex items-center gap-2 text-xs text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>
          ) : items.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-2">Tus videos</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((j) => (
                  <Link key={j.id} href={`/clonador/${j.id}`} className="rounded-xl border border-line bg-surface p-3 hover:border-accent flex gap-3">
                    {j.video_url ? (
                      <video src={j.video_url} muted playsInline preload="metadata" className="h-24 w-14 rounded-md object-cover bg-inset shrink-0" />
                    ) : <div className="h-24 w-14 rounded-md bg-inset shrink-0" />}
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-ink truncate">{j.title}</p>
                      <p className="text-[11px] text-ink-3 line-clamp-2">{j.analysis?.hook || (j.analysis ? '—' : 'Sin analizar')}</p>
                      <p className="text-[11px] text-ink-2">{conteo[j.id]?.listos ?? 0} videos listos</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Claves: Kie.ai (foto y video de la persona) y ElevenLabs (voz).
// ---------------------------------------------------------------------------

type EstadoClave = { guardada: boolean; ultimos: string | null; entorno: boolean };

function Claves({ onClose }: { onClose: () => void }) {
  const [estado, setEstado] = useState<Record<string, EstadoClave> | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void fetch('/api/clonador/ajustes').then((r) => r.json()).then((d) => setEstado(d as Record<string, EstadoClave>)).catch(() => {});
  }, []);

  const guardar = async () => {
    setGuardando(true);
    setMsg(null);
    const body: Record<string, string> = {};
    for (const [k, v] of Object.entries(vals)) if (v.trim()) body[k] = v.trim();
    const r = await fetch('/api/clonador/ajustes', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) { setMsg((d as { error?: string }).error ?? 'No se pudo guardar'); return; }
    setEstado(d as Record<string, EstadoClave>);
    setVals({});
    setMsg('Guardado');
  };

  const filas: Array<{ k: string; nombre: string; para: string }> = [
    { k: 'kie', nombre: 'Kie.ai', para: 'La persona nueva y su video hablando · kie.ai → API Key' },
    { k: 'eleven', nombre: 'ElevenLabs', para: 'La voz · elevenlabs.io → Developers → API Keys' },
    { k: 'gemini', nombre: 'Gemini', para: 'Ver el video (ya está guardada)' },
  ];

  return (
    <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" /> Claves</p>
        <button onClick={onClose} className="text-ink-3 hover:text-ink"><X className="h-4 w-4" /></button>
      </div>
      {filas.map((f) => {
        const e = estado?.[f.k];
        return (
          <div key={f.k} className="grid sm:grid-cols-[150px_1fr_110px] gap-2 items-center">
            <div>
              <p className="text-xs font-semibold">{f.nombre}</p>
              <p className="text-[10px] text-ink-4">{f.para}</p>
            </div>
            <input type="password" className={INPUT}
              placeholder={e?.guardada ? `•••• ${e.ultimos}` : e?.entorno ? 'Usando la del servidor' : 'Pega la clave'}
              value={vals[f.k] ?? ''} onChange={(ev) => setVals((v) => ({ ...v, [f.k]: ev.target.value }))} />
            <p className="text-[11px]">
              {e?.guardada || e?.entorno ? <span className="text-ok inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Lista</span>
                : <span className="text-warn">Falta</span>}
            </p>
          </div>
        );
      })}
      <div className="flex items-center gap-2">
        <button className={BTN} disabled={guardando || !Object.values(vals).some((v) => v.trim())} onClick={guardar}>
          {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Guardar
        </button>
        {msg && <span className="text-[11px] text-ink-3">{msg}</span>}
      </div>
    </div>
  );
}
