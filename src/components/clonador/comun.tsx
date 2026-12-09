'use client';

// Piezas compartidas del clonador: subida al bucket y editor de la ficha.

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { createBrowserClient } from '@/lib/supabase-browser';
import type { FichaProducto } from '@/lib/clonador/tipos';

export const INPUT = 'w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-4 focus:border-accent outline-none';

/** Sube un archivo directo del navegador al bucket con URL firmada. */
export async function subirArchivo(sb: SupabaseClient, file: File, kind: 'ref' | 'toma' | 'foto'): Promise<{ path: string; url: string }> {
  const r = await fetch('/api/clonador/upload-url', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, filename: file.name }),
  });
  const j = (await r.json().catch(() => ({}))) as { path?: string; token?: string; bucket?: string; url?: string; error?: string };
  if (!r.ok || !j.path || !j.token) throw new Error(j.error ?? 'No se pudo preparar la subida');
  const up = await sb.storage.from(j.bucket ?? 'creative-videos').uploadToSignedUrl(j.path, j.token, file, { contentType: file.type || undefined });
  if (up.error) throw new Error(up.error.message);
  return { path: j.path, url: j.url ?? '' };
}

const lineas = (s: string): string[] => s.split('\n').map((x) => x.trim()).filter(Boolean);

export function FichaEditor({ ficha, onChange }: { ficha: FichaProducto; onChange: (f: FichaProducto) => void }) {
  const [subiendo, setSubiendo] = useState(false);
  const [atributos, setAtributos] = useState((ficha.atributos ?? []).join('\n'));
  const [prohibido, setProhibido] = useState((ficha.prohibido ?? []).join('\n'));
  const set = (patch: Partial<FichaProducto>) => onChange({ ...ficha, ...patch });

  const subirFotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setSubiendo(true);
    try {
      const sb = createBrowserClient();
      const urls: string[] = [];
      for (const f of Array.from(files).slice(0, 3 - (ficha.fotos?.length ?? 0))) urls.push((await subirArchivo(sb, f, 'foto')).url);
      set({ fotos: [...(ficha.fotos ?? []), ...urls].slice(0, 3) });
    } finally {
      setSubiendo(false);
    }
  };

  const campo = (k: keyof FichaProducto, label: string, ph: string) => (
    <label className="space-y-1">
      <span className="text-[11px] font-semibold text-ink-2">{label}</span>
      <input className={INPUT} value={(ficha[k] as string | undefined) ?? ''} placeholder={ph} onChange={(e) => set({ [k]: e.target.value } as Partial<FichaProducto>)} />
    </label>
  );

  return (
    <div className="rounded-lg border border-line bg-canvas/40 p-3 space-y-3">
      <div>
        <p className="text-xs font-semibold">Ficha del producto</p>
        <p className="text-[11px] text-ink-3">Lo que no esté aquí, el video no lo puede decir. Es lo que evita infracciones.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {campo('nombre', 'Producto', 'Ej. Pistola de presión inalámbrica')}
        {campo('variante', 'Variante con stock', 'Ej. 1000 PSI, negra')}
        {campo('oferta', 'Oferta exacta (vacío = sin oferta)', 'Ej. Compra 4, paga solo 3')}
        {campo('envio', 'Envío (vacío = no mencionarlo)', 'Ej. Envío gratis')}
        {campo('cta', 'Cierre', 'Ej. Lo encuentras en el carrito naranja')}
        {campo('descripcionFisica', 'Cómo se ve el producto (para las tomas)', 'Ej. black cordless pressure washer gun with yellow trigger')}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-ink-2">Atributos que sí afirma la ficha (uno por línea)</span>
          <textarea className={`${INPUT} min-h-[88px]`} value={atributos}
            onChange={(e) => setAtributos(e.target.value)} onBlur={() => set({ atributos: lineas(atributos) })}
            placeholder={'Batería recargable\nIncluye 6 boquillas\nTanque de 2 litros'} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold text-ink-2">Prohibido decir (uno por línea)</span>
          <textarea className={`${INPUT} min-h-[88px]`} value={prohibido}
            onChange={(e) => setProhibido(e.target.value)} onBlur={() => set({ prohibido: lineas(prohibido) })}
            placeholder={'aislante\nno se quita con nada'} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={!!ficha.pruebaReal} onChange={(e) => set({ pruebaReal: e.target.checked })} />
          La prueba del producto va en toma real (marca propia)
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={ficha.vozIA !== false} onChange={(e) => set({ vozIA: e.target.checked })} />
          La voz es IA (sin primera persona)
        </label>
      </div>
      <div className="space-y-1">
        <span className="text-[11px] font-semibold text-ink-2">Fotos limpias del producto (hasta 3, sin textos ni logos)</span>
        <div className="flex flex-wrap items-center gap-2">
          {(ficha.fotos ?? []).map((u) => (
            <div key={u} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" className="h-16 w-16 rounded-md object-cover border border-line" />
              <button className="absolute -top-1.5 -right-1.5 rounded-full bg-surface border border-line p-0.5"
                onClick={() => set({ fotos: (ficha.fotos ?? []).filter((x) => x !== u) })}><X className="h-3 w-3" /></button>
            </div>
          ))}
          {(ficha.fotos?.length ?? 0) < 3 && (
            <label className="h-16 w-16 rounded-md border border-dashed border-line flex items-center justify-center cursor-pointer hover:border-accent">
              {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4 text-ink-3" />}
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => void subirFotos(e.target.files)} />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
