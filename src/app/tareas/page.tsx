'use client';
// =============================================================================
// /tareas — subes los videos que quieres clonar; cada uno se parte en tomas, se
// escribe su réplica con varios hooks y queda como tarea para tu editor.
// =============================================================================
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, Trash2, Upload } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import CopyButton from '@/components/CopyButton';
import TareaVista, { type Enviar } from '@/components/TareaVista';
import { Aviso, CAMPO, Cargando, fecha, Panel, pedir, PRIMARIO, SECUNDARIO, useCarga, Vacio } from '@/components/cerebro-ui';
import { createBrowserClient } from '@/lib/supabase-browser';
import { partir } from '@/lib/tareas/cortes';
import { ESTADOS, porConfirmar, type Estado, type Tarea } from '@/lib/tareas/tipos';
import { useMe } from '@/lib/use-me';

interface Resumen { id: string; titulo: string; estado: Estado; editor: string; entrega: string; duracion_s: number; tomas: number; variantes: number; entregadas: number; referencia_url: string; updated_at: string }
const TONO: Record<Estado, string> = { por_hacer: 'text-ink-3', haciendo: 'text-accent', revision: 'text-warn', cambios: 'text-danger', aprobada: 'text-ok' };
const ORDEN: Estado[] = ['revision', 'cambios', 'haciendo', 'por_hacer', 'aprobada'];

type Fila = { nombre: string; paso: string; error?: string; listo?: boolean };

