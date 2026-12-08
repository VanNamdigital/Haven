import { useI18n } from '../../lib/i18n';

export function CdeWorkflowGuide() {
  const { t } = useI18n();
  return (
    <details className="dms-panel p-4" data-testid="cde-workflow-guide" open>
      <summary className="cursor-pointer font-semibold">{t('cdeFlow.guideTitle')}</summary>
      <ol className="mt-3 grid list-inside list-decimal gap-3 text-sm leading-6 md:grid-cols-2">
        <li>
          <strong>{t('cdeFlow.setup')}</strong>
          <p className="text-slate-600">{t('cdeFlow.setupHint')}</p>
        </li>
        <li>{t('cdeFlow.wipHint')}</li>
        <li>{t('cdeFlow.sharedHint')}</li>
        <li>{t('cdeFlow.publishedHint')}</li>
        <li>{t('cdeFlow.archiveHint')}</li>
      </ol>
      <p className="mt-3 text-xs text-slate-500">{t('cdeFlow.conventions')}</p>
    </details>
  );
}
