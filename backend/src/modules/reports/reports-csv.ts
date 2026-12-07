export function csvCell(value: unknown): string {
  const rawText = value === null || value === undefined ? '' : String(value);
  const text = /^[\s]*[=+\-@\t\r]/.test(rawText) ? `'${rawText}` : rawText;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
