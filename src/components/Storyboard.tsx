'use client';
// El storyboard en pantalla y para descargar. Va dentro de <img>: ahí un SVG no ejecuta nada.
import { Download } from 'lucide-react';
import { SECUNDARIO } from '@/components/cerebro-ui';
import { comoImagen, storyboardSvg } from '@/lib/previa/svg';
import { guionTexto, tramo, type Bloque, type Previa } from '@/lib/previa/tipos';

export function Guion({ bloques }: { bloques: Bloque[] }) {
  return (
    <ol className="divide-y divide-line rounded-lg border border-line">
      {bloques.map((b, i) => (
        <li key={i} className="grid gap-x-4 gap-y-1 px-3 py-2.5 text-xs sm:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,1fr)]">
          <span className="text-ink-3"><span className="block font-medium tabular-nums text-ink">{tramo(b)}</span>{b.funcion}</span>
          <span className="text-ink-2">{b.se_ve}</span>
          <span className="space-y-1 text-ink">{b.voz && <span className="block">“{b.voz}”</span>}{b.texto && <span className="block text-ink-3">En pantalla: <span className="font-medium text-ink">{b.texto}</span></span>}{!b.voz && !b.texto && <span className="text-ink-4">Sin voz ni texto</span>}</span>
        </li>
      ))}
    </ol>
  );
}

export default function Storyboard({ previa, piel }: { previa: Previa; piel: boolean }) {
  const svg = storyboardSvg(previa.cuadros, piel, previa.nombre);
  const bajar = () => {
    const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), a = document.createElement('a');
    a.href = u; a.download = `${previa.nombre}.svg`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  return (
    <figure className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-line">
        {/* eslint-disable-next-line @next/next/no-img-element -- es un SVG armado en el navegador, no hay nada que optimizar */}
        <img src={comoImagen(svg)} alt={`Storyboard de ${previa.nombre}: ${previa.cuadros.map((c) => `${c.titulo}, ${c.se_ve}`).join('. ')}`} className="block h-auto w-full min-w-[640px]" />
      </div>
      <button className={SECUNDARIO} onClick={bajar}><Download className="h-3.5 w-3.5" />Bajar storyboard</button>
    </figure>
  );
}
export const copiaGuion = (p: Previa) => `${p.nombre}\n\n${guionTexto(p.bloques)}`;
