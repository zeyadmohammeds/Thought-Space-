/**
 * Strictly sanitizes AI-generated SVG markup for safe rendering inside <img> tags
 * and Canvas2D PNG/PDF exports, stripping scripts, event handlers, foreignObject,
 * external URLs, and unsafe elements while ensuring deterministic viewBox dimensions.
 */
export function sanitizeEditorialSvg(
  raw: string,
  width = 640,
  height = 480
): string | null {
  if (!raw || typeof raw !== 'string') return null;

  const trimmed = raw
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const startIdx = trimmed.search(/<svg\b/i);
  const endIdx = trimmed.toLowerCase().lastIndexOf('</svg>');
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    return null;
  }

  let svg = trimmed.slice(startIdx, endIdx + 6);

  // Strip dangerous container elements completely
  const blockedPairedTags = [
    'script',
    'foreignObject',
    'iframe',
    'object',
    'embed',
    'audio',
    'video',
    'style',
    'link',
    'meta',
    'animate',
    'set',
  ];
  for (const tag of blockedPairedTags) {
    const pairedRe = new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, 'gi');
    const selfClosingRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    svg = svg.replace(pairedRe, '').replace(selfClosingRe, '');
  }

  // Strip all inline event handlers (onload=, onclick=, onerror=, etc.)
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript:, vbscript:, data:, or external http(s): href/xlink:href/src attributes
  svg = svg.replace(
    /\s+(?:xlink:)?(?:href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data|https?):[^"]*"|'\s*(?:javascript|vbscript|data|https?):[^']*')/gi,
    ''
  );

  // Ensure root <svg ...> has xmlns and exact viewBox/width/height
  svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let cleanedAttrs = attrs
      .replace(/\s+width\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\s+height\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    if (!/\bxmlns\s*=/i.test(cleanedAttrs)) {
      cleanedAttrs = ` xmlns="http://www.w3.org/2000/svg"${cleanedAttrs}`;
    }
    if (!/\bviewBox\s*=/i.test(cleanedAttrs)) {
      cleanedAttrs = `${cleanedAttrs} viewBox="0 0 ${width} ${height}"`;
    }
    return `<svg${cleanedAttrs} width="${width}" height="${height}">`;
  });

  return svg;
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
