'use client';
// =============================================================================
// /multiplicar — eliges un video que ya funcionó (o un viral guardado), o cuentas
// una historia desde cero, y salen varias piezas en estilos distintos, cada una lista para producirse.
// =============================================================================
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import CopyButton from '@/components/CopyButton';
import EstiloMini from '@/components/EstiloMini';
import Storyboard, { Guion } from '@/components/Storyboard';
import { Aviso, CAMPO, Cargando, fecha, n0, Panel, pedir, PRIMARIO, SECUNDARIO, Segmento, useCarga, Vacio } from '@/components/cerebro-ui';
import { copiarGrupo, copiarVariante, costoLote, ESTILOS, ESTRUCTURAS, METAS, nombreVariante, PAQUETES, repartoInicial, TOPE, topeDe, type Estilo, type EstiloId, type EstructuraId, type Lote, type Meta, type Variante } from '@/lib/multiplicar/tipos';
import { DATOS_FEEL_INK } from '@/lib/previa/tipos';
import { useMe } from '@/lib/use-me';

interface Fuente { id: string; nombre: string; formato: string; tipo: 'nuestro' | 'referencia'; veredicto: string | null; gasto: number | null; roas: number | null; duracion: number | null; video: string | null; imagen: string | null; parcial?: boolean }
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
  f.veredicto === 'cero' ? 'Desde cero' : f.tipo === 'referencia' || f.veredicto === 'referencia' ? 'De otra cuenta' : !f.veredicto ? 'Sin resultados todavía' : `${f.veredicto === 'ganador' ? 'Ganador' : 'Medio'} · $${n0(f.gasto)} · ROAS ${f.roas ?? '—'}`;

/** Escribe todas las que faltan. Cada estilo va por tandas; hasta 4 estilos a la vez. Regresa lo que haya fallado. */
async function escribirTodo(brandId: string, id: string, variantes: Variante[], avance: (listas: number, total: number) => void): Promise<string | null> {
  const faltan = variantes.filter((v) => v.estado !== 'lista'), cola = [...new Set(faltan.map((v) => v.estilo))];
  let listas = 0, falla: string | null = null;
  avance(0, faltan.length);
  const obrero = async () => {
    for (let e = cola.shift(); e; e = cola.shift()) {
      let quedan = faltan.filter((v) => v.estilo === e).length;
      try {
        while (quedan > 0) {
          const r = await pedir<{ variantes: Variante[] }>('/api/multiplicar/escribir', { method: 'POST', body: { brandId, id, estilo: e } });
          const bien = r.variantes.filter((v) => v.estado === 'lista').length;
          if (!bien) break;
          quedan -= bien; listas += bien; avance(listas, faltan.length);
        }
      } catch (x) { falla = mensaje(x); }
    }
  };
  await Promise.all(Array.from({ length: 4 }, obrero));
  return falla;
}

type Reparto = Record<EstiloId, number>;
const CEROS = Object.fromEntries(ESTILOS.map((e) => [e.id, 0])) as Reparto;

function Contador({ e, n, mover }: { e: Estilo; n: number; mover: (d: number) => void }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button className={`${SECUNDARIO} !p-2`} aria-label={`Quitar una de ${e.nombre}`} disabled={!n} onClick={() => mover(-1)}><Minus className="h-3.5 w-3.5" /></button>
      <span className="w-7 text-center text-sm font-medium tabular-nums text-ink" aria-live="polite">{n}</span>
      <button className={`${SECUNDARIO} !p-2`} aria-label={`Agregar una de ${e.nombre}`} disabled={n >= topeDe(e)} onClick={() => mover(1)}><Plus className="h-3.5 w-3.5" /></button>
    </span>
  );
}

