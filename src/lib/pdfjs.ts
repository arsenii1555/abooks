/**
 * pdf.js (бібліотека Mozilla для PDF) завантажується лише тоді, коли потрібна:
 * при імпорті PDF або відкритті PDF-скану. Беремо «legacy»-збірку — вона працює й на старіших iPhone.
 */
type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')

let loading: Promise<PdfJs> | null = null

export function loadPdfJs(): Promise<PdfJs> {
  if (!loading) {
    loading = (async () => {
      const [pdfjs, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ])
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      return pdfjs
    })()
  }
  return loading
}
