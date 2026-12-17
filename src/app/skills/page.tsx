'use client';
// =============================================================================
// /skills — skills listas para pegar en Claude, con la marca y el cerebro ya
// puestos. Las que la app sabe hacer sola también se hacen aquí mismo.
// =============================================================================
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Download, Plus, Trash2 } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import CopyButton from '@/components/CopyButton';
import GuionPanel from '@/components/GuionPanel';
import VistaPrevia from '@/components/VistaPrevia';
import { Aviso, CAMPO, Cargando, n0, Panel, pedir, PRIMARIO, SECUNDARIO, useCarga, Vacio } from '@/components/cerebro-ui';
import { archivoSkill, armarCopia, aSlug, CATALOGO, type Contexto, type Skill } from '@/lib/skills/catalogo';
import type { Guion } from '@/lib/cerebro/guion-tipos';
import { esFeelInk } from '@/lib/previa/tipos';
import { useMe } from '@/lib/use-me';

interface Mia { id: string; nombre: string; cuando: string; texto: string }
interface Fuente { id: string; nombre: string; formato: 'video' | 'imagen'; tipo: 'nuestro' | 'referencia'; veredicto: string | null; gasto: number | null; roas: number | null }
interface Datos { mias: Mia[]; fuentes: Fuente[]; personas: { id: string; name: string }[] }

