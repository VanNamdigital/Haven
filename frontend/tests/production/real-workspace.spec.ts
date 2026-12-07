import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
type Step = { action: 'goto' | 'click' | 'fill' | 'press' | 'upload' | 'visible' | 'absent' | 'text' | 'download' | 'reload' | 'overflow' | 'parallel' | 'count' | 'attribute' | 'focused' | 'enabled' | 'disabled' | 'value' | 'distinct-text'; actor: string; otherActor?: string; selector?: string; frame?: string; value?: string; values?: Record<string, string>; sha256?: string; count?: number; attribute?: string; lanes?: Step[][]; timeoutMs?: number };
type Scenario = { id: string; group: string; mutates: boolean; steps: Step[]; timeoutMs?: number };
type Profile = { variables?: Record<string,string>; actors?: Record<string,string> };
type Manifest = { variables: Record<string,string>; actors: Record<string,string>; projects?: Record<string,Profile>; scenarios: Scenario[] };
const manifest = JSON.parse(readFileSync(process.env.HAVEN_BROWSER_MANIFEST!, 'utf8')) as Manifest;
const required = ['identity', 'drive', 'collaboration', 'office', 'cde', 'presets', 'governance', 'interface'];
const flatten = (steps: Step[]): Step[] => steps.flatMap(step => step.action === 'parallel' ? flatten(step.lanes?.flat() ?? []) : [step]);
if (required.some(group => !manifest.scenarios.some(item => item.group === group))) throw new Error('All eight G5 browser groups must be configured.');
const profile = (project: string) => ({ variables: { ...manifest.variables, ...manifest.projects?.[project]?.variables }, actors: { ...manifest.actors, ...manifest.projects?.[project]?.actors } });
const projectNames = ['vi-VN', 'en', 'ru', 'zh-CN'].flatMap(locale => [`desktop-${locale}`, `mobile-${locale}`]);
const template = (value: string, locale: string, variables = manifest.variables) => value.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
  const result = key === 'locale' ? locale : variables[key]; if (!result) throw new Error(`Missing browser fixture ${key}`); return result;
});
function validateParallel(steps: Step[]): void {
  for (const step of steps) if (step.action === 'parallel') {
    if (!step.lanes?.length || step.lanes.some(lane => !lane.length)) throw new Error('Concurrent lanes must contain steps.');
    const actors = new Set<string>();
    for (const lane of step.lanes) {
      for (const actor of new Set(flatten(lane).map(item => item.actor))) {
        if (actors.has(actor)) throw new Error('Concurrent lanes require independent actor pages.');
        actors.add(actor);
      }
      validateParallel(lane);
    }
  }
}
for (const scenario of manifest.scenarios) {
  if (!scenario.steps.length || scenario.mutates && process.env.HAVEN_ALLOW_MUTATIONS !== 'true') throw new Error('Empty scenario or missing staging mutation authorization.');
  if (scenario.timeoutMs !== undefined && (!Number.isInteger(scenario.timeoutMs) || scenario.timeoutMs < 1000 || scenario.timeoutMs > 1800000)) throw new Error('Scenario timeout must be bounded.');
  validateParallel(scenario.steps);
  for (const step of flatten(scenario.steps)) {
    if (step.timeoutMs !== undefined && (!Number.isInteger(step.timeoutMs) || step.timeoutMs < 100 || step.timeoutMs > 1200000)) throw new Error('Step timeout must be bounded.');
    for (const project of projectNames) {
      const environment = profile(project); const locale = project.replace(/^(desktop|mobile)-/, '');
      if (!environment.actors[step.actor] || !existsSync(environment.actors[step.actor])) throw new Error(`Missing real authenticated storage state for ${step.actor} in ${project}.`);
      for (const [, key] of JSON.stringify(step).matchAll(/\{\{(\w+)\}\}/g)) if (key !== 'locale' && !environment.variables[key]) throw new Error(`Missing browser fixture ${key} in ${project}`);
      if (step.action === 'upload' && !existsSync(path.resolve(template(step.values?.[locale] ?? step.value ?? '', locale, environment.variables)))) throw new Error('Missing browser upload fixture file.');
    }
  }
}
// Uses real pages and independently authenticated contexts. No route mocks,
// development login bypass or automatic skip when fixtures are missing.
for (const scenario of manifest.scenarios) test(`${scenario.group}: ${scenario.id}`, async ({ browser }, info) => {
  test.setTimeout(scenario.timeoutMs ?? 180000);
  const contexts = new Map<string, BrowserContext>(); const pages = new Map<string, Page>(); const errors: string[] = [];
  const locale = String(info.project.use.locale ?? 'en');
  const environment = profile(info.project.name);
  const render = (value: string) => template(value, locale, environment.variables);
  try {
    for (const actor of new Set(flatten(scenario.steps).map(step => step.actor))) {
        const context = await browser.newContext({ ...info.project.use, baseURL: process.env.HAVEN_BROWSER_URL, storageState: path.resolve(environment.actors[actor]) });
        await context.addInitScript(value => localStorage.setItem('dms_locale', value), locale);
        contexts.set(actor, context); const page = await context.newPage(); pages.set(actor, page);
        page.on('pageerror', error => errors.push(error.message));
    }
    const execute = async (step: Step): Promise<void> => {
      if (step.action === 'parallel') { if (!step.lanes?.length) throw new Error('Concurrent lanes are required.'); const lanes = await Promise.allSettled(step.lanes.map(async lane => { for (const item of lane) await execute(item); })); const rejected = lanes.find(lane => lane.status === 'rejected'); if (rejected?.status === 'rejected') throw rejected.reason; return; }
      const page = pages.get(step.actor)!;
      const assertion = expect.configure({ timeout: step.timeoutMs ?? 10000 });
      const value = render(step.values?.[locale] ?? step.value ?? '');
      const locator = step.selector ? (step.frame ? page.frameLocator(render(step.frame)).locator(render(step.selector)) : page.locator(render(step.selector))) : undefined;
      switch (step.action) {
        case 'goto': if (!value.startsWith('/') || value.startsWith('//')) throw new Error('Browser navigation must stay on the configured workspace origin.'); await page.goto(value); break;
        case 'reload': await page.reload(); break;
        case 'click': await locator!.click(); break;
        case 'fill': await locator!.fill(value); break;
        case 'press': await locator!.press(value); break;
        case 'upload': await locator!.setInputFiles(path.resolve(value)); break;
        case 'visible': await assertion(locator!).toBeVisible(); break;
        case 'absent': await assertion(locator!).toHaveCount(0); break;
        case 'text': await assertion(locator!).toContainText(value); break;
        case 'value': await assertion(locator!).toHaveValue(value); break;
        case 'distinct-text': { const other=pages.get(step.otherActor!); if(!other)throw new Error('Independent actor context is required.'); const left=(await locator!.innerText()).trim(); const right=(await other.locator(render(step.selector!)).innerText()).trim(); expect(left).not.toBe(''); expect(right).not.toBe(''); expect(left).not.toBe(right); break; }
        case 'count': await assertion(locator!).toHaveCount(step.count!); break;
        case 'attribute': await assertion(locator!).toHaveAttribute(step.attribute!, value); break;
        case 'focused': await assertion(locator!).toBeFocused(); break;
        case 'enabled': await assertion(locator!).toBeEnabled(); break;
        case 'disabled': await assertion(locator!).toBeDisabled(); break;
        case 'download': {
          const pending = page.waitForEvent('download'); await locator!.click(); const downloaded=await pending;
          expect(await downloaded.failure()).toBeNull(); const target=info.outputPath(downloaded.suggestedFilename()); await downloaded.saveAs(target);
          if(step.sha256) { const {createHash}=await import('node:crypto'); expect(createHash('sha256').update(readFileSync(target)).digest('hex')).toBe(render(step.sha256)); }
          break;
        }
        case 'overflow': expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy(); break;
        default: throw new Error('Unsupported browser action.');
      }
    };
    for (const step of scenario.steps) await execute(step);
    expect(errors, 'Uncaught browser errors').toEqual([]);
  } finally { for (const [actor, page] of pages) await page.screenshot({ path: info.outputPath(`${actor}.png`), fullPage: true }).catch(() => undefined); for (const context of contexts.values()) await context.close(); }
});
