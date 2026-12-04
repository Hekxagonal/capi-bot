import { fileURLToPath } from 'node:url';

/** Works from both src/ (tsx) and dist/ (bundle): each sits one level below server/. */
export const caminhoServidor = (relativo: string) =>
  fileURLToPath(new URL(`../${relativo}`, import.meta.url));
