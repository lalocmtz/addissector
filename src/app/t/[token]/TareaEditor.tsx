'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import TareaVista, { type Enviar } from '@/components/TareaVista';
import { Aviso, Cargando, pedir } from '@/components/cerebro-ui';
import type { TareaPublica } from '@/lib/tareas/tipos';

export default function TareaEditor({ token, lista }: { token: string; lista: string }) {
  const [tarea, setTarea] = useState<TareaPublica | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/t/${encodeURIComponent(token)}`;
  const cargar = useCallback(async () => { try { setTarea((await pedir<{ tarea: TareaPublica }>(url)).tarea); setError(null); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } }, [url]);
  useEffect(() => { void Promise.resolve().then(cargar); const f = () => void cargar(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [cargar]);
  const enviar: Enviar = async (pedido) => { const r = await pedir<{ tarea: TareaPublica; subida?: { path: string; token: string } }>(url, { method: 'PATCH', body: { pedido } }); setTarea(r.tarea); return r; };
  return <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-6 sm:px-6">{lista && <Link href={`/t/lista/${lista}`} className="mb-4 inline-flex items-center gap-1 text-sm text-accent"><ArrowLeft className="h-4 w-4" />Todos mis videos</Link>}{tarea ? <TareaVista tarea={tarea} quien="editor" enviar={enviar} /> : error ? <Aviso>{error}</Aviso> : <Cargando />}</main>;
}
