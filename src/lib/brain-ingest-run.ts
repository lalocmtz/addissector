// =============================================================================
// AdDNA — El cerebro se alimenta solo.
//
// Toma UN creativo ya analizado y primero pregunta qué hizo con dinero real:
//   ganador   → se aprende de él: hooks, aprendizajes, y avatar/ángulo como
//               PROPUESTA que una persona acepta o rechaza
//   perdedor  → se aprende qué evitar (la antiversión), nada más
//   el resto  → no se aprende nada todavía; si luego gana o pierde, se relee
// Las referencias que sube una persona no pasan por aquí: no tienen números.
//
// El LLM entra UNA sola vez y sólo para dos cosas:
//   1. Reconciliar: ¿este ángulo ya lo tengo? -> merge en vez de duplicar.
//   2. Redactar en español de México.
//
// Nada de esto puede tronar el flujo del análisis: ante cualquier error se
// devuelve un resumen en ceros con el mensaje, y el usuario ni se entera.
// =============================================================================

import Anthropic from '@anthropic-ai/sdk';
import { anthropicApiKey, MODEL } from '@/lib/ai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { buildEvidence, extractCandidates, type IngestCandidates, type IngestMetrics } from './brain-ingest';
import { economiaDe, veredictoDe, type Veredicto } from '@/lib/cerebro/gasto';
import { arr, obj, pedirJson, str } from '@/lib/ai-json';
import type { AnalysisResult } from './analysis-schema';


// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export interface IngestCounts {
  personas: number;
  angles: number;
  hooks: number;
  learnings: number;
}

export interface IngestItem {
  kind: 'persona' | 'angulo' | 'hook' | 'aprendizaje';
  action: 'create' | 'merge';
  label: string;
}

export interface IngestSummary {
  created: IngestCounts;
  merged: IngestCounts;
  items: IngestItem[];
  error?: string;
}

const zero = (): IngestCounts => ({ personas: 0, angles: 0, hooks: 0, learnings: 0 });
const emptySummary = (error?: string): IngestSummary => ({
  created: zero(),
  merged: zero(),
  items: [],
  ...(error ? { error } : {}),
});

// ---------------------------------------------------------------------------
// Respuesta esperada del LLM
// ---------------------------------------------------------------------------

interface PersonaDecision {
  action?: string; id?: string | null; name?: string; description?: string;
  pains?: string; desires?: string; objections?: string; awareness_stage?: string;
}
interface AngleDecision {
  action?: string; id?: string | null; code?: string; name?: string; pain?: string;
  mechanism?: string; objection?: string; awareness_stage?: string; funnel_stage?: string;
  learnings_append?: string;
}
interface HookDecision { action?: string; title?: string; body?: string; source?: string }
interface LearningDecision { action?: string; text?: string; evidence?: string }

