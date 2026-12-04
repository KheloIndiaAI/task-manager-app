// pdf.js ships no types for its worker. Only its presence matters: see engagement-image.ts.
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}
