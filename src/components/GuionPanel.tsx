'use client';
// Guiones completos de un anuncio: se escriben, se archivan y se copian para
// Claude, para Maxfusion o para un creador.
import { useState } from 'react';
import Link from 'next/link';
import { Loader2, PenLine, Trash2 } from 'lucide-react';
import CopyButton from './CopyButton';
import { Aviso, CAMPO, fecha, pedir, PRIMARIO, Segmento } from './cerebro-ui';
import { CONCIENCIA, copiarGuion, MODOS, palabras, vozDe, type Destino, type Guion, type Modo } from '@/lib/cerebro/guion-tipos';

const DESTINOS: { id: Destino; label: string }[] = [{ id: 'claude', label: 'Copiar para Claude' }, { id: 'maxfusion', label: 'Copiar para Maxfusion' }, { id: 'creador', label: 'Copiar para creador' }];

function Lista({ t, xs }: { t: string; xs: string[] }) {
  return xs?.length ? <div><h5 className="text-xs font-semibold text-ink">{t}</h5><ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-2">{xs.map((x) => <li key={x}>{x}</li>)}</ul></div> : null;
}

export function GuionVista({ g, creativeId }: { g: Guion; creativeId: string }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap gap-2">{DESTINOS.map((d) => <CopyButton key={d.id} text={copiarGuion(g, d.id)} label={d.id === 'creador' && g.tipo === 'estatico' ? 'Copiar para diseñador' : d.label} className="!bg-surface !text-accent" />)}{g.tipo === 'video' && <Link href={`/tareas?de=${creativeId}&guion=${g.id}`} className={PRIMARIO}>Mandar a mi editor</Link>}</div>
      <div>
        <p className="text-ink">{g.idea_central}</p>
        <p className="mt-1 text-xs text-ink-3">{g.avatar} · {CONCIENCIA[g.conciencia] ?? g.conciencia}{g.tipo === 'video' ? ` · ${g.duracion_s} s · ${palabras(vozDe(g))} palabras` : ` · ${g.formato}`}</p>
      </div>
      {g.tipo === 'video' ? (
        <>
          <ol className="divide-y divide-line">
            {g.tomas.map((t, i) => (
              <li key={i} className="grid gap-x-5 gap-y-1.5 py-3 md:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)]">
                <div><p className="font-mono text-xs tabular-nums text-ink">{t.tiempo}</p><p className="text-[11px] text-ink-4">{t.funcion}</p></div>
                <div className="min-w-0">
                  <p className="break-words font-medium leading-relaxed text-ink">{t.se_dice ? `“${t.se_dice}”` : <span className="font-normal text-ink-4">Sin voz</span>}</p>
                  {t.texto_pantalla && <p className="mt-1 break-words text-xs text-accent">En pantalla: {t.texto_pantalla}</p>}
                </div>
                <p className="min-w-0 break-words text-xs leading-relaxed text-ink-3">{t.se_ve}</p>
              </li>
            ))}
          </ol>
          <div><h5 className="text-xs font-semibold text-ink">Otros 3 inicios</h5>
            <ul className="mt-1.5 space-y-2">{g.hooks_alternos.map((h) => <li key={h.se_dice} className="text-xs text-ink-3"><span className="block text-sm text-ink">“{h.se_dice}”</span>{h.se_ve}</li>)}</ul></div>
        </>
      ) : (
        <>
          <dl className="divide-y divide-line">{g.textos.map((t, i) => <div key={i} className="grid gap-1 py-2 sm:grid-cols-[8rem_minmax(0,1fr)]"><dt className="text-xs text-ink-4">{t.lugar}</dt><dd className="break-words text-ink">{t.texto}</dd></div>)}</dl>
          <p className="text-xs leading-relaxed text-ink-2">{g.composicion}</p>
          <div><h5 className="text-xs font-semibold text-ink">Variantes</h5><ul className="mt-1.5 space-y-2">{g.variantes.map((v) => <li key={v.titular} className="text-xs text-ink-3"><span className="block text-sm text-ink">“{v.titular}”</span>{v.cambio}</li>)}</ul></div>
        </>
      )}
      <div className="grid gap-4 md:grid-cols-2"><Lista t="Necesitas" xs={g.necesitas} /><Lista t="Cuidado" xs={g.cuidado} /></div>
      <p className="text-xs text-ink-4">Conserva: {g.que_conserva} Cambia: {g.que_cambia}</p>
    </div>
  );
}

