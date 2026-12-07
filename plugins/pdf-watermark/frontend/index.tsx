export default function PdfWatermarkPanel({ config }: { workspaceId: string | null; config: Record<string, unknown> }): JSX.Element {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold">PDF watermark</h2>
      <p className="mt-2 text-sm text-slate-600">PDF previews and downloads include the workspace watermark.</p>
      <p className="mt-4 rounded bg-slate-50 p-4 text-center text-lg text-slate-500">{String(config.watermarkText ?? '')}</p>
    </section>
  );
}
