'use client';
// =============================================================================
// /tareas — subes un video que te gustó, el cerebro lo adapta a la marca y
// queda como tarea para tu editor, con su link, su guion y su audio.
// =============================================================================
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, Trash2, Upload } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import CopyButton from '@/components/CopyButton';
import TareaVista, { type Enviar } from '@/components/TareaVista';
import { Aviso, CAMPO, Cargando, fecha, Panel, pedir, PRIMARIO, SECUNDARIO, useCarga, Vacio } from '@/components/cerebro-ui';
import { createBrowserClient } from '@/lib/supabase-browser';
import { ESTADOS, porConfirmar, type Estado, type Tarea } from '@/lib/tareas/tipos';
import { useMe } from '@/lib/use-me';

interface Resumen { id: string; titulo: string; estado: Estado; editor: string; entrega: string; duracion_s: number; tomas: number; entregas: number; referencia_url: string; updated_at: string }
interface Ref { id: string; name: string; type: string; analysis: { guiones?: { id: string; titulo: string; tipo: string }[] } | null }
const TONO: Record<Estado, string> = { por_hacer: 'text-ink-3', haciendo: 'text-accent', revision: 'text-warn', cambios: 'text-danger', aprobada: 'text-ok' };
const ORDEN: Estado[] = ['revision', 'cambios', 'haciendo', 'por_hacer', 'aprobada'];

function Nueva({ brandId, de, guion, onLista }: { brandId: string; de: string; guion: string; onLista: (id: string) => void }) {
  const refs = useCarga<{ referencias: Ref[] }>(`/api/cerebro/referencias?brand=${brandId}`);
  const [f, setF] = useState({ editor: '', entrega: '', instrucciones: '', adaptar: '' });
  const [origen, setOrigen] = useState(de ? `${de}|${guion}` : '');
  const [paso, setPaso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const opciones = (refs.data?.referencias ?? []).filter((r) => r.type !== 'image').flatMap((r) => { const g = (r.analysis?.guiones ?? []).filter((x) => x.tipo === 'video'); return g.length ? g.map((x) => ({ v: `${r.id}|${x.id}`, t: x.titulo })) : [{ v: `${r.id}|`, t: `${r.name} (falta escribir el guion)` }]; });
  if (de && !opciones.some((o) => o.v === `${de}|${guion}`)) opciones.unshift({ v: `${de}|${guion}`, t: 'El guion que elegiste' });

  const crear = async (creativeId: string, guionId: string) => {
    if (!guionId) { setPaso('Escribiendo el guion para tu marca. De 1 a 2 minutos'); await pedir('/api/cerebro/guion', { method: 'POST', body: { brandId, creativeId, modo: 'adaptar', nota: f.adaptar } }); }
    setPaso('Armando la tarea');
    const r = await pedir<{ tarea: Tarea }>('/api/tareas', { method: 'POST', body: { brandId, creativeId, guionId, editor: f.editor, entrega: f.entrega, instrucciones: f.instrucciones } });
    onLista(r.tarea.id);
  };
  const correr = async (g: () => Promise<void>) => { setError(null); try { await g(); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); await refs.recargar(); } finally { setPaso(null); } };
  const subir = (a: File) => correr(async () => {
    if (a.size > 100 * 1024 * 1024) throw new Error('El video pasa de 100 MB.');
    setPaso('Subiendo el video');
    const u = await pedir<{ path: string; token: string }>('/api/creatives/upload-url', { method: 'POST', body: { filename: a.name } });
    const s = await createBrowserClient().storage.from('creative-videos').uploadToSignedUrl(u.path, u.token, a, { contentType: a.type || undefined });
    if (s.error) throw new Error(s.error.message);
    setPaso('Desarmando el video toma por toma. De 1 a 3 minutos');
    const c = await pedir<{ id: string }>('/api/cerebro/referencias', { method: 'POST', body: { brandId, path: u.path, nombre: a.name.replace(/\.[^.]+$/, ''), tipo: 'video', nota: f.adaptar } });
    await crear(c.id, '');
  });

  return (
    <Panel titulo="Nueva tarea" pista="Sube un video ganador. Lo analizo, lo adapto a tu marca y te dejo las instrucciones para tu editor. Tarda de 3 a 5 minutos; no cierres la pestaña.">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-ink-3">Editor<input className={`${CAMPO} mt-1`} value={f.editor} onChange={(e) => setF({ ...f, editor: e.target.value })} placeholder="Nombre" /></label>
          <label className="text-xs text-ink-3">Entrega<input type="date" className={`${CAMPO} mt-1`} value={f.entrega} onChange={(e) => setF({ ...f, entrega: e.target.value })} /></label>
        </div>
        <label className="block text-xs text-ink-3">Cómo quieres adaptarlo<input className={`${CAMPO} mt-1`} value={f.adaptar} onChange={(e) => setF({ ...f, adaptar: e.target.value })} placeholder="Opcional: con voz de mujer, para Diego, con la oferta 4x3…" /></label>
        <label className="block text-xs text-ink-3">Instrucciones para el editor<textarea rows={3} className={`${CAMPO} mt-1`} value={f.instrucciones} onChange={(e) => setF({ ...f, instrucciones: e.target.value })} placeholder="Opcional: estilo, música, dónde está el material…" /></label>
        {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
        {paso ? <p role="status" className="flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin" />{paso}…</p> : (
          <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
            <button className={PRIMARIO} onClick={() => input.current?.click()}><Upload className="h-3.5 w-3.5" />Subir video y crear tarea</button>
            <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ''; if (a) void subir(a); }} />
            {opciones.length > 0 && <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2"><select className={`${CAMPO} min-w-0 sm:max-w-xs`} aria-label="Usar una referencia que ya tienes" value={origen} onChange={(e) => setOrigen(e.target.value)}><option value="">O usa una referencia que ya tienes</option>{opciones.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select><button className={SECUNDARIO} disabled={!origen} onClick={() => { const [c, g] = origen.split('|'); void correr(() => crear(c, g ?? '')); }}>Crear con esta</button></div>}
          </div>
        )}
      </div>
    </Panel>
  );
}

