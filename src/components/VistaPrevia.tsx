'use client';
// Paso previo a generar: la plantilla del pedido, y de ahí el nombre de la pieza,
// el guion por segundos, el storyboard y el texto para Claude Code.
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import CopyButton from '@/components/CopyButton';
import { Aviso, CAMPO, Cargando, Panel, pedir, PRIMARIO, useCarga } from '@/components/cerebro-ui';
import Storyboard, { copiaGuion, Guion } from '@/components/Storyboard';
import { CONCIENCIAS, DATOS_FEEL_INK, esFeelInk, faltantes, FORMATOS, nombrePieza, PEDIDO_VACIO, promptClaudeCode, type Pedido, type Previa } from '@/lib/previa/tipos';
import type { Skill } from '@/lib/skills/catalogo';

interface Datos { previa: Previa | null; tanda: number }

function Formulario({ s, brandId, marca, personas, inicial }: { s: Skill; brandId: string; marca: string; personas: string[]; inicial: Datos }) {
  const piel = Boolean(s.piel);
  const [p, setP] = useState<Pedido>(() => inicial.previa?.pedido ?? { ...PEDIDO_VACIO, ...(piel ? DATOS_FEEL_INK : {}), tanda: inicial.tanda, formato: piel ? 'MECH' : s.formato === 'imagen' ? 'STATIC' : 'VIDEO' });
  const [previa, setPrevia] = useState<Previa | null>(inicial.previa);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = faltantes(p, piel);
  const cambio = previa && JSON.stringify(previa.pedido) !== JSON.stringify(p);

  const generar = async () => {
    setCargando(true); setError(null);
    try { const r = await pedir<{ previa: Previa; aviso: string | null }>('/api/skills/previa', { method: 'POST', body: { brandId, skillId: s.id, pedido: p } }); setPrevia(r.previa); setP(r.previa.pedido); if (r.aviso) setError(r.aviso); }
    catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setCargando(false); }
  };
  const campo = (k: keyof Pedido, etiqueta: string, ayuda = '', extra: { lista?: string; numero?: boolean; largo?: boolean } = {}) => (
    <label className={`block text-xs text-ink-3 ${extra.largo ? 'sm:col-span-2' : ''}`}>{etiqueta}
      {extra.largo ? <textarea rows={2} className={`${CAMPO} mt-1`} value={String(p[k])} placeholder={ayuda} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
        : <input className={`${CAMPO} mt-1`} type={extra.numero ? 'number' : 'text'} min={1} list={extra.lista} value={String(p[k])} placeholder={ayuda} onChange={(e) => setP({ ...p, [k]: extra.numero ? Number(e.target.value) : e.target.value })} />}
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {campo('angulo', 'Ángulo', 'PREVISUALIZA')}
        {campo('hook', 'Hook, en 1 o 2 palabras', 'Piel por dentro')}
        <label className="block text-xs text-ink-3">Conciencia<select className={`${CAMPO} mt-1`} value={p.conciencia} onChange={(e) => setP({ ...p, conciencia: e.target.value })}>{CONCIENCIAS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="block text-xs text-ink-3">Formato<select className={`${CAMPO} mt-1`} value={p.formato} onChange={(e) => setP({ ...p, formato: e.target.value })}>{FORMATOS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
        <div className="grid grid-cols-3 gap-3 sm:col-span-2">{campo('tanda', 'Tanda', '', { numero: true })}{campo('version', 'Versión', '', { numero: true })}{campo('duracion', 'Segundos', '', { numero: true })}</div>
        {campo('avatar', 'A quién le habla', 'Elige o escribe', { lista: `avatares-${s.id}` })}
        {campo('cta', 'CTA', 'Arma tu pack')}
        <datalist id={`avatares-${s.id}`}>{personas.map((x) => <option key={x} value={x} />)}</datalist>
        {campo('idea', 'Una sola idea', 'Qué se lleva quien lo ve', { largo: true })}
        {campo('beneficio', 'Beneficio', 'Opcional', { largo: true })}
        {!piel && campo('oferta', 'Oferta vigente', 'Tal como se puede decir hoy', { largo: true })}
        {piel && (
          <fieldset className="grid gap-3 rounded-lg border border-warn/30 bg-warn-soft p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-xs font-medium text-warn">Lo que hace en la piel: así lo escribiste, cámbialo si hace falta</legend>
            {campo('capa', 'Dónde queda', '', { largo: true })}
            {campo('dura', 'Cuánto dura', '', { largo: true })}
          </fieldset>
        )}
        {campo('notas', 'Notas', 'Opcional', { largo: true })}
      </div>

      <div className="space-y-2 border-t border-line pt-4">
        <p className="break-all font-mono text-sm font-medium text-ink">{nombrePieza(p)}</p>
        {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
        <div className="flex flex-wrap items-center gap-3">
          <button className={PRIMARIO} disabled={cargando || falta.length > 0} onClick={() => void generar()}>{cargando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{cargando ? 'Escribiendo y dibujando, 1 a 2 minutos' : previa ? 'Generar otra vez' : 'Generar vista previa'}</button>
          <span className="text-xs text-ink-4">{falta.length ? `Falta ${falta.join(', ')}.` : 'Usa la clave de Claude de la app: cerca de US$0.15 cada vez.'}</span>
        </div>
      </div>

      {previa && (
        <div className="space-y-4 border-t border-line pt-4">
          {cambio && <Aviso tono="warn">Cambiaste el pedido. Lo de abajo es de la versión anterior: vuelve a generar.</Aviso>}
          {previa.avisos.length > 0 && <Aviso tono="warn">{previa.avisos.map((a) => <p key={a}>{a}</p>)}</Aviso>}
          <p className="break-all font-mono text-sm font-medium text-ink">{previa.nombre}</p>
          <Storyboard previa={previa} piel={piel} />
          <Guion bloques={previa.bloques} />
          <div className="flex flex-wrap gap-2">
            <CopyButton text={promptClaudeCode({ slug: s.slug, marca, previa })} label="Copiar prompt para Claude Code" className="!border-accent !bg-accent-soft !text-accent" />
            <CopyButton text={copiaGuion(previa)} label="Copiar solo el guion" />
          </div>
        </div>
      )}
    </div>
  );
}

export default function VistaPrevia({ s, brandId, marca, personas }: { s: Skill; brandId: string; marca: string; personas: string[] }) {
  const { data, error, cargando } = useCarga<Datos>(`/api/skills/previa?brand=${brandId}&skill=${encodeURIComponent(s.id)}`);
  return (
    <Panel titulo="Vista previa" pista={`Llena el pedido y revisa nombre, guion y storyboard antes de producir${s.piel && esFeelInk(marca) ? ' en tu Mac' : ''}.`}>
      {cargando ? <Cargando /> : error || !data ? <Aviso>{error ?? 'No pude cargar la vista previa.'}</Aviso> : <Formulario s={s} brandId={brandId} marca={marca} personas={personas} inicial={data} />}
    </Panel>
  );
}
