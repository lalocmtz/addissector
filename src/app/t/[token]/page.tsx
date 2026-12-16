// /t/<token> — lo que abre el editor. Sin menú ni cuenta.
import type { Metadata } from 'next';
import TareaEditor from './TareaEditor';
export const metadata: Metadata = { title: 'Tarea de edición', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <TareaEditor token={(await params).token} />; }
