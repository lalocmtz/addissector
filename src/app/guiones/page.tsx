'use client';
// =============================================================================
// /guiones — motor de guion: de la ficha y de lo que ya ganó dinero salen guiones
// por segundos, calificados y guardados con la referencia de donde salió la estructura.
// =============================================================================
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Download, Loader2, Plus, Trash2 } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import CopyButton from '@/components/CopyButton';
import { Guion as Tabla } from '@/components/Storyboard';
import { Aviso, CAMPO, Cargando, fecha, n0, Panel, pedir, PRIMARIO, SECUNDARIO, Segmento, useCarga, Vacio } from '@/components/cerebro-ui';
import { bajas, CIERRES, cierreDe, copiarGuionMotor, costoMotor, EJES, FORMATOS_GUION, formatoDe, MAX_LOTE, MINIMA, nombreGuion, numerosRef, promedio, topeIguales, type CierreId, type Eje, type FormatoId, type Guion, type Lote, type Objetivo, type Referencia, type Resultado } from '@/lib/motor/tipos';
import { useMe } from '@/lib/use-me';

interface Prep { falta: { dato: string; pregunta: string }[]; avatares: string[]; oferta: string; referencias: Referencia[]; evitar: string[]; nota: string | null }
const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const REEL = { link: '', vistas: '', seguidores: '', texto: '' };

/** Pide tandas hasta que no falte nada. Si dos seguidas no avanzan, se detiene y lo dice. */
async function avanzarTodo(brandId: string, id: string, total: number, avance: (listos: number) => void): Promise<string | null> {
  let antes = '', quieto = 0;
  for (let i = 0; i < total * 3 + 3; i++) {
    try {
      const r = await pedir<{ guiones: Guion[]; quedan: number }>('/api/motor/escribir', { method: 'POST', body: { brandId, id } });
      avance(r.guiones.filter((g) => g.estado === 'lista').length);
      if (!r.quedan) return null;
      const ahora = JSON.stringify(r.guiones.map((g) => [g.estado, g.intentos, Boolean(g.notas)]));
      quieto = ahora === antes ? quieto + 1 : 0; antes = ahora;
      if (quieto >= 2) return 'Algunos guiones no salieron. Vuelve a intentarlo.';
    } catch (e) { return mensaje(e); }
  }
  return null;
}

function Referencias({ refs, evitar }: { refs: Referencia[]; evitar: string[] }) {
  return (
    <div className="space-y-3 text-xs">
      {refs.length ? <ul className="divide-y divide-line">{refs.map((r) => <li key={r.id} className="py-2"><span className="block break-words text-sm font-medium text-ink">{r.nombre}</span><span className="block text-ink-3">{r.tipo === 'ganador' ? 'Ganó. ' : r.tipo === 'medio' ? 'No perdió. ' : ''}{numerosRef(r)}</span></li>)}</ul> : <Vacio>Sin referencias con gasto suficiente en 30 días.</Vacio>}
      {evitar.length > 0 && <details><summary className="cursor-pointer text-ink-2">Qué evitar: {evitar.length} que perdieron dinero</summary><ul className="mt-2 list-disc space-y-1 pl-4 text-ink-3">{evitar.map((x) => <li key={x}>{x}</li>)}</ul></details>}
    </div>
  );
}