interface BrainDecision {
  persona?: PersonaDecision;
  angle?: AngleDecision;
  hooks?: HookDecision[];
  learnings?: LearningDecision[];
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

const SYSTEM = `Eres el bibliotecario del cerebro de una marca de ecommerce. El anuncio que llega ganó con dinero real (sus números vienen en la evidencia): tu trabajo es decidir qué de lo que trae merece entrar al banco y qué ya está ahí con otro nombre.

Recibes CANDIDATOS extraídos del análisis de un anuncio y los BANCOS que la marca ya tiene. Devuelves decisiones.

REGLAS DURAS:
- ÁNGULOS: si ya existe un ángulo que cubre el MISMO dolor y el MISMO mecanismo, devuelve "merge" con su id y escribe en "learnings_append" UNA línea nueva con lo que este anuncio confirma o agrega. NUNCA dupliques ángulos: el banco tiene que converger, no explotar. Sólo devuelve "create" si el dolor o el mecanismo son genuinamente distintos a todo lo que hay.
- CODE del ángulo: MAYÚSCULAS, UNA sola palabra, sin acentos ni espacios, máximo 12 caracteres. Si es "merge", conserva el code existente tal cual.
- PERSONAS: un avatar es alguien que COMPRA el producto y es adulto. Si el anuncio busca creadores, empleados o prospectos, o si quien sale es menor de edad, devuelve "skip". Si ya hay una persona que es la misma gente (aunque esté escrita distinto), devuelve "merge" con su id. Sólo "create" si es un avatar realmente nuevo.
- HOOKS: crea uno sólo si es distinto en ESTRUCTURA de los que ya hay, no sólo en palabras. Mismo mecanismo con otras palabras = "skip".
- APRENDIZAJES: crea uno sólo si es específico y accionable. PROHIBIDO "buen hook", "buena edición", "buen ritmo" y cualquier obviedad. Cada aprendizaje debe decir QUÉ mecanismo funcionó con QUÉ persona. Si ya existe uno que dice lo mismo, "skip". Máximo 40 palabras, como se lo dirías al editor: sin ids, sin códigos de ángulo, sin "solution_aware" ni términos en inglés.
- Todo en español de México, directo, sin jerga de marketing gringo, sin adjetivos de relleno.
- No inventes datos que no estén en los candidatos.
- Ante la duda, "skip". Es mejor un banco chico y limpio que uno grande y repetido.

Devuelve SOLO este JSON, sin texto alrededor, sin markdown, sin explicaciones:
{
  "persona": {"action":"create|merge|skip","id":null,"name":"","description":"","pains":"","desires":"","objections":"","awareness_stage":""},
  "angle": {"action":"create|merge|skip","id":null,"code":"","name":"","pain":"","mechanism":"","objection":"","awareness_stage":"","funnel_stage":"","learnings_append":""},
  "hooks": [{"action":"create|skip","title":"","body":"","source":""}],
  "learnings": [{"action":"create|skip","text":"","evidence":""}]
}`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const norm = (s: string) =>
  s.toLowerCase().replace(/\.(mp4|mov|webm|m4v|png|jpg|jpeg)$/i, '').replace(/\s+/g, ' ').trim();

const txt = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Código de ángulo saneado: MAYÚSCULAS, una palabra, sin acentos, ≤12. */
function safeCode(raw: string, fallback: string): string {
  const base = (raw || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
  return base || 'ANGULO';
}

/** Extrae el primer objeto JSON de la respuesta (tolera cercos de markdown). */
function parseJson(raw: string): BrainDecision | null {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as BrainDecision;
  } catch {
    return null;
  }
}

/** Añade una línea a un campo de texto sin repetirla ni pisar lo que había. */
function appendLine(current: string | null, line: string): string | null {
  const add = line.trim();
  if (!add) return current;
  const prev = (current ?? '').trim();
  if (!prev) return add;
  if (prev.includes(add)) return prev;
  return `${prev}\n${add}`;
}

// ---------------------------------------------------------------------------
// Ingesta de UN creativo
// ---------------------------------------------------------------------------

export interface IngestOptions {
  userId: string;
  creativeId: string;
  brandId?: string | null;
  /** Cliente ya creado (el backfill reusa el mismo). */
  sb?: SupabaseClient;
  apiKey?: string;
}

export async function ingestCreative(opts: IngestOptions): Promise<IngestSummary> {
  const sb = opts.sb ?? getSupabase();
  const apiKey = opts.apiKey ?? anthropicApiKey();

  // 1 · El creativo -----------------------------------------------------------
  const { data: creative } = await sb
    .from('creatives')
    .select('id,brand_id,name,ad_name,meta_ad_id,analysis,transcript,source')
    .eq('id', opts.creativeId)
    .eq('user_id', opts.userId)
    .maybeSingle();

  if (!creative) return emptySummary('No encontré ese creativo.');
  if (creative.source === 'referencia') { await markIngested(sb, opts.creativeId, 'referencia'); return emptySummary(); }
  if (!creative.analysis) return emptySummary('Ese creativo todavía no tiene análisis.');

  const brandId: string | null = (opts.brandId as string) || creative.brand_id || null;
  if (!brandId) return emptySummary('Ese creativo no está asignado a ninguna marca.');

  const adName: string = txt(creative.ad_name) || txt(creative.name);
  if (!adName) {
    // Sin nombre no hay evidencia posible: se marca como leído para que el
    // backfill no se quede atorado en él para siempre.
    await markIngested(sb, opts.creativeId, 'sin_nombre');
    return emptySummary('El creativo no tiene nombre: sin él no hay evidencia.');
  }

  // 2 · Qué hizo con dinero real: todas las copias que usan este creativo ------
  const metaAdId: string | null = (creative as { meta_ad_id?: string | null }).meta_ad_id ?? null;
  const metrics: IngestMetrics = {};
  let dossier = '';
  let veredicto: Veredicto = 'sin_senal';
  try {
    const { data: anuncios } = await sb
      .from('meta_ads')
      .select('ad_id,fusion,dossier_meta,dossier_video')
      .eq('brand_id', brandId)
      .or(metaAdId ? `creative_id.eq.${creative.id},ad_id.eq.${metaAdId}` : `creative_id.eq.${creative.id}`);
    const conTexto = (anuncios ?? []).find((m) => txt(m.fusion) || txt(m.dossier_meta) || txt(m.dossier_video));
    if (conTexto) dossier = [txt(conTexto.fusion).slice(0, 3000), txt(conTexto.dossier_meta).slice(0, 1500), txt(conTexto.dossier_video).slice(0, 1500)].filter(Boolean).join('\n\n');
    const ids = [...new Set([...(anuncios ?? []).map((a) => a.ad_id as string), ...(metaAdId ? [metaAdId] : [])])];
    if (ids.length) {
      let gasto = 0, ingreso = 0, v3s = 0, imp = 0;
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await sb.from('ad_daily').select('spend,revenue,v3s,impressions').eq('brand_id', brandId).in('ad_id', ids).order('date').order('id').range(desde, desde + 999);
        if (error) throw new Error(error.message);
        for (const d of data ?? []) { gasto += Number(d.spend) || 0; ingreso += Number(d.revenue) || 0; v3s += Number(d.v3s) || 0; imp += Number(d.impressions) || 0; }
        if ((data ?? []).length < 1000) break;
      }
      metrics.spend = gasto;
      metrics.roas = gasto > 0 ? ingreso / gasto : null;
      metrics.hookRate = imp > 0 && v3s > 0 ? (100 * v3s) / imp : null;
      veredicto = veredictoDe(gasto, ingreso, await economiaDe(sb, brandId));
    }
  } catch (e) {
    return emptySummary(`No pude leer los números del anuncio: ${e instanceof Error ? e.message : 'error'}`);
  }
  if (veredicto === 'sin_senal' || veredicto === 'medio') { await markIngested(sb, opts.creativeId, veredicto); return emptySummary(); }
  if (veredicto === 'perdedor') return aprenderQueEvitar(sb, opts, { brandId, adName, metaAdId, analysis: creative.analysis as Record<string, unknown>, transcript: txt(creative.transcript), metrics });

