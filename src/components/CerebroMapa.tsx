'use client';
// Cerebro → Mapa. A qué avatar le habló cada anuncio y en qué etapa de
// conciencia, con el dinero que gastó y lo que devolvió.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2, MapPinned } from 'lucide-react';
import { Aviso, Cargando, n0, Panel, pedir, PRIMARIO, SECUNDARIO, Segmento, useCarga, Vacio } from './cerebro-ui';
import { CONCIENCIA } from '@/lib/cerebro/guion-tipos';

interface Anuncio { creative_id: string; nombre: string; gasto: number; ingreso: number; persona_id: string | null; conciencia: string; mensaje: string; si_no_hay: string; seguridad: string }
interface Datos { anuncios: Anuncio[]; sinMapa: number; gastoTotal: number; personas: { id: string; name: string }[]; objetivo: number; equilibrio: number }
const ETAPAS = Object.keys(CONCIENCIA);

export default function CerebroMapa({ brandId }: { brandId: string | null }) {
  const [dias, setDias] = useState<'30' | '90' | 'todo'>('90');
  const { data, error, cargando, recargar } = useCarga<Datos>(brandId ? `/api/cerebro/mapa?brand=${brandId}&dias=${dias}` : null);
  const [sel, setSel] = useState<{ p: string; e: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ tono: 'ok' | 'danger'; t: string } | null>(null);

  const t = useMemo(() => {
    const m = new Map<string, { g: number; i: number; n: number }>();
    const mete = (k: string, a: Anuncio) => { const c = m.get(k) ?? { g: 0, i: 0, n: 0 }; c.g += a.gasto; c.i += a.ingreso; c.n++; m.set(k, c); };
    for (const a of data?.anuncios ?? []) { const p = a.persona_id ?? 'ninguno'; mete(`${p}|${a.conciencia}`, a); mete(`${p}|`, a); mete(`|${a.conciencia}`, a); }
    return m;
  }, [data]);

  if (!brandId) return <Vacio>Elige una marca para ver su mapa.</Vacio>;
  if (cargando) return <Cargando />;
  if (error || !data) return <Aviso>{error ?? 'No pude cargar el mapa.'}</Aviso>;

  const visto = data.anuncios.reduce((s, a) => s + a.gasto, 0);
  const filas = [...data.personas.map((p) => ({ id: p.id, nombre: p.name.split('—')[0].trim(), que: p.name.split('—')[1]?.trim() ?? '' })), { id: 'ninguno', nombre: 'Ningún avatar', que: 'Le hablan a alguien que no tienes' }]
    .sort((a, b) => (t.get(`${b.id}|`)?.g ?? 0) - (t.get(`${a.id}|`)?.g ?? 0));
  const tono = (c: { g: number; i: number }) => { const r = c.i / c.g; return r >= data.objetivo ? 'text-ok' : r < data.equilibrio ? 'text-danger' : 'text-ink-2'; };
  const lista = data.anuncios.filter((a) => !sel || ((a.persona_id ?? 'ninguno') === sel.p && (!sel.e || a.conciencia === sel.e))).slice(0, 25);

  const clasificar = async () => {
    setOcupado(true); setMsg(null);
    try { const r = await pedir<{ hechos: number; faltan: number }>('/api/cerebro/mapa', { method: 'POST', body: { brandId } }); await recargar(); setMsg({ tono: 'ok', t: `${r.hechos} anuncios clasificados.${r.faltan ? ` Faltan ${r.faltan}: dale otra vez.` : ''}` }); }
    catch (e) { setMsg({ tono: 'danger', t: e instanceof Error ? e.message : 'Error' }); } finally { setOcupado(false); }
  };

  return (
    <div className="space-y-5">
      <Panel titulo="A quién le has hablado" pista={`Gasto y ROAS por avatar y por lo que la persona ya sabe. Cubre ${data.gastoTotal > 0 ? Math.round((100 * visto) / data.gastoTotal) : 0}% del gasto del periodo. Toca una casilla para ver sus anuncios.`}
        accion={<div className="flex flex-wrap gap-2"><Segmento etiqueta="Periodo" valor={dias} onChange={setDias} opciones={[{ id: '30', label: '30 días' }, { id: '90', label: '90 días' }, { id: 'todo', label: 'Siempre' }]} />
          {data.sinMapa > 0 && <button className={PRIMARIO} disabled={ocupado} onClick={() => void clasificar()}>{ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPinned className="h-3.5 w-3.5" />}{ocupado ? 'Clasificando, hasta 4 min' : `Clasificar ${data.sinMapa}`}</button>}</div>}>
        {msg && <div className="mb-3"><Aviso tono={msg.tono} onClose={() => setMsg(null)}>{msg.t}</Aviso></div>}
        {!data.anuncios.length ? <Vacio>Todavía no hay anuncios clasificados en este periodo.</Vacio> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] table-fixed text-xs">
              <thead><tr className="text-left text-[11px] text-ink-4"><th className="w-44 py-2 pr-3 font-normal">Avatar</th>{ETAPAS.map((e) => <th key={e} className="px-2 py-2 text-right align-bottom font-normal">{CONCIENCIA[e]}</th>)}<th className="px-2 py-2 text-right align-bottom font-normal">Total</th></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id} className="border-t border-line align-top">
                    <th scope="row" className="py-2.5 pr-3 text-left font-medium text-ink">{f.nombre}<span className="line-clamp-2 text-[11px] font-normal text-ink-4">{f.que}</span></th>
                    {[...ETAPAS, ''].map((e) => { const c = t.get(`${f.id}|${e}`); const on = sel?.p === f.id && sel.e === e; return (
                      <td key={e} className="p-1 text-right">{c ? <button aria-pressed={on} onClick={() => setSel(on ? null : { p: f.id, e })} className={`w-full rounded-md px-1.5 py-1.5 text-right font-mono tabular-nums ${on ? 'bg-accent-soft' : 'hover:bg-surface-2'}`}><span className="block text-ink">${n0(c.g)}</span><span className={tono(c)}>{(c.i / c.g).toFixed(2)}</span><span className="text-ink-4"> · {c.n}</span></button> : <span className="block px-1.5 py-1.5 text-ink-4">—</span>}</td>); })}
                  </tr>))}
                <tr className="border-t border-line-strong"><th scope="row" className="py-2.5 pr-3 text-left font-medium text-ink">Total</th>{ETAPAS.map((e) => { const c = t.get(`|${e}`); return <td key={e} className="px-2.5 py-2.5 text-right font-mono tabular-nums">{c ? <><span className="block text-ink">${n0(c.g)}</span><span className={tono(c)}>{(c.i / c.g).toFixed(2)}</span></> : '—'}</td>; })}<td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-ink">${n0(visto)}</td></tr>
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-ink-4">Cada casilla: gasto, ROAS y número de anuncios. El ROAS de las etapas más avanzadas suele verse mejor porque incluye gente que ya iba a comprar.</p>
          </div>
        )}
      </Panel>
      {lista.length > 0 && (
        <Panel titulo={sel ? 'Anuncios de esa casilla' : 'Qué dijo cada anuncio'} accion={sel ? <button className={SECUNDARIO} onClick={() => setSel(null)}>Ver todos</button> : undefined}>
          <ul className="divide-y divide-line">{lista.map((a) => (
            <li key={a.creative_id} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-3 sm:flex-nowrap">
              <div className="min-w-0 flex-1"><p className="break-words text-sm text-ink">{a.mensaje}</p><p className="mt-0.5 break-words text-[11px] text-ink-4">{a.nombre} · {filas.find((f) => f.id === (a.persona_id ?? 'ninguno'))?.nombre}{!a.persona_id && a.si_no_hay ? `: ${a.si_no_hay}` : ''} · {CONCIENCIA[a.conciencia]}{a.seguridad === 'baja' ? ' · revisar, la IA no está segura' : ''}</p></div>
              <p className="shrink-0 font-mono text-xs tabular-nums text-ink-3">${n0(a.gasto)} · <span className={tono({ g: a.gasto, i: a.ingreso })}>{(a.ingreso / a.gasto).toFixed(2)}</span></p>
              <Link href={`/skills?skill=iterar-winner&anuncio=${a.creative_id}`} className="shrink-0 text-xs text-accent">Iterar</Link>
            </li>))}</ul>
        </Panel>
      )}
    </div>
  );
}
