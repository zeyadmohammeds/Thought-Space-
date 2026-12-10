import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeEditorialSvg, svgToDataUrl } from './svg-sanitize';

test('sanitizeEditorialSvg strips script, event handlers, foreignObject, and external hrefs while preserving vector paths', () => {
  const dirty = `\`\`\`svg
<svg viewBox="0 0 640 480" onload="alert(1)">
  <script>alert('xss')</script>
  <foreignObject><div>bad</div></foreignObject>
  <rect x="0" y="0" width="640" height="480" fill="#F8F5EE" onclick="evil()" />
  <a href="javascript:alert(1)"><circle cx="320" cy="240" r="80" stroke="#274878" fill="none" /></a>
</svg>
\`\`\``;

  const clean = sanitizeEditorialSvg(dirty, 640, 480);
  assert.ok(clean);
  assert.ok(clean.startsWith('<svg'));
  assert.ok(clean.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(clean.includes('<circle cx="320" cy="240"'));
  assert.equal(/<script/i.test(clean), false);
  assert.equal(/foreignObject/i.test(clean), false);
  assert.equal(/onload=/i.test(clean), false);
  assert.equal(/onclick=/i.test(clean), false);
  assert.equal(/javascript:/i.test(clean), false);

  const url = svgToDataUrl(clean);
  assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'));
});

test('sanitizeEditorialSvg returns null when input has no svg element', () => {
  assert.equal(sanitizeEditorialSvg('hello world'), null);
  assert.equal(sanitizeEditorialSvg(''), null);
});
