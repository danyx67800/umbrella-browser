import { realpathSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HTML_EXTENSIONS = new Set(['.htm', '.html']);

export function findAssociatedHtmlFileUrl(args: string[]): string | null {
  for (const argument of args) {
    const value = argument.trim().replace(/^"(.*)"$/, '$1');
    if (!value || value.startsWith('-')) continue;
    try {
      const filePath = /^file:/i.test(value) ? fileURLToPath(new URL(value)) : value;
      if (!HTML_EXTENSIONS.has(extname(filePath).toLowerCase())) continue;
      const actualPath = realpathSync(filePath);
      if (!HTML_EXTENSIONS.has(extname(actualPath).toLowerCase()) || !statSync(actualPath).isFile()) continue;
      return pathToFileURL(actualPath).href;
    } catch {
      continue;
    }
  }
  return null;
}

export function isAllowedAssociatedHtmlNavigation(allowedUrl: string | null, value: string): boolean {
  if (!allowedUrl) return false;
  try {
    const target = new URL(value);
    const allowed = new URL(allowedUrl);
    target.hash = '';
    target.search = '';
    allowed.hash = '';
    allowed.search = '';
    return target.protocol === 'file:' && target.href === allowed.href;
  } catch {
    return false;
  }
}
