'use client';
// =============================================================================
// /multiplicar — eliges un video que ya funcionó (o un viral guardado) y con un
// clic salen varias piezas en estilos distintos, cada una lista para producirse.
// =============================================================================
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import CopyButton from '@/components/CopyButton';
import Storyboard, { Guion } from '@/components/Storyboard';
import { Aviso, CAMPO, Cargando, fecha, n0, Panel, pedir, PRIMARIO, SECUNDARIO, Segmento, useCarga, Vacio } from '@/components/cerebro-ui';
import { copiarVariante, ESTILOS, estilo, METAS, nombreVariante, repartoInicial, type EstiloId, type Lote, type Meta, type Variante } from '@/lib/multiplicar/tipos';
import { esFeelInk } from '@/lib/previa/tipos';
import { useMe } from '@/lib/use-me';

interface Fuente { id: string; nombre: string; formato: string; tipo: 'nuestro' | 'referencia'; veredicto: string | null; gasto: number | null; roas: number | null; duracion: number | null; video: string | null; imagen: string | null }
const TOPE = 15;
const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Error');

function Miniatura({ f }: { f: Pick<Fuente, 'video' | 'imagen'> }) {
  const c = 'h-20 w-12 shrink-0 rounded-md bg-surface-2 object-cover';
  if (f.imagen) {
    // eslint-disable-next-line @next/next/no-img-element -- miniatura del bucket, ya viene chica
    return <img src={f.imagen} alt="" loading="lazy" className={c} />;
  }
  return f.video ? <video src={`${f.video}#t=0.5`} muted playsInline preload="metadata" className={c} /> : <span className={c} />;
}
const numeros = (f: { tipo?: string; veredicto: string | null; gasto: number | null; roas: number | null }) =>
  f.tipo === 'referencia' || f.veredicto === 'referencia' ? 'De otra cuenta' : `${f.veredicto === 'ganador' ? 'Ganador' : 'Medio'} · $${n0(f.gasto)} · ROAS ${f.roas ?? '—'}`;

