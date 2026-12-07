/** Optional compiled renderer. Core retains policy and delivery ownership. */
export const PDF_WATERMARK_RENDERER = Symbol('platform.pdf-watermark-renderer');
export interface PdfWatermarkRenderer {
  readonly revision: string;
  render(input: string, output: string, text: string, opacity: number): Promise<void>;
}
