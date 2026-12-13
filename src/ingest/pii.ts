export function redactPii(text: string): string {
  return text
    .replace(/\b(?:\d{4}[ -]?){3}\d{4}\b/g, '[card]')
    .replace(/\b\d{4}[ -]?\d{6}[ -]?\d{5}\b/g, '[card]')
    .replace(/\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/gi, '[ni]')
    .replace(/\b\d{2}-\d{2}-\d{2}\b/g, '[sort-code]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, '[postcode]')
    .replace(/\b\d{8}\b/g, '[account]');
}

export function looksLikeIdentifier(value: string): boolean {
  const compact = value.replace(/\s+/g, '');
  return (
    /\b(?:\d{4}[ -]?){3}\d{4}\b/.test(value) ||
    /\b\d{4}[ -]?\d{6}[ -]?\d{5}\b/.test(compact) ||
    /\b\d{2}-\d{2}-\d{2}\b/.test(value) ||
    /\b\d{8}\b/.test(compact) ||
    /\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/i.test(value)
  );
}