function Detalle({ s, mia, brandId, marca, data, anuncioInicial, onCambio }: { s: Skill; mia: boolean; brandId: string; marca: string; data: Datos; anuncioInicial: string; onCambio: () => Promise<void> }) {
  const sirven = data.fuentes.filter((f) => (!s.formato || f.formato === s.formato) && (!s.anuncio || s.anuncio === 'cualquiera' || f.tipo === s.anuncio));
  const [anuncio, setAnuncio] = useState(() => (sirven.some((f) => f.id === anuncioInicial) ? anuncioInicial : ''));
  const [persona, setPersona] = useState('');
  const [borrado, setBorrado] = useState<string | null>(null);
  const ctx = useCarga<Contexto>(`/api/skills/contexto?brand=${brandId}${anuncio ? `&creative=${anuncio}` : ''}${persona ? `&persona=${persona}` : ''}`);
  const guiones = useCarga<{ guiones: Guion[] }>(s.aqui && anuncio ? `/api/cerebro/guion?brand=${brandId}&creative=${anuncio}` : null);
  const copia = armarCopia(s.texto, marca, ctx.data);

  const bajar = () => {
    const u = URL.createObjectURL(new Blob([archivoSkill(s)], { type: 'text/markdown' }));
    const a = document.createElement('a'); a.href = u; a.download = `${s.slug}.md`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  const quitar = async () => { if (!confirm(`¿Borrar "${s.nombre}"?`)) return; try { await pedir(`/api/skills?brand=${brandId}&id=${s.id}`, { method: 'DELETE' }); await onCambio(); } catch (e) { setBorrado(e instanceof Error ? e.message : 'Error'); } };

  return (
    <div className="min-w-0 space-y-5">
      <Panel titulo={s.nombre} pista={s.cuando} accion={mia ? <button className={SECUNDARIO} onClick={() => void quitar()}><Trash2 className="h-3.5 w-3.5" />Borrar</button> : undefined}>
        <div className="space-y-3">
          {borrado && <Aviso>{borrado}</Aviso>}
          {(s.anuncio || mia) && (
            <label className="block text-xs text-ink-3">Anuncio
              <select className={`${CAMPO} mt-1`} value={anuncio} onChange={(e) => setAnuncio(e.target.value)}>
                <option value="">{sirven.length ? (s.anuncio === 'referencia' ? 'Lo adjunto en Claude, o elige una referencia' : 'Elige un anuncio') : s.anuncio === 'referencia' ? `Sin referencias ${s.formato === 'imagen' ? 'de imagen' : 'de video'}: súbela en Cerebro o adjúntala en Claude` : 'No hay ganadores de este formato'}</option>
                {sirven.map((f) => <option key={f.id} value={f.id}>{f.tipo === 'referencia' ? 'Referencia' : f.veredicto === 'ganador' ? 'Ganador' : 'Medio'} · {f.nombre}{f.gasto ? ` · $${n0(f.gasto)} · ROAS ${f.roas ?? '—'}` : ''}</option>)}
              </select>
            </label>
          )}
          {(s.avatar || mia) && (
            <label className="block text-xs text-ink-3">Avatar
              <select className={`${CAMPO} mt-1`} value={persona} onChange={(e) => setPersona(e.target.value)}><option value="">El que mejor le quede</option>{data.personas.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
          )}
          {ctx.error && <Aviso>{ctx.error}</Aviso>}
          <div className="flex flex-wrap items-center gap-2">
            {ctx.cargando ? <span className={`${SECUNDARIO} opacity-60`}>Juntando lo que sabe el cerebro…</span> : <CopyButton text={copia} label={`Copiar con el cerebro de ${marca}`} className="!border-accent !bg-accent-soft !text-accent" />}
            <CopyButton text={s.texto} label="Copiar solo la skill" />
            <button className={SECUNDARIO} onClick={bajar}><Download className="h-3.5 w-3.5" />Bajar archivo</button>
          </div>
          <p className="text-[11px] text-ink-4">{ctx.data ? `Lleva la ficha de marca, qué funciona, qué evitar${ctx.data.avatar ? ', el avatar' : ''}${ctx.data.anuncio ? ' y el anuncio completo' : ''}: ${n0(copia.length)} caracteres.` : ''}</p>
        </div>
        <details className="mt-4 border-t border-line pt-3"><summary className="cursor-pointer text-xs text-accent">Leer la skill</summary><pre className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-ink-2">{s.texto}</pre></details>
      </Panel>
      <VistaPrevia key={`${brandId}${s.id}`} s={s} brandId={brandId} marca={marca} personas={data.personas.map((p) => p.name)} />
      {s.aqui && (
        <Panel titulo="O hazlo aquí" pista="Escribe la pieza completa con la misma información y la guarda junto al anuncio.">
          {!anuncio ? <Vacio>Elige arriba un anuncio.</Vacio> : guiones.cargando ? <Cargando /> : guiones.error ? <Aviso>{guiones.error}</Aviso> : (
            <GuionPanel key={`${s.id}${anuncio}${persona}`} brandId={brandId} creativeId={anuncio} guiones={guiones.data?.guiones ?? []} personas={data.personas} personaInicial={persona} modoInicial={s.aqui} modos={[...new Set([s.aqui, 'iterar', 'avatar', 'conciencia', 'ia'] as const)].filter((m) => m === s.aqui || (sirven.find((f) => f.id === anuncio)?.tipo === 'nuestro' ? true : m !== 'iterar')).filter((m) => m !== 'ia' || sirven.find((f) => f.id === anuncio)?.formato === 'video')} abrir />
          )}
        </Panel>
      )}
    </div>
  );
}

function Nueva({ brandId, onListo }: { brandId: string; onListo: (id: string) => Promise<void> }) {
  const [f, setF] = useState({ nombre: '', cuando: '', texto: '' });
  const [error, setError] = useState<string | null>(null);
  const guardar = async () => { try { const r = await pedir<{ id: string }>('/api/skills', { method: 'POST', body: { brandId, ...f } }); await onListo(r.id); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } };
  return (
    <Panel titulo="Guardar una skill" pista="Pega una skill tuya o una que encontraste. Queda disponible en todas tus marcas y se copia con el cerebro de la que tengas elegida.">
      <div className="space-y-2">
        <input className={CAMPO} aria-label="Nombre" placeholder="Nombre" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        <input className={CAMPO} aria-label="Cuándo usarla" placeholder="Cuándo usarla" value={f.cuando} onChange={(e) => setF({ ...f, cuando: e.target.value })} />
        <textarea className={`${CAMPO} font-mono text-xs`} rows={12} aria-label="Texto de la skill" placeholder="Pega aquí la skill completa" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
        {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
        <button className={PRIMARIO} disabled={!f.nombre.trim() || !f.texto.trim()} onClick={() => void guardar()}>Guardar skill</button>
      </div>
    </Panel>
  );
}

function Contenido() {
  const q = useSearchParams();
  const { me, activeBrand, activeBrandId, setActiveBrandId } = useMe();
  const { data, error, cargando, recargar } = useCarga<Datos>(activeBrandId ? `/api/skills?brand=${activeBrandId}` : null);
  const catalogo = CATALOGO.filter((x) => !x.soloFeelInk || esFeelInk(activeBrand?.name ?? ''));
  const [elegida, setSel] = useState(q.get('skill') ?? '');
  const sel = elegida === 'nueva' || catalogo.some((x) => x.id === elegida) || (data?.mias ?? []).some((x) => x.id === elegida) ? elegida : catalogo[0].id;
  const mias: Skill[] = useMemo(() => (data?.mias ?? []).map((m) => ({ ...m, slug: aSlug(m.nombre) })), [data]);
  const s = [...catalogo, ...mias].find((x) => x.id === sel);
  const boton = (x: Skill) => <button key={x.id} aria-pressed={sel === x.id} onClick={() => setSel(x.id)} className={`w-full rounded-lg px-3 py-2 text-left text-sm ${sel === x.id ? 'bg-accent-soft font-medium text-accent' : 'text-ink-2 hover:bg-surface-2'}`}>{x.nombre}</button>;

  return (
    <main className="min-h-screen flex-1">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={setActiveBrandId} />
      <section className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6">
        <h1 className="font-[family-name:var(--font-serif)] text-lg font-bold tracking-tight">Skills</h1>
        <p className="mb-5 mt-1 max-w-prose text-sm text-ink-3">Cópialas y pégalas en Claude: ya van con la ficha de tu marca y lo que el cerebro aprendió.</p>
        {!activeBrandId || cargando ? <Cargando /> : error || !data ? <Aviso>{error ?? 'No pude cargar las skills.'}</Aviso> : (
          <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <nav aria-label="Skills" className="space-y-0.5">
              {catalogo.map(boton)}
              {mias.length > 0 && <p className="px-3 pb-1 pt-4 text-xs text-ink-4">Mías</p>}
              {mias.map(boton)}
              <button onClick={() => setSel('nueva')} aria-pressed={sel === 'nueva'} className={`mt-3 flex w-full items-center gap-1.5 rounded-lg px-3 py-2 text-left text-sm ${sel === 'nueva' ? 'bg-accent-soft text-accent' : 'text-accent hover:bg-surface-2'}`}><Plus className="h-4 w-4" />Guardar una skill</button>
            </nav>
            {sel === 'nueva' ? <Nueva brandId={activeBrandId} onListo={async (id) => { await recargar(); setSel(id); }} />
              : s ? <Detalle key={`${activeBrandId}${s.id}`} s={s} mia={mias.some((m) => m.id === s.id)} brandId={activeBrandId} marca={activeBrand?.name ?? 'mi marca'} data={data} anuncioInicial={q.get('anuncio') ?? ''} onCambio={async () => { await recargar(); setSel(''); }} />
              : <Vacio>Elige una skill.</Vacio>}
          </div>
        )}
      </section>
    </main>
  );
}

export default function SkillsPage() { return <Suspense fallback={null}><Contenido /></Suspense>; }