function Nuevo({ brandId, marca, onLote }: { brandId: string; marca: string; onLote: (id: string) => void }) {
  const { data, error, cargando } = useCarga<Prep>(`/api/motor?brand=${brandId}&prep=1`);
  const [cantidad, setCantidad] = useState(5);
  const [formatos, setFormatos] = useState<FormatoId[]>(['cara', 'demo', 'tutorial', 'storytime', 'lista']);
  const [objetivo, setObjetivo] = useState<Objetivo>('anuncio');
  const [cierre, setCierre] = useState<CierreId>('clic');
  const [x, setX] = useState({ cierreTexto: '', tema: '', avatar: '', oferta: '', nota: '' });
  const [reels, setReels] = useState<(typeof REEL)[]>([]);
  const [paso, setPaso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [copia, setCopia] = useState<{ clave: string; texto: string } | null>(null);
  if (cargando) return <Cargando />;
  if (error || !data) return <Aviso>{error ?? 'No pude leer la ficha.'}</Aviso>;

  // La oferta se puede contestar aquí mismo; lo demás se llena en la ficha.
  const falta = data.falta.filter((f) => f.dato !== 'oferta' || (objetivo === 'anuncio' && !x.oferta.trim()));
  const pideOferta = data.falta.some((f) => f.dato === 'oferta') && objetivo === 'anuncio', c = cierreDe(cierre)!;
  const pedido = { cantidad, formatos, objetivo, cierre, ...x, outliers: reels }, cuerpo = { brandId, pedido }, clave = JSON.stringify(cuerpo);
  const sinCierre = (cierre === 'propio' || cierre === 'palabra') && !x.cierreTexto.trim();
  const puede = !falta.length && formatos.length > 0 && !sinCierre && !paso;
  const campo = (k: keyof typeof x) => ({ value: x[k], onChange: (e: { target: { value: string } }) => setX({ ...x, [k]: e.target.value }) });
  const reel = (i: number, k: keyof typeof REEL, v: string) => setReels(reels.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const generar = async () => {
    setAviso(null); setPaso('Eligiendo estructuras y armando las historias');
    try {
      const { lote } = await pedir<{ lote: Lote }>('/api/motor', { method: 'POST', body: cuerpo });
      await avanzarTodo(brandId, lote.id, lote.total, (n) => setPaso(`Escribiendo y calificando: ${n} de ${lote.total}`));
      onLote(lote.id);
    } catch (e) { setAviso(mensaje(e)); } finally { setPaso(null); }
  };
  const preparar = async () => { setAviso(null); try { setCopia({ clave, texto: (await pedir<{ texto: string }>('/api/motor', { method: 'POST', body: { ...cuerpo, soloTexto: true } })).texto }); } catch (e) { setAviso(mensaje(e)); } };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Panel titulo="Qué guiones quieres">
        <div className="space-y-5">
          {data.falta.length > 0 && falta.length > 0 && <Aviso tono="warn"><p className="font-medium">A la ficha de {marca} le falta esto. Sin eso no se escribe nada.</p><ul className="mt-1 list-disc pl-4">{falta.map((f) => <li key={f.dato}>{f.pregunta}</li>)}</ul></Aviso>}
          {pideOferta && <label className="block text-xs text-ink-3">Oferta vigente<input className={`${CAMPO} mt-1`} placeholder="Compra 4, paga 3, hasta el 24 de diciembre" {...campo('oferta')} /></label>}
          <div className="space-y-1.5"><Segmento etiqueta="Para qué es" valor={objetivo} onChange={(v) => { setObjetivo(v); setCierre(v === 'anuncio' ? 'clic' : 'pregunta'); }} opciones={[{ id: 'anuncio', label: 'Anuncio' }, { id: 'organico', label: 'Orgánico' }]} /><p className="text-xs text-ink-3">{objetivo === 'anuncio' ? 'Lleva la oferta dentro de la historia.' : 'Sin oferta ni precio.'}</p></div>
          <fieldset><legend className="text-xs text-ink-3">Cómo termina</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">{CIERRES.filter((o) => o.para.includes(objetivo)).map((o) => <button key={o.id} type="button" aria-pressed={cierre === o.id} onClick={() => setCierre(o.id)} className={`rounded-lg border px-3 py-2 text-xs ${cierre === o.id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink-2 hover:bg-surface-2'}`}>{o.nombre}</button>)}</div>
            {c.id === 'propio' || c.id === 'palabra' ? <input className={`${CAMPO} mt-2`} aria-label="Cierre" placeholder={c.id === 'palabra' ? 'Comenta JAGUA y te mando la guía' : 'Escribe la frase exacta'} {...campo('cierreTexto')} /> : <p className="mt-2 text-xs text-ink-3">“{c.ejemplo}”</p>}
          </fieldset>
          <fieldset><legend className="text-xs text-ink-3">Formatos</legend>
            <div className="mt-1.5 grid gap-x-4 sm:grid-cols-3">{FORMATOS_GUION.map((f) => <label key={f.id} className="flex items-center gap-2 py-1.5 text-sm text-ink"><input type="checkbox" checked={formatos.includes(f.id)} onChange={(e) => setFormatos(e.target.checked ? [...formatos, f.id] : formatos.filter((y) => y !== f.id))} />{f.nombre}</label>)}</div>
          </fieldset>
          <label className="block text-xs text-ink-3"><span className="block">Cuántos</span><input type="number" min={1} max={MAX_LOTE} className={`${CAMPO} mt-1 !w-24`} value={cantidad} onChange={(e) => setCantidad(Math.max(1, Math.min(MAX_LOTE, Number(e.target.value) || 1)))} /></label>
          {cantidad > formatos.length * topeIguales(cantidad) && formatos.length > 0 && <p className="text-xs text-ink-3">Ningún formato se repite más de {topeIguales(cantidad)} veces, así que se van a agregar otros.</p>}
          <label className="block text-xs text-ink-3">De qué hablan<textarea rows={3} className={`${CAMPO} mt-1`} placeholder="Opcional: el miedo a la tinta, de dónde sale y qué le hace a la piel" {...campo('tema')} /></label>
          <label className="block text-xs text-ink-3">A quién<input list="avatares" className={`${CAMPO} mt-1`} placeholder="Opcional: si lo dejas vacío se reparten los de la ficha" {...campo('avatar')} /><datalist id="avatares">{data.avatares.map((a) => <option key={a} value={a} />)}</datalist></label>
          <label className="block text-xs text-ink-3">Indicaciones<textarea rows={2} className={`${CAMPO} mt-1`} placeholder="Opcional" {...campo('nota')} /></label>
          <details><summary className="cursor-pointer text-xs text-ink-2">Agregar reels que pegaron en otras cuentas</summary>
            <p className="mt-2 max-w-prose text-xs text-ink-3">Solo cuentan los de 700 mil vistas o más y al menos 5 veces los seguidores de la cuenta. De ahí sale la estructura, no las frases.</p>
            {reels.map((r, i) => (
              <div key={i} className="mt-3 space-y-2 border-t border-line pt-3">
                <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"><input className={CAMPO} aria-label="Link del reel" placeholder="Link" value={r.link} onChange={(e) => reel(i, 'link', e.target.value)} /><input className={CAMPO} inputMode="numeric" aria-label="Vistas" placeholder="Vistas" value={r.vistas} onChange={(e) => reel(i, 'vistas', e.target.value)} /><input className={CAMPO} inputMode="numeric" aria-label="Seguidores" placeholder="Seguidores" value={r.seguidores} onChange={(e) => reel(i, 'seguidores', e.target.value)} /><button type="button" className={SECUNDARIO} aria-label="Quitar reel" onClick={() => setReels(reels.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button></div>
                <textarea rows={3} className={CAMPO} aria-label="Lo que dice el reel" placeholder="Lo que dice y lo que se ve" value={r.texto} onChange={(e) => reel(i, 'texto', e.target.value)} />
              </div>
            ))}
            {reels.length < 5 && <button type="button" className={`${SECUNDARIO} mt-3`} onClick={() => setReels([...reels, { ...REEL }])}><Plus className="h-3.5 w-3.5" />Agregar reel</button>}
          </details>
          <div className="space-y-3 border-t border-line pt-4">
            {aviso && <Aviso onClose={() => setAviso(null)}>{aviso}</Aviso>}
            {paso ? <p role="status" className="flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />{paso}. No cierres la pestaña.</p> : (
              <>
                <div className="flex flex-wrap gap-2">
                  <button className={PRIMARIO} disabled={!puede} onClick={() => void generar()}>Escribir {cantidad} {cantidad === 1 ? 'guion' : 'guiones'}</button>
                  {puede && (copia?.clave === clave ? <CopyButton text={copia.texto} label="Copiar para Claude" className="!border-accent !bg-accent-soft !text-accent" /> : <button className={SECUNDARIO} onClick={() => void preparar()}>Que lo haga Claude con mi plan</button>)}
                </div>
                <p className="max-w-prose text-xs text-ink-3">Aquí usa la clave de la app, cerca de US${costoMotor(cantidad).toFixed(2)}, y quedan guardados. Con tu plan no gasta la clave y no se guardan aquí.</p>
              </>
            )}
          </div>
        </div>
      </Panel>
      <Panel titulo="De dónde sale la estructura" pista="Tus videos con más gasto en 30 días." accion={<a className={SECUNDARIO} href={`/api/motor?brand=${brandId}&ficha=1`} download={`${marca.toLowerCase()}.md`}><Download className="h-3.5 w-3.5" />Bajar ficha</a>}>
        {data.nota && <div className="mb-3"><Aviso tono="warn">{data.nota}</Aviso></div>}
        <Referencias refs={data.referencias} evitar={data.evitar} />
      </Panel>
    </div>
  );
}