function Nuevo({ brandId, marca, inicial, onLote }: { brandId: string; marca: string; inicial: string; onLote: (id: string) => void }) {
  const { data, error, cargando } = useCarga<{ fuentes: Fuente[] }>(`/api/skills?brand=${brandId}`);
  const fi = esFeelInk(marca), estilos = ESTILOS.filter((e) => !e.soloFeelInk || fi);
  const [video, setVideo] = useState(inicial);
  const [busca, setBusca] = useState('');
  const [reparto, setReparto] = useState(() => repartoInicial(fi));
  const [metaPropia, setMeta] = useState<'venta' | 'viral'>('venta');
  const [nota, setNota] = useState('');
  const [paso, setPaso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [copia, setCopia] = useState<{ clave: string; texto: string } | null>(null);
  if (cargando) return <Cargando />;
  if (error || !data) return <Aviso>{error ?? 'No pude cargar tus videos.'}</Aviso>;

  const videos = data.fuentes.filter((f) => f.formato === 'video');
  const vistos = videos.filter((f) => f.nombre.toLowerCase().includes(busca.trim().toLowerCase()));
  const elegido = videos.find((f) => f.id === video);
  const total = estilos.reduce((s, e) => s + reparto[e.id], 0);
  const meta: Meta = elegido?.tipo === 'referencia' ? 'adaptar' : metaPropia;
  const cuerpo = { brandId, creativeId: video, reparto, meta, nota }, clave = JSON.stringify(cuerpo);
  const mover = (id: EstiloId, d: number) => setReparto({ ...reparto, [id]: Math.max(0, Math.min(5, reparto[id] + d)) });

  const generar = async () => {
    setAviso(null);
    try {
      setPaso('Entendiendo por qué funcionó y planeando las variantes');
      const { lote, variantes } = await pedir<{ lote: Lote; variantes: Variante[] }>('/api/multiplicar', { method: 'POST', body: cuerpo });
      const ids = [...new Set(variantes.map((v) => v.estilo))];
      let listos = 0;
      setPaso(`Escribiendo ${variantes.length} guiones en ${ids.length} estilos`);
      // Los estilos van a la vez. Si uno falla, el lote se abre igual y desde ahí se reintenta.
      await Promise.allSettled(ids.map(async (id) => { await pedir('/api/multiplicar/escribir', { method: 'POST', body: { brandId, id: lote.id, estilo: id } }); listos++; setPaso(`Escribiendo ${variantes.length} guiones: ${listos} de ${ids.length} estilos listos`); }));
      onLote(lote.id);
    } catch (e) { setAviso(mensaje(e)); } finally { setPaso(null); }
  };
  const preparar = async () => { setAviso(null); try { const r = await pedir<{ texto: string }>('/api/multiplicar', { method: 'POST', body: { ...cuerpo, soloTexto: true } }); setCopia({ clave, texto: r.texto }); } catch (e) { setAviso(mensaje(e)); } };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel titulo="1. El video que funcionó" pista="Los tuyos con gasto real, y los virales que guardaste como referencia en Cerebro.">
        <input className={CAMPO} aria-label="Buscar video" placeholder="Buscar por nombre: Oscar 23" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {!vistos.length ? <div className="mt-3"><Vacio>{videos.length ? 'Ningún video con ese nombre.' : 'Todavía no hay videos analizados con resultados.'}</Vacio></div> : (
          <ul className="mt-3 max-h-[30rem] space-y-1 overflow-y-auto">
            {vistos.map((f) => (
              <li key={f.id}><button aria-pressed={video === f.id} onClick={() => setVideo(f.id)} className={`flex w-full items-center gap-3 rounded-lg border p-2 text-left ${video === f.id ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-2'}`}>
                <Miniatura f={f} />
                <span className="min-w-0"><span className="block break-words text-sm font-medium text-ink">{f.nombre}</span><span className="mt-0.5 block text-xs text-ink-3">{numeros(f)}{f.duracion ? ` · ${Math.round(f.duracion)} s` : ''}</span></span>
              </button></li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel titulo="2. En qué estilos" pista="Todas conservan la idea que funcionó. Cambian la historia y cómo se cuenta.">
        <ul className="divide-y divide-line">
          {estilos.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
              <span className="min-w-0"><span className="block text-sm font-medium text-ink">{e.nombre}</span><span className="block text-xs text-ink-3">{e.que}</span></span>
              <span className="flex shrink-0 items-center gap-1">
                <button className={`${SECUNDARIO} !p-2`} aria-label={`Quitar una de ${e.nombre}`} disabled={!reparto[e.id]} onClick={() => mover(e.id, -1)}><Minus className="h-3.5 w-3.5" /></button>
                <span className="w-7 text-center text-sm font-medium tabular-nums text-ink" aria-live="polite">{reparto[e.id]}</span>
                <button className={`${SECUNDARIO} !p-2`} aria-label={`Agregar una de ${e.nombre}`} disabled={reparto[e.id] >= 5} onClick={() => mover(e.id, 1)}><Plus className="h-3.5 w-3.5" /></button>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-2 space-y-3 border-t border-line pt-4">
          {elegido?.tipo === 'referencia' ? <p className="text-xs text-ink-3"><span className="font-medium text-ink">{METAS.adaptar.nombre}.</span> {METAS.adaptar.que}</p> : (
            <div className="space-y-1.5"><Segmento etiqueta="Para qué es" valor={metaPropia} onChange={setMeta} opciones={(['venta', 'viral'] as const).map((id) => ({ id, label: METAS[id].nombre }))} /><p className="text-xs text-ink-3">{METAS[meta].que}</p></div>
          )}
          <label className="block text-xs text-ink-3">Indicaciones<textarea rows={2} className={`${CAMPO} mt-1`} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Opcional: que el monito pruebe helado, ropa y celulares hasta llegar al tatuaje" /></label>
          {aviso && <Aviso onClose={() => setAviso(null)}>{aviso}</Aviso>}
          {total > TOPE && <Aviso tono="warn">Son {total}. El máximo por lote es {TOPE}.</Aviso>}
          {paso ? <p role="status" className="flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />{paso}. De 2 a 4 minutos; no cierres la pestaña.</p> : (
            <>
              <button className={PRIMARIO} disabled={!elegido || !total || total > TOPE} onClick={() => void generar()}>Generar {total} {total === 1 ? 'variante' : 'variantes'}</button>
              <p className="text-xs text-ink-4">{elegido ? `Usa la clave de Claude de la app: cerca de US$${Math.max(0.15, 0.1 + total * 0.045).toFixed(2)} por lote.` : 'Elige primero un video.'}</p>
              {elegido && total > 0 && <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-ink-3">{copia?.clave === clave ? <CopyButton text={copia.texto} label="Copiar para Claude" /> : <button className={SECUNDARIO} onClick={() => void preparar()}>Preparar para pegar en Claude</button>}<span>Lo mismo con tu plan de Claude, sin gastar la clave. No se guarda aquí.</span></div>}
            </>
          )}
        </div>
      </Panel>
    </div>
  );
}

function Tarjeta({ v, lote, brandId, onCambio }: { v: Variante; lote: Lote; brandId: string; onCambio: (v: Variante) => void }) {
  const piel = v.estilo === 'piel';
  const [dibujando, setDibujando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [datos, setDatos] = useState({ capa: v.previa?.pedido.capa ?? '', dura: v.previa?.pedido.dura ?? '' });
  const falta = piel && (!datos.capa.trim() || !datos.dura.trim());
  const dibujar = async () => { setDibujando(true); setError(null); try { onCambio((await pedir<{ variante: Variante }>('/api/multiplicar/previa', { method: 'POST', body: { brandId, id: lote.id, varianteId: v.id, ...datos } })).variante); } catch (e) { setError(mensaje(e)); } finally { setDibujando(false); } };
  return (
    <details className="group rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 p-4 hover:bg-surface-2">
        <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{v.plan.titulo}</span><span className="mt-1 block max-w-prose text-xs text-ink-2">{v.plan.idea}</span><span className="mt-2 block break-all font-mono text-[11px] text-ink-4">{nombreVariante(v, lote)}</span></span>
        <span className="shrink-0 text-right text-xs text-ink-3">{v.estado === 'lista' ? `${v.duracion} s` : v.estado === 'error' ? <span className="text-danger">Falló</span> : 'Sin escribir'}{v.avisos.length > 0 && <span className="mt-1 block text-warn">Revisar</span>}</span>
      </summary>
      {v.estado === 'lista' && (
        <div className="space-y-4 border-t border-line p-4">
          {v.avisos.length > 0 && <Aviso tono="warn">{v.avisos.map((a) => <p key={a}>{a}</p>)}</Aviso>}
          <dl className="grid gap-3 text-xs sm:grid-cols-2"><div><dt className="text-ink-4">Para quién</dt><dd className="mt-0.5 text-ink-2">{v.plan.avatar}</dd></div><div><dt className="text-ink-4">Qué prueba contra el original</dt><dd className="mt-0.5 text-ink-2">{v.plan.cambia}</dd></div></dl>
          <Guion bloques={v.bloques} />
          <div className="grid gap-3 text-xs text-ink-2 sm:grid-cols-2">
            {v.hooks.length > 0 && <div><p className="text-ink-4">Otros inicios para el mismo cuerpo</p><ul className="mt-1 list-disc space-y-1 pl-4">{v.hooks.map((h) => <li key={h}>{h}</li>)}</ul></div>}
            {v.necesitas.length > 0 && <div><p className="text-ink-4">Hace falta</p><ul className="mt-1 list-disc space-y-1 pl-4">{v.necesitas.map((h) => <li key={h}>{h}</li>)}</ul></div>}
          </div>
          {v.previa && <Storyboard previa={v.previa} piel={piel} />}
          {piel && <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-ink-3">En qué capa de la piel se queda (lo escribes tú)<input className={`${CAMPO} mt-1`} value={datos.capa} onChange={(e) => setDatos({ ...datos, capa: e.target.value })} /></label><label className="text-xs text-ink-3">Cuánto dura (lo escribes tú)<input className={`${CAMPO} mt-1`} value={datos.dura} onChange={(e) => setDatos({ ...datos, dura: e.target.value })} /></label></div>}
          {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
          <div className="flex flex-wrap items-center gap-2">
            {piel && !v.previa ? null : <CopyButton text={copiarVariante(v, lote)} label="Copiar prompt para Claude Code" className="!border-accent !bg-accent-soft !text-accent" />}
            <button className={SECUNDARIO} disabled={dibujando || falta} onClick={() => void dibujar()}>{dibujando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{dibujando ? 'Dibujando, cerca de 1 minuto' : v.previa ? 'Dibujar otra vez' : 'Dibujar storyboard'}</button>
            <span className="text-xs text-ink-4">{falta ? 'Llena los dos datos para dibujar y copiar el prompt.' : 'El dibujo cuesta cerca de US$0.10.'}</span>
          </div>
        </div>
      )}
      {v.estado === 'error' && <p className="border-t border-line p-4 text-xs text-danger">{v.error}</p>}
    </details>
  );
}

function Detalle({ brandId, id, onVolver }: { brandId: string; id: string; onVolver: () => void }) {
  const { data, error, cargando, recargar } = useCarga<{ lote: Lote; variantes: Variante[] }>(`/api/multiplicar?brand=${brandId}&id=${id}`);
  const [cambios, setCambios] = useState<Record<string, Variante>>({});
  const [escribiendo, setEscribiendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const volver = <button onClick={onVolver} className="inline-flex items-center gap-1 text-sm text-accent"><ArrowLeft className="h-4 w-4" />Multiplicar otro video</button>;
  if (cargando) return <Cargando />;
  if (error || !data) return <div className="space-y-4">{volver}<Aviso>{error ?? 'No pude abrir el lote.'}</Aviso></div>;
  const { lote } = data, vs = data.variantes.map((v) => cambios[v.id] ?? v);
  const escribir = async (e: EstiloId) => { setEscribiendo(e); setAviso(null); try { await pedir('/api/multiplicar/escribir', { method: 'POST', body: { brandId, id, estilo: e } }); } catch (x) { setAviso(mensaje(x)); } finally { await recargar(); setCambios({}); setEscribiendo(null); } };
  const borrar = async () => { if (!confirm('¿Borrar este lote con todas sus variantes?')) return; try { await pedir(`/api/multiplicar?brand=${brandId}&id=${id}`, { method: 'DELETE' }); onVolver(); } catch (x) { setAviso(mensaje(x)); } };
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">{volver}<button className={SECUNDARIO} onClick={() => void borrar()}><Trash2 className="h-3.5 w-3.5" />Borrar lote</button></div>
      {aviso && <Aviso onClose={() => setAviso(null)}>{aviso}</Aviso>}
      <Panel titulo={lote.origen} pista={`${numeros(lote)} · ${METAS[lote.meta].nombre} · Tanda ${lote.tanda}`}>
        <div className="grid gap-4 text-sm sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-2"><p className="max-w-prose font-medium text-ink">{lote.receta.mecanismo}</p><p className="max-w-prose text-xs leading-relaxed text-ink-2">{lote.receta.porque}</p></div>
          <div className="text-xs text-ink-2"><p className="text-ink-4">Lo que no se toca</p><ul className="mt-1 list-disc space-y-1 pl-4">{lote.receta.conservar.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
      </Panel>
      {ESTILOS.filter((e) => vs.some((v) => v.estilo === e.id)).map((e) => {
        const suyas = vs.filter((v) => v.estilo === e.id), faltan = suyas.filter((v) => v.estado !== 'lista').length;
        return (
          <section key={e.id} className="space-y-2">
            <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-sm font-semibold text-ink">{estilo(e.id)!.nombre}</h2><p className="text-xs text-ink-3">{e.que}</p></div>{faltan > 0 && <button className={SECUNDARIO} disabled={Boolean(escribiendo)} onClick={() => void escribir(e.id)}>{escribiendo === e.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{escribiendo === e.id ? 'Escribiendo' : `Escribir ${faltan === 1 ? 'la que falta' : `las ${faltan} que faltan`}`}</button>}</div>
            {suyas.map((v) => <Tarjeta key={v.id} v={v} lote={lote} brandId={brandId} onCambio={(x) => setCambios((c) => ({ ...c, [x.id]: x }))} />)}
          </section>
        );
      })}
    </div>
  );
}

function Contenido() {
  const q = useSearchParams(), router = useRouter(), id = q.get('id');
  const { me, activeBrand, activeBrandId, setActiveBrandId } = useMe();
  const lotes = useCarga<{ lotes: Lote[] }>(activeBrandId && !id ? `/api/multiplicar?brand=${activeBrandId}` : null);
  return (
    <main className="min-h-screen flex-1">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={(b) => { setActiveBrandId(b); router.push('/multiplicar'); }} />
      <section className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6">
        {!activeBrandId ? <Cargando /> : id ? <Detalle key={id} brandId={activeBrandId} id={id} onVolver={() => router.push('/multiplicar')} /> : (
          <div className="space-y-5">
            <div><h1 className="font-[family-name:var(--font-serif)] text-lg font-bold tracking-tight">Multiplicar</h1><p className="mt-1 max-w-prose text-sm text-ink-3">De un video que funcionó, varias piezas en estilos distintos: guion completo, storyboard y el prompt para producirla.</p></div>
            <Nuevo key={activeBrandId} brandId={activeBrandId} marca={activeBrand?.name ?? ''} inicial={q.get('video') ?? ''} onLote={(x) => router.push(`/multiplicar?id=${x}`)} />
            {lotes.error && <Aviso>{lotes.error}</Aviso>}
            {(lotes.data?.lotes.length ?? 0) > 0 && (
              <Panel titulo="Lotes anteriores"><ul className="divide-y divide-line">{lotes.data!.lotes.map((l) => <li key={l.id}><button onClick={() => router.push(`/multiplicar?id=${l.id}`)} className="flex w-full items-baseline justify-between gap-4 py-2.5 text-left hover:text-accent"><span className="min-w-0 truncate text-sm text-ink">{l.origen}</span><span className="shrink-0 text-xs text-ink-4">{l.total} variantes · Tanda {l.tanda} · {fecha(l.creado)}</span></button></li>)}</ul></Panel>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
export default function MultiplicarPage() { return <Suspense fallback={null}><Contenido /></Suspense>; }