function Nueva({ brandId, de, guion, notaPrevia, editorPrevio, onLista, onTermino }: { brandId: string; de: string; guion: string; notaPrevia: string; editorPrevio: string; onLista: (id: string) => void; onTermino: () => void }) {
  const [f, setF] = useState<{ editor: string | null; nota: string | null; entrega: string; variantes: number; pedido: string }>({ editor: null, nota: null, entrega: '', variantes: 5, pedido: '' });
  const [filas, setFilas] = useState<Fila[]>([]);
  const [corriendo, setCorriendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const editor = f.editor ?? editorPrevio, nota = f.nota ?? notaPrevia;

  const uno = async (a: File, decir: (paso: string) => void) => {
    if (a.size > 100 * 1024 * 1024) throw new Error('El video pasa de 100 MB.');
    decir('Midiendo los cortes');
    const { duracion, tomas } = await partir(a, (p) => decir(`Midiendo los cortes, ${Math.round(p * 100)}%`));
    decir(`${tomas.length} tomas. Subiendo el video`);
    const u = await pedir<{ path: string; token: string }>('/api/creatives/upload-url', { method: 'POST', body: { filename: a.name } });
    const s = await createBrowserClient().storage.from('creative-videos').uploadToSignedUrl(u.path, u.token, a, { contentType: a.type || undefined });
    if (s.error) throw new Error(s.error.message);
    decir(`${tomas.length} tomas. Escribiendo la réplica y los hooks, 1 a 2 minutos`);
    return (await pedir<{ id: string }>('/api/tareas/clonar', { method: 'POST', body: { brandId, path: u.path, nombre: a.name.replace(/\.[^.]+$/, ''), duracion, tomas, variantes: f.variantes, pedido: f.pedido, editor, entrega: f.entrega, nota } })).id;
  };
  const subir = async (archivos: File[]) => {
    setError(null); setCorriendo(true); setFilas(archivos.map((a) => ({ nombre: a.name, paso: 'En espera' })));
    const cambiar = (i: number, x: Partial<Fila>) => setFilas((l) => l.map((y, k) => (k === i ? { ...y, ...x } : y)));
    const ids: string[] = [];
    for (const [i, a] of archivos.entries()) {
      try { ids.push(await uno(a, (paso) => cambiar(i, { paso }))); cambiar(i, { paso: 'Lista', listo: true }); onTermino(); }
      catch (e) { cambiar(i, { paso: '', error: e instanceof Error ? e.message : 'No se pudo' }); }
    }
    setCorriendo(false);
    if (archivos.length === 1 && ids.length === 1) onLista(ids[0]);
  };
  const desdeElGuion = async () => {
    setError(null); setCorriendo(true);
    try { onLista((await pedir<{ tarea: Tarea }>('/api/tareas', { method: 'POST', body: { brandId, creativeId: de, guionId: guion, editor, entrega: f.entrega, nota } })).tarea.id); }
    catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setCorriendo(false); }
  };

  return (
    <Panel titulo="Clonar videos" pista="Sube uno o varios. Cada uno queda partido en tomas, con su réplica y sus hooks. No cierres la pestaña hasta que terminen.">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-ink-3">Editor<input className={`${CAMPO} mt-1`} value={editor} onChange={(e) => setF({ ...f, editor: e.target.value })} placeholder="Nombre" /></label>
          <label className="text-xs text-ink-3">Entrega<input type="date" className={`${CAMPO} mt-1`} value={f.entrega} onChange={(e) => setF({ ...f, entrega: e.target.value })} /></label>
          <label className="text-xs text-ink-3">Variantes por video<select className={`${CAMPO} mt-1`} value={f.variantes} onChange={(e) => setF({ ...f, variantes: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        </div>
        <label className="block text-xs text-ink-3">Qué quieres en los hooks<input className={`${CAMPO} mt-1`} value={f.pedido} onChange={(e) => setF({ ...f, pedido: e.target.value })} placeholder="Opcional: para Diego, que uno traiga la oferta 4x3…" /></label>
        <label className="block text-xs text-ink-3">Nota para el editor<textarea rows={2} className={`${CAMPO} mt-1`} value={nota} onChange={(e) => setF({ ...f, nota: e.target.value })} placeholder="Opcional: dónde está el material" /></label>
        {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
        <div className="flex flex-wrap gap-2">
          <button className={PRIMARIO} disabled={corriendo} onClick={() => input.current?.click()}><Upload className="h-3.5 w-3.5" />Subir videos y crear tareas</button>
          <input ref={input} type="file" multiple accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; if (l.length) void subir(l); }} />
          {de && guion && <button className={SECUNDARIO} disabled={corriendo} onClick={() => void desdeElGuion()}>Crear con el guion que elegiste</button>}
        </div>
        {filas.length > 0 && <ul className="divide-y divide-line rounded-lg border border-line">{filas.map((x, i) => <li key={i} className="flex items-center gap-3 px-3 py-2 text-xs"><span className="min-w-0 flex-1 truncate text-ink">{x.nombre}</span>{x.error ? <span className="text-danger">{x.error}</span> : <span role="status" className={`inline-flex items-center gap-1.5 ${x.listo ? 'text-ok' : 'text-ink-3'}`}>{!x.listo && x.paso !== 'En espera' && <Loader2 className="h-3 w-3 animate-spin" />}{x.paso}</span>}</li>)}</ul>}
      </div>
    </Panel>
  );
}

function Detalle({ brandId, id, onVolver }: { brandId: string; id: string; onVolver: () => void }) {
  const [t, setT] = useState<Tarea | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(async () => { try { setT((await pedir<{ tarea: Tarea }>(`/api/tareas?brand=${brandId}&id=${id}`)).tarea); setError(null); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } }, [brandId, id]);
  useEffect(() => { void Promise.resolve().then(cargar); const f = () => void cargar(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [cargar]);
  const enviar: Enviar = async (pedido) => { const r = await pedir<{ tarea: Tarea; subida?: { path: string; token: string } }>('/api/tareas', { method: 'PATCH', body: { brandId, id, pedido } }); setT(r.tarea); return r; };
  const intentar = (p: Parameters<Enviar>[0]) => void enviar(p).catch((e: Error) => setError(e.message));
  const borrar = async () => { if (!confirm('¿Borrar esta tarea? El link del editor deja de funcionar.')) return; try { await pedir(`/api/tareas?brand=${brandId}&id=${id}`, { method: 'DELETE' }); onVolver(); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } };
  if (!t) return error ? <Aviso>{error}</Aviso> : <Cargando />;
  const link = `${window.location.origin}/t/${t.token}`;
  const faltan = porConfirmar(t);
  const dato = (k: 'editor' | 'entrega' | 'titulo' | 'nota', v: string) => { if (v !== t[k]) intentar({ op: 'datos', campos: { [k]: v } }); };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><button onClick={onVolver} className="inline-flex items-center gap-1 text-sm text-accent"><ArrowLeft className="h-4 w-4" />Todas las tareas</button><button onClick={() => void borrar()} className={SECUNDARIO}><Trash2 className="h-3.5 w-3.5" />Borrar</button></div>
      {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
      <TareaVista tarea={t} quien="dueno" enviar={enviar}
        arriba={
          <Panel titulo="Para tu editor" pista="Con este link ve solo esta tarea, sin cuenta. Quien tenga el link puede entrar."
            accion={<div className="flex flex-wrap gap-2">{t.link_activo && <CopyButton text={`${t.editor ? `${t.editor}, t` : 'T'}e dejé un video para clonar: ${t.titulo}${t.entrega ? `. Entrega: ${fecha(`${t.entrega}T12:00:00-06:00`)}` : ''}\n${link}`} label="Copiar mensaje con el link" className="!border-accent !bg-accent-soft !text-accent" />}<button className={SECUNDARIO} onClick={() => intentar({ op: 'link', activo: !t.link_activo })}>{t.link_activo ? 'Apagar link' : 'Activar link'}</button></div>}>
            <div className="space-y-3">
              {faltan.length > 0 && <Aviso tono="warn">Hay datos marcados con [CONFIRMAR] en {faltan.join(', ')}. Corrígelos antes de mandar el link.</Aviso>}
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-ink-3">Título<input key={t.titulo} className={`${CAMPO} mt-1`} defaultValue={t.titulo} onBlur={(e) => dato('titulo', e.target.value)} /></label>
                <label className="text-xs text-ink-3">Editor<input key={`e${t.editor}`} className={`${CAMPO} mt-1`} defaultValue={t.editor} onBlur={(e) => dato('editor', e.target.value)} /></label>
                <label className="text-xs text-ink-3">Entrega<input key={`f${t.entrega}`} type="date" className={`${CAMPO} mt-1`} defaultValue={t.entrega} onBlur={(e) => dato('entrega', e.target.value)} /></label>
              </div>
              <label className="block text-xs text-ink-3">Nota<textarea key={t.nota} rows={2} className={`${CAMPO} mt-1`} defaultValue={t.nota} onBlur={(e) => dato('nota', e.target.value)} placeholder="Dónde está el material…" /></label>
            </div>
          </Panel>}
      />
    </div>
  );
}

function Contenido() {
  const q = useSearchParams(), router = useRouter();
  const { me, activeBrand, activeBrandId, setActiveBrandId } = useMe();
  const id = q.get('id');
  const { data, error, cargando, recargar } = useCarga<{ tareas: Resumen[]; listas: { editor: string; token: string }[]; nota: string; editor: string }>(activeBrandId && !id ? `/api/tareas?brand=${activeBrandId}` : null);
  const lista = [...(data?.tareas ?? [])].sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado));
  return (
    <main className="min-h-screen flex-1">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={(b) => { setActiveBrandId(b); router.push('/tareas'); }} />
      <section className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6">
        {!activeBrandId ? <Cargando /> : id ? <Detalle key={id} brandId={activeBrandId} id={id} onVolver={() => { router.push('/tareas'); void recargar(); }} /> : (
          <div className="space-y-5">
            <h1 className="font-[family-name:var(--font-serif)] text-lg font-bold tracking-tight">Tareas</h1>
            <Nueva key={activeBrandId} brandId={activeBrandId} de={q.get('de') ?? ''} guion={q.get('guion') ?? ''} notaPrevia={data?.nota ?? ''} editorPrevio={data?.editor ?? ''} onLista={(x) => router.push(`/tareas?id=${x}`)} onTermino={() => void recargar()} />
            {(data?.listas ?? []).map((l) => <Panel key={l.token} titulo={`Link de ${l.editor}`} pista={`Un solo link, sin cuenta, con todas las tareas asignadas a ${l.editor}. Las nuevas aparecen solas.`} accion={<CopyButton text={`${window.location.origin}/t/lista/${l.token}`} label="Copiar link" className="!border-accent !bg-accent-soft !text-accent" />}><a href={`/t/lista/${l.token}`} target="_blank" rel="noreferrer" className="text-xs text-accent">Ver lo que ve {l.editor}</a></Panel>)}
            {cargando ? <Cargando /> : error ? <Aviso>{error}</Aviso> : !lista.length ? <Vacio>Todavía no hay tareas. Sube el primer video arriba.</Vacio> : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{lista.map((t) => (
                <li key={t.id}><button onClick={() => router.push(`/tareas?id=${t.id}`)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-surface-2">
                  {t.referencia_url ? <video src={`${t.referencia_url}#t=0.5`} muted playsInline preload="metadata" className="h-16 w-10 shrink-0 rounded-md bg-surface-2 object-cover" /> : <span className="h-16 w-10 shrink-0 rounded-md bg-surface-2" />}
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{t.titulo}</span><span className="block text-xs text-ink-4">{Math.round(t.duracion_s)} s, {t.tomas} tomas{t.editor ? `, ${t.editor}` : ''}{t.entrega ? `, entrega ${fecha(`${t.entrega}T12:00:00-06:00`)}` : ''}</span></span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-3">{t.entregadas} de {t.variantes} entregadas</span>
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