function Tarjeta({ g, lote, r }: { g: Guion; lote: Lote; r?: Resultado }) {
  const f = formatoDe(g.plan.formato), ref = lote.referencias.find((x) => x.id === g.plan.referencia), car = f?.id === 'carrusel', h = g.plan.historia;
  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 p-4 hover:bg-surface-2">
        <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{g.plan.titulo}</span><span className="mt-1 block text-xs text-ink-2">{f?.nombre} · {g.plan.avatar}</span>{g.bloques[0] && <span className="mt-1 block max-w-prose text-xs text-ink-3">“{g.bloques[0].voz || g.bloques[0].texto}”</span>}<span className="mt-2 block break-all font-mono text-[11px] text-ink-4">{nombreGuion(g, lote)}</span></span>
        <span className="shrink-0 text-right text-xs text-ink-3">{g.estado === 'error' ? <span className="text-danger">Falló</span> : g.estado === 'plan' ? 'Sin escribir' : g.notas ? <><span className={`block text-lg font-semibold tabular-nums ${bajas(g.notas).length ? 'text-warn' : 'text-ink'}`}>{promedio(g.notas)}</span>de 10</> : 'Sin calificar'}{g.avisos.length > 0 && <span className="mt-1 block text-warn">Revisar</span>}{r && <span className="mt-1 block text-ink">ROAS {r.roas ?? '—'}</span>}</span>
      </summary>
      {g.estado === 'lista' && (
        <div className="space-y-4 border-t border-line p-4">
          {g.avisos.length > 0 && <Aviso tono="warn">{g.avisos.map((a) => <p key={a}>{a}</p>)}</Aviso>}
          {r && <p className="text-sm text-ink">Ya corrió en Meta: ${n0(r.gasto)} de gasto, ROAS {r.roas ?? '—'}, hook {r.hook ?? '—'}%, hold {r.hold ?? '—'}%.</p>}
          {car ? <ol className="divide-y divide-line rounded-lg border border-line">{g.bloques.map((b, i) => <li key={i} className="grid gap-x-4 gap-y-1 px-3 py-2.5 text-xs sm:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,1fr)]"><span className="text-ink-3"><span className="block font-medium text-ink">Lámina {i + 1}</span>{b.funcion}</span><span className="text-ink-2">{b.se_ve}</span><span className="text-ink"><span className="block font-medium">{b.texto}</span>{b.voz}</span></li>)}</ol> : <Tabla bloques={g.bloques} />}
          {g.notas && <dl className="grid gap-x-6 gap-y-3 text-xs sm:grid-cols-2">{(Object.keys(EJES) as Eje[]).map((k) => <div key={k}><dt className="text-ink-3">{EJES[k]} <span className={`font-semibold tabular-nums ${g.notas![k].nota < MINIMA ? 'text-warn' : 'text-ink'}`}>{g.notas![k].nota}</span>{g.antes && g.antes[k].nota !== g.notas![k].nota && <span className="text-ink-4"> (antes {g.antes[k].nota})</span>}</dt><dd className="mt-0.5 max-w-prose text-ink-2">{g.notas![k].porque}</dd></div>)}</dl>}
          <div className="grid gap-4 text-xs text-ink-2 sm:grid-cols-2">
            {g.oferta && <div><p className="text-ink-4">Oferta</p><p className="mt-0.5">{g.oferta}</p></div>}
            <div><p className="text-ink-4">Cierre</p><p className="mt-0.5">{g.cierre}</p></div>
            {g.hooks.length > 0 && <div><p className="text-ink-4">Otros inicios</p><ul className="mt-1 list-disc space-y-1 pl-4">{g.hooks.map((t) => <li key={t}>{t}</li>)}</ul></div>}
            {g.tomas.length > 0 && <div><p className="text-ink-4">Tomas que hacen falta</p><ul className="mt-1 list-disc space-y-1 pl-4">{g.tomas.map((t) => <li key={t}>{t}</li>)}</ul></div>}
            <div className="sm:col-span-2"><p className="text-ink-4">Estructura tomada de {ref ? ref.nombre : 'el método base'}</p>{ref && <p className="mt-0.5 text-ink-3">{numerosRef(ref)}</p>}<p className="mt-1 max-w-prose">{g.plan.formula}</p></div>
          </div>
          <details className="text-xs text-ink-2"><summary className="cursor-pointer text-ink-3">Historia</summary><dl className="mt-2 grid gap-2 sm:grid-cols-2">{([['Qué quiere', h.quiere], ['Qué se lo impide', h.problema], ['Cómo lo guía la marca', h.guia], ['Plan', h.plan], ['Qué gana', h.gana], ['Qué pierde si no hace nada', h.pierde]] as const).map(([t, v]) => <div key={t}><dt className="text-ink-4">{t}</dt><dd>{v}</dd></div>)}</dl></details>
          <CopyButton text={copiarGuionMotor(g, lote)} label="Copiar guion" />
        </div>
      )}
      {g.estado === 'error' && <p className="border-t border-line p-4 text-xs text-danger">{g.error}</p>}
    </details>
  );
}

