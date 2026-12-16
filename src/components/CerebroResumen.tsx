'use client';
// =============================================================================
// Cerebro → Resumen. La pantalla para decidir: qué tan al día está el cerebro,
// qué copiar, qué evitar, qué dice la gente y qué espera tu visto bueno.
// =============================================================================
import { useState } from 'react';
import { Check, Loader2, RefreshCw, X } from 'lucide-react';
import { Aviso, Cargando, fecha, n0, Panel, pedir, PRIMARIO, SECUNDARIO, useCarga, Vacio } from './cerebro-ui';
import CerebroVoz, { type LecturaGuardada } from './CerebroVoz';

interface Aprendizaje { id: string; text: string; evidence: string | null; status: string | null }
interface PorAprobar { tipo: 'persona' | 'angle'; id: string; nombre: string | null; detalle: string | null; evidencia: string | null }
interface Datos {
  estado: {
    coberturaPct: number | null; topAnalizados: number; topTotal: number; enCola: number; porLeer: number; ultimoAnalisis: string | null; porDia: number;
    conteos: Record<string, number>; objetivo: number; equilibrio: number; ficha: { campos: number; de: number; fecha: number | null } | null;
  };
  funciona: Aprendizaje[]; evitar: Aprendizaje[]; voz: LecturaGuardada[]; porAprobar: PorAprobar[];
}
interface Trabajo { copias: number; analizados: number; fallaron: number; leidos: number; faltan: number; avisos: string[] }

function Lecciones({ items, vacio, onVoto }: { items: Aprendizaje[]; vacio: string; onVoto: (id: string, a: 'confirmar' | 'descartar') => void }) {
  if (!items.length) return <Vacio>{vacio}</Vacio>;
  return (
    <ul className="divide-y divide-line">
      {items.map((l) => (
        <li key={l.id} className="flex gap-3 py-2.5 text-sm">
          <div className="min-w-0 flex-1">
            <p className="break-words leading-relaxed text-ink">{l.text}</p>
            {l.evidence && <p className="mt-0.5 break-words text-[11px] text-ink-4">{l.evidence}</p>}
          </div>
          <div className="flex shrink-0 items-start gap-1">
            {l.status === 'confirmed'
              ? <span className="rounded bg-ok-soft px-1.5 py-0.5 text-[10px] text-ok">Confirmado</span>
              : <button onClick={() => onVoto(l.id, 'confirmar')} title="Confirmar" aria-label="Confirmar aprendizaje" className="rounded p-1.5 text-ink-4 hover:bg-ok-soft hover:text-ok"><Check className="h-3.5 w-3.5" /></button>}
            <button onClick={() => onVoto(l.id, 'descartar')} title="Descartar" aria-label="Descartar aprendizaje" className="rounded p-1.5 text-ink-4 hover:bg-danger-soft hover:text-danger"><X className="h-3.5 w-3.5" /></button>
          </div>
        </li>
      ))}
    </ul>
  );
}

const Dato = ({ valor, etiqueta, tono }: { valor: string; etiqueta: string; tono?: 'warn' | 'ok' }) => (
  <div className="min-w-0">
    <p className={`font-mono text-2xl tabular-nums ${tono === 'warn' ? 'text-warn' : tono === 'ok' ? 'text-ok' : 'text-ink'}`}>{valor}</p>
    <p className="mt-0.5 text-xs leading-snug text-ink-3">{etiqueta}</p>
  </div>
);