  // 3 · Candidatos deterministas ---------------------------------------------
  const candidates = extractCandidates(creative.analysis as AnalysisResult, adName, metrics);
  const nothing =
    !candidates.persona && !candidates.angle && !candidates.hooks.length && !candidates.learnings.length;
  if (nothing) {
    await markIngested(sb, opts.creativeId, veredicto);
    return emptySummary();
  }

  if (!apiKey) return emptySummary('Falta la API key de Anthropic.');

  // 4 · Los bancos que ya existen, en forma compacta --------------------------
  const [personasRes, anglesRes, hooksRes, learningsRes] = await Promise.all([
    sb.from('personas').select('id,name,description,review_status').eq('brand_id', brandId).eq('user_id', opts.userId).limit(200),
    sb.from('angles').select('id,code,name,pain,mechanism:psychology').eq('brand_id', brandId).eq('user_id', opts.userId).limit(200),
    sb.from('hook').select('id,title').eq('brand_id', brandId).eq('user_id', opts.userId).limit(200),
    sb.from('learnings').select('id,text').eq('brand_id', brandId).eq('user_id', opts.userId).limit(200),
  ]);

  const banks = {
    personas: personasRes.data ?? [],
    angles: anglesRes.data ?? [],
    hooks: hooksRes.data ?? [],
    learnings: learningsRes.data ?? [],
  };

