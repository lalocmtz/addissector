// /_blob/<id> → el archivo público en Supabase (así los proyectos viejos siguen funcionando).
import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { urlAsset } from '@/lib/estudio/kie';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{16,64}$/i.test(id)) return new NextResponse('No encontrado', { status: 404 });
  return NextResponse.redirect(urlAsset(getSupabase(), id), { status: 307, headers: { 'Cache-Control': 'public, max-age=86400' } });
}
