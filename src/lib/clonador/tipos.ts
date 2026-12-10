// =============================================================================
// Clonador de ganadores — tipos compartidos entre servidor y pantalla.
//
// Un TRABAJO es un video que funcionó + la ficha del producto para el que se
// va a clonar. Una VARIANTE es un anuncio nuevo que sale de ese trabajo: su
// guion, sus tomas, su voz y su MP4 final.
// =============================================================================

export type ModoClon = 'iterar' | 'clonar';

/** La ficha del producto. Lo que no esté aquí no se puede afirmar en el video. */
export interface FichaProducto {
  nombre?: string;
  /** Atributos que la ficha SÍ afirma. Son lo único que el guion puede decir. */
  atributos?: string[];
  /** Variante exacta con stock (color, tamaño, presión…). */
  variante?: string;
  /** Lo que se puede decir del envío. Vacío = no mencionarlo. */
  envio?: string;
  /** Oferta exacta como se dice. Vacío = sin oferta. */
  oferta?: string;
  /** Cierre que se quiere: "Lo encuentras en el carrito naranja", "Arma tu pack"… */
  cta?: string;
  /** Frases o claims prohibidos para este producto o marca. */
  prohibido?: string[];
  /** URLs públicas de 1 a 3 fotos limpias del producto (sin textos ni logos). */
  fotos?: string[];
  /** Descripción física exacta: color, forma, tamaño, materiales. */
  descripcionFisica?: string;
  /** Si es true, toda toma que muestre el producto puesto o su resultado va en toma real (marcas propias). */
  pruebaReal?: boolean;
  /** Si es true, el guion no puede hablar en primera persona ("yo lo compré"): la voz es IA. */
  vozIA?: boolean;
  notas?: string;
}

export interface BeatRef {
  t0: number;
  t1: number;
  visual: string;
  voz: string;
  texto: string;
  rol: string;
}

/** El desarme del video de referencia. */
export interface AnalisisRef {
  transcript: string;
  hook: string;
  headline: string;
  hookTipo: string;
  framework: string;
  frameworkComo: string;
  porQueFunciona: string;
  formato: string;
  beats: BeatRef[];
  ritmo: { duracion: number | null; cortesPor10s: number | null; palabrasPorSegundo: number | null; notas: string };
  objecion: string;
  avatar: string;
  productoEntra: string;
  /** Quién sale en el video (vacío si nadie). */
  persona?: string;
  /** Segundo en que mejor se ve la cara de frente. */
  segundoCara?: number | null;
  /** El producto tal como se ve, en inglés (para conservarlo idéntico en la foto nueva). */
  productoVisual?: string;
  model: string;
}

export type FuenteToma = 'ia' | 'real';
export type EstadoToma = 'pendiente' | 'generando' | 'listo' | 'fallo';

export interface Toma {
  id: string;
  /** Segundos que dura en el montaje. */
  dur: number;
  /** Qué se ve, en español, para el humano. */
  desc: string;
  /** Prompt de video en inglés para Kie. Solo si fuente = 'ia'. */
  prompt: string;
  fuente: FuenteToma;
  estado: EstadoToma;
  taskId?: string | null;
  model?: string | null;
  clipUrl?: string | null;
  clipPath?: string | null;
  /** Segundo del clip desde el que se usa (recorte del Estudio). */
  desde?: number;
  error?: string | null;
}

export interface TextoPantalla {
  t0: number;
  t1: number;
  texto: string;
  /** arriba = gancho, medio = atributo, cta = caja de cierre */
  lugar: 'arriba' | 'medio' | 'cta';
}

export interface Voz {
  voiceId: string;
  voiceName?: string;
  audioUrl: string;
  audioPath: string;
  duracion: number;
  /** Palabras con su tiempo, para los subtítulos. */
  palabras: Array<{ w: string; t0: number; t1: number }>;
  modelo: string;
}

export interface Revision {
  ok: boolean;
  problemas: string[];
}

export interface Variante {
  id: string;
  job_id: string;
  code: string | null;
  position: number;
  kind: 'original' | 'hook' | 'clon';
  hook_type: string | null;
  avatar: string | null;
  hook: string | null;
  headline: string | null;
  script: string | null;
  cta: string | null;
  overlays: TextoPantalla[];
  shots: Toma[];
  voice: Voz | null;
  checks: Revision | null;
  final_path: string | null;
  final_url: string | null;
  status: string;
  published_url: string | null;
  results: Resultados | null;
  pipeline: Pipeline | null;
  created_at: string;
  updated_at: string;
}

export interface Resultados {
  vistas?: number | null;
  clics?: number | null;
  ventas?: number | null;
  gasto?: number | null;
  notas?: string;
  fecha?: string;
}

export interface Trabajo {
  id: string;
  brand_id: string | null;
  title: string | null;
  source: string;
  source_url: string | null;
  storage_path: string | null;
  video_url: string | null;
  duration: number | null;
  mode: ModoClon;
  product: FichaProducto;
  analysis: AnalisisRef | null;
  analyzed_at: string | null;
  status: string;
  notes: string | null;
  frame_url: string | null;
  exacto: Exacto | null;
  created_at: string;
  updated_at: string;
}

export const BUCKET_CLON = 'creative-videos';

export const nuevoId = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 8);

/** Opciones que el usuario elige al crear variantes en el modo simple. */
export interface Cambios { persona: boolean; lugar: boolean; hook: boolean; guion: boolean; corto: boolean }

export type PasoPipeline = 'imagen' | 'voz' | 'video' | 'montaje' | 'listo' | 'fallo';

/** Producción automática de una variante: persona → voz → video hablando → MP4. */
export interface Pipeline {
  paso: PasoPipeline;
  /** 'exacto' = mismo video con otra persona (movimiento del original). */
  modo?: 'variante' | 'exacto';
  /** Descripción de la persona en inglés para la imagen. Vacía = la misma del video. */
  personaPrompt: string;
  /** Lugar nuevo en inglés para la foto. Vacío = el mismo lugar del video. */
  entornoPrompt?: string;
  genero: 'mujer' | 'hombre';
  imagenTask?: string | null;
  imagenUrl?: string | null;
  videoTask?: string | null;
  videoUrl?: string | null;
  error?: string | null;
  intentos?: number;
  imagenModel?: string | null;
  videoModel?: string | null;
  /** Lo que costó (USD aprox. de Kie; la voz en caracteres de tu plan de ElevenLabs). */
  costo?: { imagenUsd?: number; videoUsd?: number; vozCaracteres?: number };
}

/** Una persona candidata para clonar exacto (generada o subida por ti). */
export interface Candidato {
  id: string;
  origen: 'ia' | 'subida';
  genero: 'mujer' | 'hombre' | null;
  desc: string;
  estado: 'generando' | 'listo' | 'fallo';
  taskId?: string | null;
  url?: string | null;
  error?: string | null;
}

/** El video original preparado para clonar exacto + las personas candidatas. */
export interface Exacto {
  refUrl: string;
  audioUrl: string | null;
  frame0Url: string;
  duracion: number;
  candidatos: Candidato[];
  /** Lo gastado en fotos de candidatos (USD aprox.). */
  costoFotos?: number;
}
