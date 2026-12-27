/** The runtime appends the preview as a markdown block; the UI draws it as a receipt card instead. */
export function splitPreview(text: string): { before: string; after: string; hadPreview: boolean } {
  const start = text.indexOf("**Order preview from");
  if (start < 0) return { before: text, after: "", hadPreview: false };
  const end = text.indexOf("\n\n", start);
  return { before: text.slice(0, start).trim(), after: end < 0 ? "" : text.slice(end + 2).trim(), hadPreview: true };
}
