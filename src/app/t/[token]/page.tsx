// /t/<token> — lo que abre el editor. Sin menú ni cuenta.
import type { Metadata } from 'next';
import TareaEditor from './TareaEditor';
export const metadata: Metadata = { title: 'Tarea de edición', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ lista?: string | string[] }> }) {
  const { lista } = await searchParams;
  return <TareaEditor token={(await params).token} lista={typeof lista === 'string' && /^[0-9a-f]{48}$/.test(lista) ? lista : ''} />;
}
