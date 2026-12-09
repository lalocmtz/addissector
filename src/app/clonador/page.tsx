'use client';

// =============================================================================
// /clonador — Clonador de ganadores.
//
// Pegas o subes un video que funcionó (tuyo o de TikTok Shop), le pones la
// ficha del producto y sale una matriz de variantes: mismo cuerpo, hooks
// nuevos (iterar) o la misma estructura con otro producto (clonar). Cada
// variante se produce aquí mismo: tomas en Kie, voz en ElevenLabs y montaje en
// el servidor, hasta un MP4 listo para subir.
//
// Esta pantalla es la entrada: ajustes de claves, trabajo nuevo y la lista.
// El trabajo abierto vive en /clonador/[id].
// =============================================================================

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, Loader2, Plus, Settings, Upload, X, KeyRound, CheckCircle2 } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useMe } from '@/lib/use-me';
import { createBrowserClient } from '@/lib/supabase-browser';
import type { FichaProducto, ModoClon, Trabajo } from '@/lib/clonador/tipos';
import { FichaEditor, INPUT, subirArchivo } from '@/components/clonador/comun';

const BTN = 'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:opacity-90 disabled:opacity-50';
const BTN2 = 'inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-50';

export default function ClonadorPage() {
  const { me, activeBrand, activeBrandId, setActiveBrandId } = useMe();
  const [items, setItems] = useState<Trabajo[]>([]);
  const [conteo, setConteo] = useState<Record<string, { total: number; listos: number }>>({});
  const [cargando, setCargando] = useState(true);
  const [nuevo, setNuevo] = useState(false);
  const [ajustes, setAjustes] = useState(false);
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

  return (
    <main className="flex-1 min-h-screen">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={setActiveBrandId} />
      <section className="px-4 sm:px-6 py-6">
        <div className="max-w-[1200px] mx-auto space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-bold font-[family-name:var(--font-serif)] tracking-tight flex items-center gap-2">
                <Copy className="h-5 w-5" /> Clonador de ganadores
              </h1>
              <p className="text-xs text-ink-3 mt-1 max-w-2xl leading-relaxed">
                Sube un video que ya vendió, ponle la ficha del producto y sácale variantes:
                <strong> iterar</strong> (mismo cuerpo, hooks nuevos) o <strong>clonar</strong> (misma estructura, otro producto).
                Cada variante se produce aquí hasta el MP4 final.
              </p>
            </div>
            <div className="flex gap-2">
              <button className={BTN2} onClick={() => setAjustes((x) => !x)}><Settings className="h-3.5 w-3.5" /> Ajustes</button>
              <button className={BTN} onClick={() => setNuevo(true)}><Plus className="h-3.5 w-3.5" /> Nuevo</button>
            </div>
          </div>

          {error && <p className="text-xs text-danger">{error}</p>}
          {ajustes && <Ajustes onClose={() => setAjustes(false)} />}
          {nuevo && (
            <NuevoTrabajo
              brandId={activeBrandId}
              marcaPropia={activeBrand ? activeBrand.kind !== 'tiktok_shop' : true}
              onClose={() => setNuevo(false)}
            />
          )}

          {cargando ? (
            <div className="flex items-center gap-2 text-xs text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>
          ) : !items.length ? (
            <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center text-sm text-ink-2">
              Todavía no hay videos en el clonador{activeBrand ? ` para ${activeBrand.name}` : ''}. Sube el primero con <strong>Nuevo</strong>.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((j) => (
                <Link key={j.id} href={`/clonador/${j.id}`} className="rounded-xl border border-line bg-surface p-3 hover:border-accent flex gap-3">
                  {j.video_url ? (
                    <video src={j.video_url} muted playsInline preload="metadata" className="h-28 w-16 rounded-md object-cover bg-inset shrink-0" />
                  ) : <div className="h-28 w-16 rounded-md bg-inset shrink-0" />}
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-ink truncate">{j.title}</p>
                    <p className="text-[11px] text-ink-3">{j.mode === 'clonar' ? 'Clonar' : 'Iterar'} · {j.product?.nombre || 'sin ficha'}</p>
                    <p className="text-[11px] text-ink-3">
                      {j.analysis ? `Framework: ${j.analysis.framework || '—'}` : 'Sin desarmar'}
                    </p>
                    <p className="text-[11px] text-ink-2">
                      {conteo[j.id]?.total ?? 0} variantes · {conteo[j.id]?.listos ?? 0} listas
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Ajustes: claves de Gemini (desarme), Kie (tomas) y ElevenLabs (voz)
// ---------------------------------------------------------------------------

type EstadoClave = { guardada: boolean; ultimos: string | null; entorno: boolean };

function Ajustes({ onClose }: { onClose: () => void }) {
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
    { k: 'gemini', nombre: 'Gemini', para: 'Desarmar el video (aistudio.google.com/apikey)' },
    { k: 'kie', nombre: 'Kie.ai', para: 'Generar las tomas con Veo (kie.ai → API Key)' },
    { k: 'eleven', nombre: 'ElevenLabs', para: 'Voz del guion con tiempos por palabra (elevenlabs.io → API Keys)' },
  ];

  return (
    <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" /> Claves del clonador</p>
        <button onClick={onClose} className="text-ink-3 hover:text-ink"><X className="h-4 w-4" /></button>
      </div>
      <p className="text-[11px] text-ink-3">Se guardan en tu cuenta y nunca se muestran completas. La de Kie es la misma que usa Lanzar.</p>
      {filas.map((f) => {
        const e = estado?.[f.k];
        return (
          <div key={f.k} className="grid sm:grid-cols-[140px_1fr_200px] gap-2 items-center">
            <div>
              <p className="text-xs font-semibold">{f.nombre}</p>
              <p className="text-[10px] text-ink-4">{f.para}</p>
            </div>
            <input
              type="password"
              className={INPUT}
              placeholder={e?.guardada ? `•••• ${e.ultimos}` : e?.entorno ? 'Usando la del servidor' : 'Pega la clave'}
              value={vals[f.k] ?? ''}
              onChange={(ev) => setVals((v) => ({ ...v, [f.k]: ev.target.value }))}
            />
            <p className="text-[11px]">
              {e?.guardada ? <span className="text-ok inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Guardada</span>
                : e?.entorno ? <span className="text-ink-3">Del servidor</span>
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

// ---------------------------------------------------------------------------
// Trabajo nuevo
// ---------------------------------------------------------------------------

function NuevoTrabajo({ brandId, marcaPropia, onClose }: { brandId: string | null; marcaPropia: boolean; onClose: () => void }) {
  const router = useRouter();
  const [titulo, setTitulo] = useState('');
  const [modo, setModo] = useState<ModoClon>(marcaPropia ? 'iterar' : 'clonar');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [link, setLink] = useState('');
  const [ficha, setFicha] = useState<FichaProducto>({ pruebaReal: marcaPropia, vozIA: true });
  const [enviando, setEnviando] = useState(false);
  const [paso, setPaso] = useState('');
  const [error, setError] = useState<string | null>(null);

  const crear = async () => {
    setError(null);
    if (!archivo && !link.trim()) { setError('Sube el video o pega un link directo al MP4'); return; }
    setEnviando(true);
    try {
      let storagePath: string | undefined;
      if (archivo) {
        setPaso('Subiendo el video…');
        storagePath = (await subirArchivo(createBrowserClient(), archivo, 'ref')).path;
      }
      setPaso('Creando el trabajo…');
      const r = await fetch('/api/clonador', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandId, title: titulo || archivo?.name.replace(/\.[^.]+$/, '') || 'Video ganador',
          storagePath, sourceUrl: storagePath ? undefined : link.trim(), mode: modo, product: ficha,
        }),
      });
      const d = (await r.json().catch(() => ({}))) as { item?: Trabajo; error?: string };
      if (!r.ok || !d.item) throw new Error(d.error ?? `El servidor respondió ${r.status}`);
      router.push(`/clonador/${d.item.id}?desarmar=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear');
      setEnviando(false);
      setPaso('');
    }
  };

  return (
    <div className="rounded-xl border border-accent bg-surface p-4 space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Nuevo video para clonar</p>
        <button onClick={onClose} className="text-ink-3 hover:text-ink"><X className="h-4 w-4" /></button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-ink-2">Nombre</span>
          <input className={INPUT} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej. Pistola de presión · top 1 Kalodata" />
        </label>
        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-ink-2">Qué quieres hacer</span>
          <div className="flex gap-2">
            {(['iterar', 'clonar'] as const).map((m) => (
              <button key={m} onClick={() => setModo(m)}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-xs ${modo === m ? 'border-accent bg-accent-soft text-ink font-semibold' : 'border-line text-ink-3'}`}>
                {m === 'iterar' ? 'Iterar un ganador mío' : 'Clonar para otro producto'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center gap-2 rounded-lg border border-dashed border-line p-3 cursor-pointer hover:border-accent">
          <Upload className="h-4 w-4 text-ink-3" />
          <span className="text-xs text-ink-2 truncate">{archivo ? archivo.name : 'Sube el MP4 del video ganador'}</span>
          <input type="file" accept="video/*" className="hidden" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        </label>
        <input className={INPUT} value={link} onChange={(e) => setLink(e.target.value)} disabled={!!archivo}
          placeholder="…o link directo a un .mp4 (una página de TikTok no sirve: descárgalo y súbelo)" />
      </div>

      <FichaEditor ficha={ficha} onChange={setFicha} />

      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex items-center gap-2">
        <button className={BTN} disabled={enviando} onClick={crear}>
          {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Crear y desarmar
        </button>
        {paso && <span className="text-[11px] text-ink-3">{paso}</span>}
      </div>
    </div>
  );
}
