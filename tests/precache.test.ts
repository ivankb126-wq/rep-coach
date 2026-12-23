import { describe, expect, it } from 'vitest';
import { precacheList } from '../sw/precache';

describe('files saved for offline use', () => {
  it('keeps the app and the English and Croatian fonts, and leaves out the rest', () => {
    expect(
      precacheList([
        'sw.js',
        'index.html',
        'assets/index-abc.js',
        'assets/index-abc.js.map',
        'assets/index-abc.css',
        'assets/inter-latin-400-normal-x.woff2',
        'assets/inter-latin-400-normal-x.woff',
        'assets/inter-latin-ext-400-normal-x.woff2',
        'assets/inter-cyrillic-ext-400-normal-x.woff2',
        'assets/space-grotesk-latin-700-normal-x.woff2',
        'icon-192.png',
        'manifest.webmanifest',
      ]),
    ).toEqual([
      'assets/index-abc.css',
      'assets/index-abc.js',
      'assets/inter-latin-400-normal-x.woff2',
      'assets/inter-latin-ext-400-normal-x.woff2',
      'assets/space-grotesk-latin-700-normal-x.woff2',
      'icon-192.png',
      'index.html',
      'manifest.webmanifest',
    ]);
  });
});