function Nuevo({ brandId, inicial, onLote }: { brandId: string; inicial: string; onLote: (id: string) => void }) {
  const { data, error, cargando } = useCarga<{ fuentes: Fuente[]; sinNumeros: Fuente[] }>(`/api/skills?brand=${brandId}`);
  const [modo, setModo] = useState<'video' | 'cero'>('video');
  const [video, setVideo] = useState(inicial);
  const [busca, setBusca] = useState('');
  const [historia, setHistoria] = useState('');
  const [estructura, setEstructura] = useState<EstructuraId>('libre');
  const [repartos, setRepartos] = useState<Record<'video' | 'cero', Reparto>>(() => ({ video: repartoInicial(), cero: { ...CEROS, caricatura: 2, monito: 2 } }));
  const [metaPropia, setMeta] = useState<'venta' | 'viral'>('venta');
  const [nota, setNota] = useState('');
  const [paso, setPaso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [copia, setCopia] = useState<{ clave: string; texto: string } | null>(null);
  if (cargando) return <Cargando />;
  if (error || !data) return <Aviso>{error ?? 'No pude cargar tus videos.'}</Aviso>;

  const cero = modo === 'cero', reparto = repartos[modo], estilos = ESTILOS.filter((e) => !e.retirado && (!cero || e.tipo !== 'cambio'));
  const videos = [...data.fuentes, ...data.sinNumeros].filter((f) => f.formato === 'video');
  const vistos = videos.filter((f) => f.nombre.toLowerCase().includes(busca.trim().toLowerCase()));
  const elegido = cero ? undefined : videos.find((f) => f.id === video && !f.parcial);
  const origen = cero ? historia.trim().length >= 8 : Boolean(elegido);
  const total = estilos.reduce((s, e) => s + reparto[e.id], 0);
  const meta: Meta = elegido?.tipo === 'referencia' ? 'adaptar' : metaPropia;
  const cuerpo = { brandId, ...(cero ? { historia, estructura } : { creativeId: video }), reparto: Object.fromEntries(estilos.map((e) => [e.id, reparto[e.id]])), meta, nota }, clave = JSON.stringify(cuerpo);
  const poner = (r: Reparto) => setRepartos({ ...repartos, [modo]: r });
  const mover = (e: Estilo, d: number) => poner({ ...reparto, [e.id]: Math.max(0, Math.min(topeDe(e), reparto[e.id] + d)) });
  const paquete = (r: Partial<Reparto>) => ({ ...CEROS, ...Object.fromEntries(Object.entries(r)) }) as Reparto;

  const generar = async () => {
    setAviso(null);
    try {
      setPaso(cero ? 'Planeando los videos' : 'Entendiendo el video y planeando las variantes');
      const { lote, variantes } = await pedir<{ lote: Lote; variantes: Variante[] }>('/api/multiplicar', { method: 'POST', body: cuerpo });
      // Si un estilo falla, el lote se abre igual y desde ahí se reintenta.
      await escribirTodo(brandId, lote.id, variantes, (a, b) => setPaso(`Escribiendo guiones: ${a} de ${b} listos`));
      onLote(lote.id);
    } catch (e) { setAviso(mensaje(e)); } finally { setPaso(null); }
  };
  const preparar = async () => { setAviso(null); try { const r = await pedir<{ texto: string }>('/api/multiplicar', { method: 'POST', body: { ...cuerpo, soloTexto: true } }); setCopia({ clave, texto: r.texto }); } catch (e) { setAviso(mensaje(e)); } };

  return (
    <div className="space-y-4">
      <Segmento etiqueta="De dónde sale" valor={modo} onChange={setModo} opciones={[{ id: 'video', label: 'De un video' }, { id: 'cero', label: 'Desde cero' }]} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {cero ? (
          <Panel titulo="1. La historia" pista="Cuéntala como te salga. Claude la aterriza con lo que sabe de la marca.">
            <label className="block text-xs text-ink-3">De qué quieres los videos<textarea rows={6} className={`${CAMPO} mt-1`} value={historia} onChange={(e) => setHistoria(e.target.value)} placeholder="Un güey se tatúa el nombre de su novia a las dos semanas de conocerla" /></label>
            <fieldset className="mt-4"><legend className="text-xs text-ink-3">Por dónde se entra</legend>
              <div className="mt-1.5 space-y-1">
                {ESTRUCTURAS.map((x) => (
                  <button key={x.id} aria-pressed={estructura === x.id} onClick={() => setEstructura(x.id)} className={`block w-full rounded-lg border px-3 py-2 text-left ${estructura === x.id ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-2'}`}><span className="block text-sm font-medium text-ink">{x.nombre}</span><span className="block text-xs text-ink-3">{x.escribir}</span></button>
                ))}
              </div>
            </fieldset>
          </Panel>
        ) : (
          <Panel titulo="1. El video" pista="Primero los tuyos con gasto real, luego los virales que guardaste en Cerebro y al final los que subiste y aún no tienen resultados.">
            <input className={CAMPO} aria-label="Buscar video" placeholder="Buscar por nombre: Oscar 23" value={busca} onChange={(e) => setBusca(e.target.value)} />
            {!vistos.length ? <div className="mt-3"><Vacio>{videos.length ? 'Ningún video con ese nombre.' : 'Todavía no hay videos analizados.'}</Vacio></div> : (
              <ul className="mt-3 max-h-[34rem] space-y-1 overflow-y-auto">
                {vistos.map((f) => (
                  <li key={f.id}><button aria-pressed={video === f.id && !f.parcial} disabled={f.parcial} onClick={() => setVideo(f.id)} className={`disabled:opacity-50 flex w-full items-center gap-3 rounded-lg border p-2 text-left ${video === f.id ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-2'}`}>
                    <Miniatura f={f} />
                    <span className="min-w-0"><span className="block break-words text-sm font-medium text-ink">{f.nombre}</span><span className="mt-0.5 block text-xs text-ink-3">{numeros(f)}{f.duracion ? ` · ${Math.round(f.duracion)} s` : ''}{f.parcial ? ' · solo se analizó la portada: súbelo completo' : ''}</span></span>
                  </button></li>
                ))}
              </ul>
            )}
          </Panel>
        )}

        <Panel titulo="2. Qué quieres que salga" pista={cero ? 'Elige los estilos y cuántos de cada uno.' : 'Empieza con un paquete o arma el tuyo.'}>
          {!cero && (
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              {PAQUETES.map((p) => { const r = paquete(p.reparto), on = JSON.stringify(r) === JSON.stringify(reparto); return <button key={p.id} aria-pressed={on} onClick={() => poner(r)} className={`rounded-lg border px-3 py-2 text-left ${on ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2'}`}><span className="block text-sm font-medium text-ink">{p.nombre}</span><span className="mt-0.5 block text-xs text-ink-3">{p.que}</span></button>; })}
            </div>
          )}
          <h3 className="text-xs font-medium text-ink-2">Contado en otro estilo</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {estilos.filter((e) => e.tipo !== 'cambio').map((e) => (
              <li key={e.id} className={`flex gap-3 rounded-lg border p-2 ${reparto[e.id] ? 'border-accent bg-accent-soft' : 'border-line'}`}>
                <EstiloMini id={e.id} />
                <span className="flex min-w-0 flex-1 flex-col justify-between gap-2"><span><span className="block text-sm font-medium text-ink">{e.nombre}</span><span className="block text-xs text-ink-3">{e.que} {e.dura[0]} a {e.dura[1]} s.</span>{e.cuesta && <span className="mt-1 block text-xs text-warn">Producirlo gasta créditos. Antes te pregunta.</span>}</span><Contador e={e} n={reparto[e.id]} mover={(d) => mover(e, d)} /></span>
              </li>
            ))}
          </ul>
          {!cero && (
            <>
              <h3 className="mt-5 text-xs font-medium text-ink-2">Sobre el mismo video</h3>
              <ul className="mt-1 divide-y divide-line">
                {estilos.filter((e) => e.tipo === 'cambio').map((e) => <li key={e.id} className="flex items-center justify-between gap-4 py-2.5"><span className="min-w-0"><span className="block text-sm font-medium text-ink">{e.nombre}</span><span className="block text-xs text-ink-3">{e.que}</span></span><Contador e={e} n={reparto[e.id]} mover={(d) => mover(e, d)} /></li>)}
              </ul>
            </>
          )}
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            {elegido?.tipo === 'referencia' ? <p className="text-xs text-ink-3"><span className="font-medium text-ink">{METAS.adaptar.nombre}.</span> {METAS.adaptar.que}</p> : (
              <div className="space-y-1.5"><Segmento etiqueta="Para qué es" valor={metaPropia} onChange={setMeta} opciones={(['venta', 'viral'] as const).map((id) => ({ id, label: METAS[id].nombre }))} /><p className="text-xs text-ink-3">{METAS[meta].que}</p></div>
            )}
            <label className="block text-xs text-ink-3">Indicaciones<textarea rows={2} className={`${CAMPO} mt-1`} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Opcional: que el monito pruebe helado, ropa y celulares hasta llegar al tatuaje" /></label>
            {aviso && <Aviso onClose={() => setAviso(null)}>{aviso}</Aviso>}
            {total > TOPE && <Aviso tono="warn">Son {total}. El máximo por lote es {TOPE}.</Aviso>}
            {total > 15 && total <= TOPE && <Aviso tono="warn">Genera los {total}, pero lánzalos por tandas. Si los prendes todos juntos, el presupuesto no alcanza para saber cuál sirve. Primero tres formatos con el mismo presupuesto; al que gane le pones los hooks.</Aviso>}
            {paso ? <p role="status" className="flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />{paso}. {total > 15 ? 'Puede tardar unos 10 minutos' : 'De 2 a 4 minutos'}; no cierres la pestaña.</p> : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button className={PRIMARIO} disabled={!origen || !total || total > TOPE} onClick={() => void generar()}>Generar {total} {total === 1 ? 'guion' : 'guiones'} aquí</button>
                  {origen && total > 0 && total <= TOPE && (copia?.clave === clave ? <CopyButton text={copia.texto} label="Copiar para Claude" className="!border-accent !bg-accent-soft !text-accent" /> : <button className={SECUNDARIO} onClick={() => void preparar()}>Que lo haga todo Claude</button>)}
                </div>
                {!origen ? <p className="text-xs text-ink-4">{cero ? 'Escribe primero la historia.' : 'Elige primero un video.'}</p> : (
                  <dl className="space-y-1 text-xs text-ink-3">
                    <div><dt className="inline font-medium text-ink-2">Aquí: </dt><dd className="inline">los guiones quedan guardados y los mandas al Estudio. Usa la clave de la app, cerca de US${Math.max(0.15, costoLote(reparto)).toFixed(2)}.</dd></div>
                    <div><dt className="inline font-medium text-ink-2">Claude: </dt><dd className="inline">lo pegas en Claude Code y ahí investiga en internet, escribe y produce los videos con tu plan. No se guarda aquí.</dd></div>
                  </dl>
                )}
              </>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Tarjeta({ v, lote, brandId, onCambio }: { v: Variante; lote: Lote; brandId: string; onCambio: (v: Variante) => void }) {
  const piel = v.estilo === 'piel';
  const [dibujando, setDibujando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [datos, setDatos] = useState({ capa: v.previa?.pedido.capa || DATOS_FEEL_INK.capa, dura: v.previa?.pedido.dura || DATOS_FEEL_INK.dura });
  const falta = piel && (!datos.capa.trim() || !datos.dura.trim());
  const dibujar = async () => { setDibujando(true); setError(null); try { onCambio((await pedir<{ variante: Variante }>('/api/multiplicar/previa', { method: 'POST', body: { brandId, id: lote.id, varianteId: v.id, ...datos } })).variante); } catch (e) { setError(mensaje(e)); } finally { setDibujando(false); } };
  return (
    <details className="group rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 p-4 hover:bg-surface-2">
        <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{v.plan.titulo}</span><span className="mt-1 block max-w-prose text-xs text-ink-2">{v.plan.idea}</span><span className="mt-2 block break-all font-mono text-[11px] text-ink-4">{nombreVariante(v, lote)}</span></span>
        <span className="shrink-0 text-right text-xs text-ink-3">{v.estado === 'lista' ? `${v.duracion} s` : v.estado === 'error' ? <span className="text-danger">Falló</span> : 'Sin escribir'}{v.avisos.length > 0 && <span className="mt-1 block text-warn">Revisar</span>}{v.estudio && <span className="mt-1 block">En el Estudio</span>}</span>
      </summary>
      {v.estado === 'lista' && (
        <div className="space-y-4 border-t border-line p-4">
          {v.avisos.length > 0 && <Aviso tono="warn">{v.avisos.map((a) => <p key={a}>{a}</p>)}</Aviso>}
          <dl className="grid gap-3 text-xs sm:grid-cols-2"><div><dt className="text-ink-4">Para quién</dt><dd className="mt-0.5 text-ink-2">{v.plan.avatar}</dd></div><div><dt className="text-ink-4">{lote.creative_id ? 'Qué prueba contra el original' : 'Qué la hace distinta'}</dt><dd className="mt-0.5 text-ink-2">{v.plan.cambia}</dd></div></dl>
          <Guion bloques={v.bloques} />
          <div className="grid gap-3 text-xs text-ink-2 sm:grid-cols-2">
            {v.hooks.length > 0 && <div><p className="text-ink-4">Otros inicios para el mismo cuerpo</p><ul className="mt-1 list-disc space-y-1 pl-4">{v.hooks.map((h) => <li key={h}>{h}</li>)}</ul></div>}
            {v.necesitas.length > 0 && <div><p className="text-ink-4">Hace falta</p><ul className="mt-1 list-disc space-y-1 pl-4">{v.necesitas.map((h) => <li key={h}>{h}</li>)}</ul></div>}
          </div>
          {v.previa && <Storyboard previa={v.previa} piel={piel} />}
          {piel && <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-ink-3">Dónde queda la tinta<input className={`${CAMPO} mt-1`} value={datos.capa} onChange={(e) => setDatos({ ...datos, capa: e.target.value })} /></label><label className="text-xs text-ink-3">Cuánto dura<input className={`${CAMPO} mt-1`} value={datos.dura} onChange={(e) => setDatos({ ...datos, dura: e.target.value })} /></label></div>}
          {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
          <div className="flex flex-wrap items-center gap-2">
            {falta ? null : <CopyButton text={copiarVariante(v, lote)} label="Copiar prompt para Claude Code" className="!border-accent !bg-accent-soft !text-accent" />}
            <button className={SECUNDARIO} disabled={dibujando || falta} onClick={() => void dibujar()}>{dibujando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{dibujando ? 'Dibujando, cerca de 1 minuto' : v.previa ? 'Dibujar otra vez' : 'Dibujar storyboard'}</button>
            {v.estudio && <a className={SECUNDARIO} href={`/estudio?proyecto=${v.estudio}`}>Abrir en el Estudio</a>}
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
  const [paso, setPaso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const volver = <button onClick={onVolver} className="inline-flex items-center gap-1 text-sm text-accent"><ArrowLeft className="h-4 w-4" />Hacer otro lote</button>;
  if (cargando) return <Cargando />;
  if (error || !data) return <div className="space-y-4">{volver}<Aviso>{error ?? 'No pude abrir el lote.'}</Aviso></div>;
  const { lote } = data, vs = data.variantes.map((v) => cambios[v.id] ?? v);
  const listas = vs.filter((v) => v.estado === 'lista'), faltan = vs.length - listas.length, porMandar = listas.filter((v) => !v.estudio);
  const escribir = async (cuales: Variante[]) => { setAviso(null); setPaso('Escribiendo'); try { setAviso(await escribirTodo(brandId, id, cuales, (a, b) => setPaso(`Escribiendo: ${a} de ${b}`))); } finally { await recargar(); setCambios({}); setPaso(null); } };
  const mandar = async (cuales: Variante[]) => { setAviso(null); setPaso('Mandando al Estudio'); try { const r = await pedir<{ variantes: Variante[] }>('/api/multiplicar/estudio', { method: 'POST', body: { brandId, id, variantes: cuales.map((v) => v.id) } }); setCambios((c) => ({ ...c, ...Object.fromEntries(r.variantes.map((v) => [v.id, v])) })); } catch (x) { setAviso(mensaje(x)); } finally { setPaso(null); } };
  const borrar = async () => { if (!confirm('¿Borrar este lote con todas sus variantes?')) return; try { await pedir(`/api/multiplicar?brand=${brandId}&id=${id}`, { method: 'DELETE' }); onVolver(); } catch (x) { setAviso(mensaje(x)); } };
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">{volver}<button className={SECUNDARIO} onClick={() => void borrar()}><Trash2 className="h-3.5 w-3.5" />Borrar lote</button></div>
      {aviso && <Aviso onClose={() => setAviso(null)}>{aviso}</Aviso>}
      <Panel titulo={lote.historia ?? lote.origen} pista={`${numeros(lote)} · ${METAS[lote.meta].nombre} · Tanda ${lote.tanda}`}>
        <div className="grid gap-4 text-sm sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-2"><p className="max-w-prose font-medium text-ink">{lote.receta.mecanismo}</p><p className="max-w-prose text-xs leading-relaxed text-ink-2">{lote.receta.porque}</p></div>
          {(lote.receta.jugadas?.length ?? 0) > 0 && <div className="order-last text-xs text-ink-2 sm:col-span-2"><p className="text-ink-4">El camino: todos los videos lo cuentan en este orden, cada uno a su manera</p><ol className="mt-1 list-decimal space-y-1 pl-4">{lote.receta.jugadas!.map((x) => <li key={x}>{x}</li>)}</ol></div>}
          <div className="text-xs text-ink-2"><p className="text-ink-4">Lo que no se toca</p><ul className="mt-1 list-disc space-y-1 pl-4">{lote.receta.conservar.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {faltan > 0 && <button className={SECUNDARIO} disabled={Boolean(paso)} onClick={() => void escribir(vs)}>Escribir {faltan === 1 ? 'el que falta' : `los ${faltan} que faltan`}</button>}
          {porMandar.length > 0 && <button className={SECUNDARIO} disabled={Boolean(paso)} onClick={() => void mandar(porMandar)}>Mandar {porMandar.length === 1 ? '1 guion' : `${porMandar.length} guiones`} al Estudio IA</button>}
          {listas.length > porMandar.length && <a className={SECUNDARIO} href="/estudio">Abrir el Estudio IA</a>}
          {paso ? <span role="status" className="flex items-center gap-2 text-xs text-ink-2"><Loader2 className="h-3.5 w-3.5 animate-spin" />{paso}</span> : porMandar.length > 0 && <span className="text-xs text-ink-4">Llegan como proyectos con su guion. No gasta créditos.</span>}
        </div>
      </Panel>
      {ESTILOS.filter((e) => vs.some((v) => v.estilo === e.id)).map((e) => {
        const suyas = vs.filter((v) => v.estilo === e.id), hechas = suyas.filter((v) => v.estado === 'lista');
        return (
          <section key={e.id} className="space-y-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div><h2 className="text-sm font-semibold text-ink">{e.nombre}</h2><p className="text-xs text-ink-3">{e.que}</p></div>
              <span className="flex flex-wrap gap-2">
                {hechas.length < suyas.length && <button className={SECUNDARIO} disabled={Boolean(paso)} onClick={() => void escribir(suyas)}>Escribir {suyas.length - hechas.length === 1 ? 'el que falta' : `los ${suyas.length - hechas.length} que faltan`}</button>}
                {hechas.length > 1 && <CopyButton text={copiarGrupo(hechas, lote)} label={`Copiar los ${hechas.length} para Claude Code`} />}
              </span>
            </div>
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
            <div><h1 className="font-[family-name:var(--font-serif)] text-lg font-bold tracking-tight">Multiplicar</h1><p className="mt-1 max-w-prose text-sm text-ink-3">De un video que funcionó, o de una historia tuya, muchas piezas distintas: guion completo, storyboard y el prompt para producirlas.</p></div>
            <Nuevo key={activeBrandId} brandId={activeBrandId} inicial={q.get('video') ?? ''} onLote={(x) => router.push(`/multiplicar?id=${x}`)} />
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