  // 5 · UNA llamada al LLM ----------------------------------------------------
  const userMsg = [
    `ANUNCIO GANADOR: ${adName}`,
    `\nCANDIDATOS EXTRAÍDOS DEL ANÁLISIS (JSON):\n${JSON.stringify(candidates, null, 2)}`,
    `\nBANCOS QUE LA MARCA YA TIENE (JSON):\n${JSON.stringify(banks, null, 2)}`,
    dossier ? `\nCONTEXTO EXTRA DEL ANUNCIO:\n${dossier}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let decision: BrainDecision | null = null;
  try {
    const client = new Anthropic({ apiKey });
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: userMsg }];
    for (let attempt = 0; attempt < 2 && !decision; attempt++) {
      const res = await client.messages.create({
        model: MODEL,
        max_tokens: 3000,
        system: SYSTEM,
        messages,
      });
      const raw = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      decision = parseJson(raw);
      if (!decision) {
        // Un solo reintento, pidiendo únicamente el JSON.
        messages.push({ role: 'assistant', content: raw.slice(0, 2000) || '…' });
        messages.push({
          role: 'user',
          content: 'Eso no era JSON válido. Responde SOLO el objeto JSON pedido, sin texto ni markdown alrededor.',
        });
      }
    }
  } catch (err) {
    return emptySummary(err instanceof Error ? err.message : 'Error hablando con la IA');
  }

  if (!decision) return emptySummary('La IA no devolvió un JSON válido.');

  // 6 · Escribir en el Cerebro ------------------------------------------------
  const created = zero();
  const merged = zero();
  const items: IngestItem[] = [];
  const now = new Date().toISOString();

  // --- Persona ---
  let personaId: string | null = null;
  const pd = decision.persona;
  if (pd && candidates.persona) {
    const ev = candidates.persona.evidence;
    if (pd.action === 'create' && txt(pd.name)) {
      const { data } = await sb
        .from('personas')
        .insert({
          user_id: opts.userId,
          brand_id: brandId,
          name: txt(pd.name),
          description: txt(pd.description) || null,
          pains: txt(pd.pains) || null,
          desires: txt(pd.desires) || null,
          objections: txt(pd.objections) || null,
          awareness_stage: txt(pd.awareness_stage) || null,
          evidence: ev,
          status: 'probando',
          review_status: 'proposed',
          source: 'ia',
        })
        .select('id')
        .maybeSingle();
      personaId = data?.id ?? null;
      created.personas++;
      items.push({ kind: 'persona', action: 'create', label: txt(pd.name) });
    } else if (pd.action === 'merge' && txt(pd.id ?? '')) {
      const id = txt(pd.id ?? '');
      const { data: existing } = await sb
        .from('personas')
        .select('id,description,pains,desires,objections,awareness_stage,evidence,name')
        .eq('id', id)
        .eq('user_id', opts.userId)
        .maybeSingle();
      if (existing) {
        personaId = existing.id;
        // Sólo rellena huecos: lo que Eduardo escribió no se pisa nunca.
        const patch: Record<string, unknown> = {
          evidence: appendLine(existing.evidence, ev),
          updated_at: now,
        };
        if (!txt(existing.description) && txt(pd.description)) patch.description = txt(pd.description);
        if (!txt(existing.pains) && txt(pd.pains)) patch.pains = txt(pd.pains);
        if (!txt(existing.desires) && txt(pd.desires)) patch.desires = txt(pd.desires);
        if (!txt(existing.objections) && txt(pd.objections)) patch.objections = txt(pd.objections);
        if (!txt(existing.awareness_stage) && txt(pd.awareness_stage)) {
          patch.awareness_stage = txt(pd.awareness_stage);
        }
        await sb.from('personas').update(patch).eq('id', id).eq('user_id', opts.userId);
        merged.personas++;
        items.push({ kind: 'persona', action: 'merge', label: txt(existing.name) || txt(pd.name) });
      }
    }
  }

  // --- Ángulo ---
  const ad = decision.angle;
  if (ad && candidates.angle) {
    const ev = candidates.angle.evidence;
    if (ad.action === 'create' && txt(ad.name)) {
      const used = new Set(banks.angles.map((a) => String(a.code ?? '').toUpperCase()));
      let code = safeCode(txt(ad.code), txt(ad.name).split(' ')[0] ?? 'ANGULO');
      if (used.has(code)) code = `${code.slice(0, 10)}${Math.floor(Math.random() * 90 + 10)}`;
      const { error } = await sb.from('angles').insert({
        user_id: opts.userId,
        brand_id: brandId,
        code,
        name: txt(ad.name),
        persona_id: personaId,
        pain: txt(ad.pain) || null,
        psychology: txt(ad.mechanism) || null,
        objection: txt(ad.objection) || null,
        awareness_stage: txt(ad.awareness_stage) || null,
        funnel_stage: txt(ad.funnel_stage) || 'tofu',
        status: 'probando',
        review_status: 'proposed',
        evidence: ev,
        learnings: txt(ad.learnings_append) || null,
        source: 'ia',
      });
      if (!error) {
        created.angles++;
        items.push({ kind: 'angulo', action: 'create', label: txt(ad.name) });
      }
    } else if (ad.action === 'merge' && txt(ad.id ?? '')) {
      const id = txt(ad.id ?? '');
      const { data: existing } = await sb
        .from('angles')
        .select('id,name,pain,mechanism:psychology,objection,evidence,learnings')
        .eq('id', id)
        .eq('user_id', opts.userId)
        .maybeSingle();
      if (existing) {
        // Los aprendizajes se CONCATENAN: el ángulo va acumulando lo que
        // cada ganador confirmó. Nunca se sobreescribe.
        const patch: Record<string, unknown> = {
          learnings: appendLine(existing.learnings, txt(ad.learnings_append)),
          evidence: appendLine(existing.evidence, ev),
          updated_at: now,
        };
        if (!txt(existing.pain) && txt(ad.pain)) patch.pain = txt(ad.pain);
        if (!txt(existing.mechanism) && txt(ad.mechanism)) patch.psychology = txt(ad.mechanism);
        if (!txt(existing.objection) && txt(ad.objection)) patch.objection = txt(ad.objection);
        await sb.from('angles').update(patch).eq('id', id).eq('user_id', opts.userId);
        merged.angles++;
        items.push({ kind: 'angulo', action: 'merge', label: txt(existing.name) || txt(ad.name) });
      }
    }
  }

  // --- Hooks ---
  const hookRows = (decision.hooks ?? [])
    .filter((h) => h.action === 'create' && txt(h.title))
    .slice(0, 4)
    .map((h) => ({
      user_id: opts.userId,
      brand_id: brandId,
      title: txt(h.title).slice(0, 400),
      body: txt(h.body) || null,
      // headline = the text on screen (read before anything is heard); voz = the spoken line.
      hook_type: /texto en pantalla|on-screen|overlay|headline/i.test(txt(h.body) + ' ' + txt(h.source ?? '')) ? 'headline' : 'voz',
      literal: true,
      source: 'ia',
      evidence: candidates.hooks[0]?.evidence ?? adName,
      // No performance criterion yet: the ingest marks it 'testing', never 'validated'.
      status: 'testing',
      ad_ids: metaAdId ? [metaAdId] : [],
    }));
  if (hookRows.length) {
    const { error } = await sb.from('hook').insert(hookRows);
    if (!error) {
      created.hooks += hookRows.length;
      for (const h of hookRows) items.push({ kind: 'hook', action: 'create', label: h.title });
    }
  }

  // --- Aprendizajes ---
  const learningRows = (decision.learnings ?? [])
    .filter((l) => l.action === 'create' && txt(l.text))
    .slice(0, 6)
    .map((l) => ({
      user_id: opts.userId,
      brand_id: brandId,
      text: txt(l.text),
      evidence: txt(l.evidence) || candidates.learnings[0]?.evidence || adName,
      source_ad: adName,
      source: 'ia',
      source_creative: opts.creativeId,
      signo: 'funciona',
      active: true,
    }));
  if (learningRows.length) {
    const { error } = await sb.from('learnings').insert(learningRows);
    if (!error) {
      created.learnings += learningRows.length;
      for (const l of learningRows) items.push({ kind: 'aprendizaje', action: 'create', label: l.text });
    }
  }

  // 7 · Marcar como leído -----------------------------------------------------
  await markIngested(sb, opts.creativeId, veredicto);

  return { created, merged, items };
}

/** Guarda con qué veredicto se leyó: si después cambia, se vuelve a leer. */
async function markIngested(sb: SupabaseClient, creativeId: string, veredicto: string) {
  await sb.from('creatives').update({ ingested_at: new Date().toISOString(), ingesta_veredicto: veredicto }).eq('id', creativeId);
}

// ---------------------------------------------------------------------------
// La antiversión: qué evitar, sacado de un anuncio que gastó y perdió
// ---------------------------------------------------------------------------

const EVITAR = `Analizas un anuncio que gastó dinero real y devolvió menos que el equilibrio de la marca. Escribe qué NO repetir.
- 1 a 3 lecciones. Cada una nombra el elemento concreto que falló (el hook, cuándo aparece la oferta, la prueba, el cierre, el formato) y por qué pudo fallar con ese comprador.
- "en_su_lugar": qué hacer en vez de eso, tomado de los ganadores que te doy.
- Un solo anuncio no prueba una ley: escribe "en este anuncio…", no "nunca funciona…".
- Si nada en el creativo explica la pérdida, devuelve la lista vacía: puede ser el público, la oferta o la página.
- Español de México, directo, como se lo dirías al editor: sin códigos internos, sin ids, sin nombres de ángulos ni términos en inglés. No inventes datos.`;

async function aprenderQueEvitar(sb: SupabaseClient, opts: IngestOptions, a: { brandId: string; adName: string; metaAdId: string | null; analysis: Record<string, unknown>; transcript: string; metrics: IngestMetrics }): Promise<IngestSummary> {
  const evidence = buildEvidence(a.adName, a.metrics);
  try {
    const { data: gan } = await sb.from('learnings').select('text,evidence').eq('brand_id', a.brandId).eq('user_id', opts.userId).eq('signo', 'funciona').eq('active', true).order('created_at', { ascending: false }).limit(12);
    const { structural_analysis, dashboard, verdict, signals, summary, dimensions } = a.analysis;
    const out = await pedirJson<{ lecciones: { texto: string; en_su_lugar: string }[] }>({
      system: EVITAR,
      contenido: [{ type: 'text', text: `ANUNCIO QUE PERDIÓ: ${evidence}\n\nGUION:\n${a.transcript.slice(0, 2500) || '(sin voz)'}\n\nANÁLISIS:\n${JSON.stringify({ summary, verdict, signals, dimensions, structural_analysis, dashboard }).slice(0, 9000)}\n\nLO QUE SÍ HA FUNCIONADO EN LA MARCA:\n${(gan ?? []).map((l) => `- ${l.text} (${l.evidence ?? ''})`).join('\n') || '(todavía nada medido)'}` }],
      nombre: 'entregar_lecciones', descripcion: 'Entrega qué evitar.',
      esquema: { properties: { lecciones: arr(obj({ texto: str('Qué evitar, en una o dos frases.'), en_su_lugar: str('Qué hacer en vez de eso.') }), 0, 3) }, required: ['lecciones'] },
      maxTokens: 1500,
    });
    // Releer un anuncio reemplaza sus lecciones anteriores: no las acumula.
    await sb.from('learnings').delete().eq('brand_id', a.brandId).eq('source_creative', opts.creativeId).eq('signo', 'evitar').eq('status', 'candidate');
    const filas = (out.lecciones ?? []).filter((l) => txt(l.texto)).map((l) => ({
      user_id: opts.userId, brand_id: a.brandId, text: `${txt(l.texto)}${txt(l.en_su_lugar) ? ` En su lugar: ${txt(l.en_su_lugar)}` : ''}`,
      evidence, source_ad: a.adName, source: 'ia', source_creative: opts.creativeId, signo: 'evitar', active: true, ad_ids: a.metaAdId ? [a.metaAdId] : [],
    }));
    if (filas.length) { const { error } = await sb.from('learnings').insert(filas); if (error) return emptySummary(error.message); }
    await markIngested(sb, opts.creativeId, 'perdedor');
    return { created: { ...zero(), learnings: filas.length }, merged: zero(), items: filas.map((f) => ({ kind: 'aprendizaje' as const, action: 'create' as const, label: f.text })) };
  } catch (e) {
    return emptySummary(e instanceof Error ? e.message : 'Error sacando qué evitar');
  }
}

/** Creativos que faltan por leer, o que cambiaron a ganador/perdedor desde que se leyeron. */
export async function pendientesDeLeer(sb: SupabaseClient, userId: string, brandId: string): Promise<string[]> {
  const { data } = await sb.from('creatives').select('id,veredicto,ingesta_veredicto,ingested_at,source')
    .eq('user_id', userId).eq('brand_id', brandId).not('analysis', 'is', null)
    .or('ingested_at.is.null,veredicto.in.(ganador,perdedor)').order('created_at', { ascending: false }).limit(1000);
  return (data ?? []).filter((c) => c.source !== 'referencia' && (c.ingested_at == null || c.veredicto !== c.ingesta_veredicto)).map((c) => c.id as string);
}

/** Cuántos análisis de la marca todavía no ha leído el cerebro. */
export async function pendingCount(
  sb: SupabaseClient,
  userId: string,
  brandId: string
): Promise<number> {
  return (await pendientesDeLeer(sb, userId, brandId)).length;
}

export type { IngestCandidates };
