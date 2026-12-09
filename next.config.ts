import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permite compilar en un directorio alterno (ej. CI/sandbox): NEXT_DIST_DIR=.next-build
  distDir: process.env.NEXT_DIST_DIR || '.next',
  turbopack: {
    root: process.cwd(),
  },
  // El clonador corre FFmpeg en el servidor: el binario y la fuente de los
  // subtítulos tienen que viajar dentro de la función.
  serverExternalPackages: ['ffmpeg-static'],
  outputFileTracingIncludes: {
    '/api/clonador/**': ['./node_modules/ffmpeg-static/ffmpeg', './assets/fonts/**'],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
};

export default nextConfig;
