export const WATERMARK_TEMPLATE_REVISION = 'identity-time-v1';
const placeholders = new Set(['workspace', 'recipient', 'issuedAt', 'identitySource']);

export function validateWatermarkTemplate(text: unknown): text is string {
  return typeof text === 'string' && text.trim().length > 0 && [...text].length <= 240 &&
    !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(text) &&
    [...text.matchAll(/\{([^{}]+)\}/g)].every(match => placeholders.has(match[1])) &&
    !/[{}]/.test(text.replace(/\{(?:workspace|recipient|issuedAt|identitySource)\}/g, ''));
}

export function renderWatermarkTemplate(template: string, values: {
  workspace: string; recipient: string; issuedAt: Date; identitySource: 'authenticated-user' | 'public-link';
}): string {
  if (!validateWatermarkTemplate(template) || !Number.isFinite(values.issuedAt.getTime())) throw new Error('Invalid watermark template');
  const clean = (value: string) => value.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').slice(0, 255);
  const issuedAt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Saigon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(values.issuedAt) + ' +07:00';
  // Legacy plain text acquires the promised recipient and issuance time too.
  const effective = template.includes('{') ? template : `${template} | {recipient} | {issuedAt}`;
  const fields = { workspace: clean(values.workspace), recipient: clean(values.recipient), issuedAt, identitySource: values.identitySource };
  return effective.replace(/\{(workspace|recipient|issuedAt|identitySource)\}/g, (_, key: keyof typeof fields) => fields[key]);
}