export default function CerebroResumen({ brandId, onTab }: { brandId: string | null; onTab: (tab: string) => void }) {
  const { data, error, cargando, recargar } = useCarga<Datos>(brandId ? `/api/cerebro/resumen?brand=${brandId}` : null);
  const [corriendo, setCorriendo] = useState(false);
  const [msg, setMsg] = useState<{ tono: 'ok' | 'warn' | 'danger'; texto: string } | null>(null);

  if (!brandId) return <Vacio>Elige una marca para ver su cerebro.</Vacio>;
  if (cargando) return <Cargando />;
  if (error || !data) return <Aviso>{error ?? 'No pude cargar el resumen.'}</Aviso>;
  const e = data.estado;

  const accion = async (f: () => Promise<unknown>) => { try { await f(); await recargar(); } catch (x) { setMsg({ tono: 'danger', texto: x instanceof Error ? x.message : 'Error' }); } };
  const votar = (id: string, a: 'confirmar' | 'descartar') => void accion(() => pedir('/api/cerebro/resumen', { method: 'PATCH', body: { brandId, id, accion: a } }));
  const revisar = (p: PorAprobar, action: 'accept' | 'reject') => void accion(() => pedir('/api/strategy/review', { method: 'POST', body: { type: p.tipo, id: p.id, action } }));
  const poner = async () => {
    setCorriendo(true); setMsg(null);
    try {
      const t = await pedir<Trabajo>('/api/cerebro/worker/run', { method: 'POST', body: { brandId } });
      const partes = [t.copias && `${t.copias} copias enlazadas`, t.analizados && `${t.analizados} anuncios analizados`, t.leidos && `${t.leidos} leídos`, t.fallaron && `${t.fallaron} fallaron`].filter(Boolean).join(', ');
      setMsg({ tono: t.avisos.length ? 'warn' : 'ok', texto: `${partes || 'No había nada nuevo'}.${t.faltan ? ` Quedan ${t.faltan}: vuelve a correrlo o espera a mañana.` : ''}${t.avisos.length ? ` ${t.avisos.join(' ')}` : ''}` });
      await recargar();
    } catch (x) { setMsg({ tono: 'danger', texto: x instanceof Error ? x.message : 'Error' }); } finally { setCorriendo(false); }
  };

  return (
    <div className="space-y-5">
      <Panel titulo="Qué tan al día está" pista={`Cada día analiza hasta ${e.porDia} de los anuncios que más gastaron en 30 días. Ganador es ROAS de ${e.objetivo} o más; perdedor, menos de ${e.equilibrio}.`}
        accion={<button onClick={() => void poner()} disabled={corriendo} className={PRIMARIO}>{corriendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}{corriendo ? 'Trabajando, hasta 5 min' : 'Poner al día ahora'}</button>}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
          <Dato valor={e.coberturaPct == null ? '—' : `${e.coberturaPct}%`} etiqueta="del gasto de 30 días está analizado" tono={e.coberturaPct != null && e.coberturaPct < 70 ? 'warn' : 'ok'} />
          <Dato valor={`${e.topAnalizados} de ${e.topTotal}`} etiqueta="anuncios con más gasto, analizados" />
          <Dato valor={n0(e.enCola)} etiqueta={`en cola${e.porLeer ? `, y ${e.porLeer} análisis sin leer` : ''}`} tono={e.enCola ? 'warn' : undefined} />
          <Dato valor={`${e.conteos.ganador ?? 0} / ${e.conteos.perdedor ?? 0}`} etiqueta="creativos ganadores / perdedores" />
        </div>
        <p className="mt-4 text-[11px] text-ink-4">
          Último análisis: {fecha(e.ultimoAnalisis)}. {e.ficha ? `Ficha de marca: ${e.ficha.campos} de ${e.ficha.de} apartados llenos, del ${fecha(e.ficha.fecha)}.` : 'Esta marca no tiene ficha en el Estudio: el cerebro trabaja sin contexto de marca.'}
        </p>
        {msg && <div className="mt-3"><Aviso tono={msg.tono} onClose={() => setMsg(null)}>{msg.texto}</Aviso></div>}
      </Panel>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel titulo="Repetir" pista="Salió de anuncios que llegaron al objetivo con gasto real."><Lecciones items={data.funciona} onVoto={votar} vacio="Todavía no hay ganadores leídos. Pon al día el cerebro." /></Panel>
        <Panel titulo="Evitar" pista="Salió de anuncios que gastaron y perdieron dinero."><Lecciones items={data.evitar} onVoto={votar} vacio="Todavía no hay perdedores leídos. Pon al día el cerebro." /></Panel>
      </div>

      <Panel titulo="Qué dice la gente" accion={<button className={SECUNDARIO} onClick={() => onTab('organico')}>Ver orgánico</button>}>
        {data.voz[0] ? <CerebroVoz lectura={data.voz[0]} corta /> : <Vacio>Agrega tus cuentas en Orgánico y el cerebro lee los comentarios por ti.</Vacio>}
      </Panel>

      {data.porAprobar.length > 0 && (
        <Panel titulo={`Por aprobar (${data.porAprobar.length})`} pista="Avatares y ángulos que propuso la IA. No entran al chat ni a los guiones hasta que los aceptes.">
          <ul className="divide-y divide-line">
            {data.porAprobar.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start gap-3 py-3 text-sm sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium text-ink">{p.nombre}</p>
                  {p.detalle && <p className="mt-0.5 line-clamp-2 break-words text-xs text-ink-3">{p.detalle}</p>}
                  <p className="mt-0.5 line-clamp-2 break-words text-[11px] text-ink-4">{p.tipo === 'persona' ? 'Avatar' : 'Ángulo'} · sale de: {p.evidencia ?? 'sin evidencia'}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button className={SECUNDARIO} onClick={() => revisar(p, 'accept')}><Check className="h-3.5 w-3.5" />Aceptar</button>
                  <button className={SECUNDARIO} onClick={() => revisar(p, 'reject')}><X className="h-3.5 w-3.5" />Rechazar</button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
