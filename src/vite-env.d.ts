/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

/** Версія з package.json (підставляє Vite під час збірки) */
declare const __APP_VERSION__: string

/** Готова браузерна збірка mammoth (DOCX → HTML) */
declare module 'mammoth/mammoth.browser.min.js' {
  const mammoth: {
    convertToHtml(
      input: { arrayBuffer: ArrayBuffer },
      options?: Record<string, unknown>,
    ): Promise<{ value: string; messages: { type: string; message: string }[] }>
  }
  export default mammoth
}