function Detalle({ brandId, id, onVolver }: { brandId: string; id: string; onVolver: () => void }) {
  const [t, setT] = useState<Tarea | null>(null);
  const [error, setError] = useState<string | null>(null);
  const voces = useCarga<{ items: { id: string; nombre: string; etiquetas: string }[]; falta?: boolean }>('/api/clonador/voces');
  const cargar = useCallback(async () => { try { setT((await pedir<{ tarea: Tarea }>(`/api/tareas?brand=${brandId}&id=${id}`)).tarea); setError(null); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } }, [brandId, id]);
  useEffect(() => { void Promise.resolve().then(cargar); const f = () => void cargar(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [cargar]);
  const enviar: Enviar = async (pedido) => { const r = await pedir<{ tarea: Tarea; subida?: { path: string; token: string } }>('/api/tareas', { method: 'PATCH', body: { brandId, id, pedido } }); setT(r.tarea); return r; };
  const intentar = (p: Parameters<Enviar>[0]) => void enviar(p).catch((e: Error) => setError(e.message));
  const borrar = async () => { if (!confirm('¿Borrar esta tarea? El link del editor deja de funcionar.')) return; try { await pedir(`/api/tareas?brand=${brandId}&id=${id}`, { method: 'DELETE' }); onVolver(); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } };
  if (!t) return error ? <Aviso>{error}</Aviso> : <Cargando />;
  const link = `${window.location.origin}/t/${t.token}`;
  const faltan = porConfirmar(t);
  const dato = (k: 'editor' | 'entrega' | 'titulo' | 'instrucciones', v: string) => { if (v !== t[k]) intentar({ op: 'datos', campos: { [k]: v } }); };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><button onClick={onVolver} className="inline-flex items-center gap-1 text-sm text-accent"><ArrowLeft className="h-4 w-4" />Todas las tareas</button><button onClick={() => void borrar()} className={SECUNDARIO}><Trash2 className="h-3.5 w-3.5" />Borrar</button></div>
      {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
      <TareaVista tarea={t} quien="dueno" enviar={enviar}
        arriba={
          <Panel titulo="Para tu editor" pista="Con este link ve solo esta tarea, sin cuenta. Puede editar el guion, bajar el audio y subir el video. Quien tenga el link puede entrar."
            accion={<div className="flex flex-wrap gap-2">{t.link_activo && <CopyButton text={`${t.editor ? `${t.editor}, t` : 'T'}e dejé un video para editar: ${t.titulo}${t.entrega ? `. Entrega: ${fecha(`${t.entrega}T12:00:00-06:00`)}` : ''}\n${link}`} label="Copiar mensaje con el link" className="!border-accent !bg-accent-soft !text-accent" />}<button className={SECUNDARIO} onClick={() => intentar({ op: 'link', activo: !t.link_activo })}>{t.link_activo ? 'Apagar link' : 'Activar link'}</button></div>}>
            <div className="space-y-3">
              {faltan > 0 && <Aviso tono="warn">{faltan === 1 ? 'Hay 1 dato' : `Hay ${faltan} datos`} marcado{faltan === 1 ? '' : 's'} con [CONFIRMAR] en el guion. Corrígelo{faltan === 1 ? '' : 's'} antes de mandarlo.</Aviso>}
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-ink-3">Título<input key={t.titulo} className={`${CAMPO} mt-1`} defaultValue={t.titulo} onBlur={(e) => dato('titulo', e.target.value)} /></label>
                <label className="text-xs text-ink-3">Editor<input key={`e${t.editor}`} className={`${CAMPO} mt-1`} defaultValue={t.editor} onBlur={(e) => dato('editor', e.target.value)} /></label>
                <label className="text-xs text-ink-3">Entrega<input key={`f${t.entrega}`} type="date" className={`${CAMPO} mt-1`} defaultValue={t.entrega} onBlur={(e) => dato('entrega', e.target.value)} /></label>
              </div>
              <label className="block text-xs text-ink-3">Instrucciones<textarea key={t.instrucciones} rows={3} className={`${CAMPO} mt-1`} defaultValue={t.instrucciones} onBlur={(e) => dato('instrucciones', e.target.value)} placeholder="Estilo, música, dónde está el material…" /></label>
            </div>
          </Panel>}
        vozPanel={
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
            <label className="text-xs text-ink-3">Voz de ElevenLabs
              <select className={`${CAMPO} mt-1`} value={t.voz.id} disabled={voces.cargando} onChange={(e) => { const v = voces.data?.items.find((x) => x.id === e.target.value); if (v) intentar({ op: 'voz', id: v.id, nombre: v.nombre, velocidad: t.voz.velocidad }); }}>
                <option value="">{voces.cargando ? 'Cargando tus voces…' : 'Elige una voz'}</option>
                {t.voz.id && !voces.data?.items.some((v) => v.id === t.voz.id) && <option value={t.voz.id}>{t.voz.nombre}</option>}
                {(voces.data?.items ?? []).map((v) => <option key={v.id} value={v.id}>{v.nombre}{v.etiquetas ? ` · ${v.etiquetas}` : ''}</option>)}
              </select>
            </label>
            <label className="text-xs text-ink-3">Velocidad<select className={`${CAMPO} mt-1`} value={String(t.voz.velocidad)} disabled={!t.voz.id} onChange={(e) => intentar({ op: 'voz', id: t.voz.id, nombre: t.voz.nombre, velocidad: Number(e.target.value) })}>{[0.9, 1, 1.05, 1.1, 1.15, 1.2].map((v) => <option key={v} value={v}>{v}x</option>)}</select></label>
            {(voces.error || voces.data?.falta) && <div className="sm:col-span-2"><Aviso tono="warn">{voces.error ?? 'Falta la clave de ElevenLabs: guárdala en Clonador → Claves.'}</Aviso></div>}
          </div>}
      />
    </div>
  );
}

function Contenido() {
  const q = useSearchParams(), router = useRouter();
  const { me, activeBrand, activeBrandId, setActiveBrandId } = useMe();
  const id = q.get('id');
  const { data, error, cargando, recargar } = useCarga<{ tareas: Resumen[] }>(activeBrandId && !id ? `/api/tareas?brand=${activeBrandId}` : null);
  const lista = [...(data?.tareas ?? [])].sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado));
  return (
    <main className="min-h-screen flex-1">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={(b) => { setActiveBrandId(b); router.push('/tareas'); }} />
      <section className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6">
        {!activeBrandId ? <Cargando /> : id ? <Detalle key={id} brandId={activeBrandId} id={id} onVolver={() => { router.push('/tareas'); void recargar(); }} /> : (
          <div className="space-y-5">
            <h1 className="font-[family-name:var(--font-serif)] text-lg font-bold tracking-tight">Tareas</h1>
            <Nueva key={activeBrandId} brandId={activeBrandId} de={q.get('de') ?? ''} guion={q.get('guion') ?? ''} onLista={(x) => router.push(`/tareas?id=${x}`)} />
            {cargando ? <Cargando /> : error ? <Aviso>{error}</Aviso> : !lista.length ? <Vacio>Todavía no hay tareas. Sube el primer video arriba.</Vacio> : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{lista.map((t) => (
                <li key={t.id}><button onClick={() => router.push(`/tareas?id=${t.id}`)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-surface-2">
                  {t.referencia_url ? <video src={`${t.referencia_url}#t=0.5`} muted playsInline preload="metadata" className="h-16 w-10 shrink-0 rounded-md bg-surface-2 object-cover" /> : <span className="h-16 w-10 shrink-0 rounded-md bg-surface-2" />}
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{t.titulo}</span><span className="block text-xs text-ink-4">{t.duracion_s} s · {t.tomas} tomas{t.editor ? ` · ${t.editor}` : ''}{t.entrega ? ` · entrega ${fecha(`${t.entrega}T12:00:00-06:00`)}` : ''}</span></span>
                  <span className={`shrink-0 text-xs font-medium ${TONO[t.estado]}`}>{ESTADOS[t.estado]}</span>
                </button></li>))}</ul>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
export default function TareasPage() { return <Suspense fallback={null}><Contenido /></Suspense>; }
