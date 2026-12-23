/**
 * Which built files the phone saves for offline use: the page, code, styles, icons and the fonts for
 * English and Croatian. The other alphabets and the older .woff copies are left out.
 */
export function precacheList(files: string[]): string[] {
  return files
    .filter((f) => {
      if (f === 'sw.js' || f.endsWith('.map') || f.endsWith('.woff')) return false;
      if (f.endsWith('.woff2')) return /-latin(-ext)?-\d+-/.test(f);
      return true;
    })
    .sort();
}