export default function GuionPanel({ brandId, creativeId, guiones: iniciales, personas, modoInicial = 'adaptar', modos = ['adaptar', 'avatar', 'conciencia'], abrir = false, personaInicial = '' }: {
  brandId: string; creativeId: string; guiones: Guion[]; personas: { id: string; name: string }[]; modoInicial?: Modo; modos?: Modo[]; abrir?: boolean; personaInicial?: string;
}) {
  const [guiones, setGuiones] = useState(iniciales);
  const [sel, setSel] = useState<string | null>(iniciales[0]?.id ?? null);
  const [form, setForm] = useState(abrir || iniciales.length === 0);
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [personaId, setPersonaId] = useState(personaInicial);
  const [conciencia, setConciencia] = useState('');
  const [nota, setNota] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const g = guiones.find((x) => x.id === sel) ?? guiones[0];

  const escribir = async () => {
    setOcupado(true); setError(null);
    try {
      const r = await pedir<{ guion: Guion; guiones: Guion[] }>('/api/cerebro/guion', { method: 'POST', body: { brandId, creativeId, modo, personaId, conciencia, nota } });
      setGuiones(r.guiones); setSel(r.guion.id); setForm(false); setNota('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setOcupado(false); }
  };
  const quitar = async (id: string) => {
    if (!confirm('¿Borrar este guion?')) return;
    try { const r = await pedir<{ guiones: Guion[] }>(`/api/cerebro/guion?brand=${brandId}&creative=${creativeId}&id=${id}`, { method: 'DELETE' }); setGuiones(r.guiones); setSel(r.guiones[0]?.id ?? null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Error'); }
  };
  const faltaAvatar = modo === 'avatar' && !personaId, faltaEtapa = modo === 'conciencia' && !conciencia;

  return (
    <div className="space-y-4">
      {guiones.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${CAMPO} sm:max-w-sm`} aria-label="Guiones guardados" value={g?.id} onChange={(e) => setSel(e.target.value)}>{guiones.map((x) => <option key={x.id} value={x.id}>{x.titulo} · {MODOS[x.modo]?.nombre} · {fecha(x.fecha)}</option>)}</select>
          <button className="inline-flex items-center gap-1 px-2 py-2 text-xs text-accent" aria-expanded={form} onClick={() => setForm((v) => !v)}><PenLine className="h-3.5 w-3.5" />Escribir otro</button>
          {g && <button className="rounded p-2 text-ink-4 hover:text-danger" aria-label="Borrar este guion" onClick={() => void quitar(g.id)}><Trash2 className="h-4 w-4" /></button>}
        </div>
      )}
      {form && (
        <div className="space-y-2 rounded-lg bg-inset p-3">
          <Segmento etiqueta="Qué hacer" valor={modo} onChange={setModo} opciones={modos.map((m) => ({ id: m, label: MODOS[m].nombre }))} />
          <p className="text-xs text-ink-3">{MODOS[modo].que}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <select className={CAMPO} aria-label="Avatar" value={personaId} onChange={(e) => setPersonaId(e.target.value)}><option value="">{modo === 'avatar' ? 'Elige el avatar' : modo === 'iterar' ? 'El mismo avatar' : 'El avatar que mejor le quede'}</option>{personas.map((p) => <option key={p.id} value={p.id}>{p.name.split('—')[0].trim()}</option>)}</select>
            <select className={CAMPO} aria-label="Etapa de conciencia" value={conciencia} onChange={(e) => setConciencia(e.target.value)}><option value="">{modo === 'conciencia' ? 'Elige la etapa' : 'La misma etapa'}</option>{Object.entries(CONCIENCIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          <input className={CAMPO} aria-label="Indicación" placeholder="Indicación (opcional): más corto, con Óscar, sin oferta…" value={nota} onChange={(e) => setNota(e.target.value)} />
          <button className={PRIMARIO} disabled={ocupado || faltaAvatar || faltaEtapa} onClick={() => void escribir()}>{ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PenLine className="h-3.5 w-3.5" />}{ocupado ? 'Escribiendo, de 1 a 2 min' : 'Escribir guion completo'}</button>
        </div>
      )}
      {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
      {g && <GuionVista g={g} creativeId={creativeId} />}
    </div>
  );
}
