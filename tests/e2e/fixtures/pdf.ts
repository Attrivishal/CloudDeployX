/**
 * Builds a minimal, standards-compliant PDF containing real text lines.
 * Passes both magic-byte validation (%PDF-) and pdf-parse extraction.
 */
export function buildValidResumePdf(lines: string[]): Buffer {
  const escaped = lines.map((line) =>
    line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  );
  const textOps = [
    'BT',
    '/F1 12 Tf',
    '50 740 Td',
    '16 TL',
    ...escaped.map((line, i) => (i === 0 ? `(${line}) Tj` : `T* (${line}) Tj`)),
    'ET'
  ].join('\n');

  const pdf =
    '%PDF-1.4\n' +
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' +
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>\nendobj\n' +
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n' +
    `5 0 obj\n<< /Length ${Buffer.byteLength(textOps, 'utf8')} >>\nstream\n${textOps}\nendstream\nendobj\n` +
    'trailer\n<< /Root 1 0 R >>\n%%EOF\n';

  return Buffer.from(pdf, 'utf8');
}

export function buildSpoofedPdf(): Buffer {
  return Buffer.from('not a real pdf file — spoofed extension test', 'utf8');
}