function Detalle({ brandId, id, onVolver }: { brandId: string; id: string; onVolver: () => void }) {
  const { data, error, cargando, recargar } = useCarga<{ lote: Lote; guiones: Guion[]; resultados: Record<string, Resultado> }>(`/api/motor?brand=${brandId}&id=${id}`);
  const [paso, setPaso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const volver = <button onClick={onVolver} className="inline-flex items-center gap-1 text-sm text-accent"><ArrowLeft className="h-4 w-4" />Hacer otro lote</button>;
  if (cargando) return <Cargando />;
  if (error || !data) return <div className="space-y-4">{volver}<Aviso>{error ?? 'No pude abrir el lote.'}</Aviso></div>;
  const { lote, guiones, resultados } = data, listos = guiones.filter((g) => g.estado === 'lista'), faltan = guiones.filter((g) => g.estado !== 'lista' || !g.notas).length;
  const seguir = async () => { setAviso(null); setPaso('Escribiendo'); setAviso(await avanzarTodo(brandId, id, lote.total, (n) => setPaso(`Escribiendo y calificando: ${n} de ${lote.total}`))); await recargar(); setPaso(null); };
  const borrar = async () => { if (!confirm('¿Borrar este lote con todos sus guiones?')) return; try { await pedir(`/api/motor?brand=${brandId}&id=${id}`, { method: 'DELETE' }); onVolver(); } catch (e) { setAviso(mensaje(e)); } };
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">{volver}<button className={SECUNDARIO} onClick={() => void borrar()}><Trash2 className="h-3.5 w-3.5" />Borrar</button></div>
      {aviso && <Aviso onClose={() => setAviso(null)}>{aviso}</Aviso>}
      {lote.nota && <Aviso tono="warn">{lote.nota}</Aviso>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="max-w-prose text-base font-semibold text-ink">{lote.pedido.tema || `${lote.total} guiones de ${lote.marca}`}</h1><p className="mt-1 text-xs text-ink-3">{lote.pedido.objetivo === 'anuncio' ? 'Anuncio' : 'Orgánico'} · {cierreDe(lote.pedido.cierre)?.nombre} · Tanda {lote.tanda} · {fecha(lote.creado)}</p></div>
        <span className="flex flex-wrap items-center gap-2">
          {paso ? <span role="status" className="flex items-center gap-2 text-xs text-ink-2"><Loader2 className="h-3.5 w-3.5 animate-spin" />{paso}</span> : faltan > 0 && <button className={PRIMARIO} onClick={() => void seguir()}>Terminar {faltan === 1 ? 'el que falta' : `los ${faltan} que faltan`}</button>}
          {listos.length > 1 && <CopyButton text={listos.map((g) => copiarGuionMotor(g, lote)).join('\n\n---\n\n')} label={`Copiar los ${listos.length}`} />}
        </span>
      </div>
      <div className="space-y-2">{guiones.map((g) => <Tarjeta key={g.id} g={g} lote={lote} r={resultados[g.id]} />)}</div>
      <Panel titulo="Referencias de este lote"><Referencias refs={lote.referencias} evitar={lote.evitar} /></Panel>
    </div>
  );
}

function Contenido() {
  const q = useSearchParams(), router = useRouter(), id = q.get('id');
  const { me, activeBrand, activeBrandId, setActiveBrandId } = useMe();
  const lotes = useCarga<{ lotes: Lote[] }>(activeBrandId && !id ? `/api/motor?brand=${activeBrandId}` : null);
  return (
    <main className="min-h-screen flex-1">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={(b) => { setActiveBrandId(b); router.push('/guiones'); }} />
      <section className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6">
        {!activeBrandId ? <Cargando /> : id ? <Detalle key={id} brandId={activeBrandId} id={id} onVolver={() => router.push('/guiones')} /> : (
          <div className="space-y-5">
            <div><h1 className="font-[family-name:var(--font-serif)] text-lg font-bold tracking-tight">Guiones</h1><p className="mt-1 max-w-prose text-sm text-ink-3">Guiones por segundos con la estructura de lo que ya te ganó dinero. Lo que saca menos de {MINIMA} se reescribe antes de que lo veas.</p></div>
            <Nuevo key={activeBrandId} brandId={activeBrandId} marca={activeBrand?.name ?? ''} onLote={(x) => router.push(`/guiones?id=${x}`)} />
            {lotes.error && <Aviso>{lotes.error}</Aviso>}
            {(lotes.data?.lotes.length ?? 0) > 0 && <Panel titulo="Lotes anteriores"><ul className="divide-y divide-line">{lotes.data!.lotes.map((l) => <li key={l.id}><button onClick={() => router.push(`/guiones?id=${l.id}`)} className="flex w-full items-baseline justify-between gap-4 py-2.5 text-left hover:text-accent"><span className="min-w-0 truncate text-sm text-ink">{l.pedido.tema || `${l.total} guiones`}</span><span className="shrink-0 text-xs text-ink-4">{l.total} guiones · Tanda {l.tanda} · {fecha(l.creado)}</span></button></li>)}</ul></Panel>}
          </div>
        )}
      </section>
    </main>
  );
}
export default function GuionesPage() { return <Suspense fallback={null}><Contenido /></Suspense>; }
