import assert from 'node:assert/strict';
import test from 'node:test';
import { getFaviconInstallation } from '../src/lib/favicon-install.ts';

const htmlFiles = [
  'favicon.ico', 'favicon.svg', 'favicon-48x48.png', 'favicon-32x32.png',
  'favicon-16x16.png', 'apple-touch-icon.png', 'site.webmanifest',
];
const iconFiles = [
  'android-chrome-192x192.png', 'android-chrome-512x512.png', 'android-chrome-maskable-512x512.png',
];

for (const [input, directory] of [
  ['', '/'], ['/', '/'], ['/my-project', '/my-project/'],
  ['/my-project/icons/', '/my-project/icons/'], ['/.well-known/brand.v1', '/.well-known/brand.v1/'],
]) {
  test('resolves all seven tags and three manifest icons for ' + JSON.stringify(input), () => {
    const installation = getFaviconInstallation(input);
    assert.equal(installation.directory, directory);
    const links = [...installation.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(links, htmlFiles.map((file) => directory + file));
    for (const page of ['https://example.github.io/', 'https://example.github.io/my-project/guide/deep.html']) {
      assert.deepEqual(links.map((link) => new URL(link, page).pathname), htmlFiles.map((file) => directory + file));
      const manifestUrl = new URL(links.at(-1), page);
      assert.deepEqual(
        installation.manifestIcons.map((icon) => new URL(icon.src, manifestUrl).pathname),
        iconFiles.map((file) => directory + file)
      );
    }
    assert.deepEqual(installation.manifestIcons.map((icon) => icon.src),
      iconFiles.map((file) => (directory === '/' ? '/' : './') + file));
    assert.equal(installation.manifestIcons[2].purpose, 'maskable');
  });
}

test('refuses anything the browser or server could interpret as something other than a literal directory', () => {
  for (const path of [
    '//', '//not-same.example', '/my-project//icons', '/my-project//', 'my-project',
    'https://not-same.example', 'javascript:alert(1)', '/a\\b', '/a%2fb',
    '/../a', '/a/./b', '/a/..', '/a./', '/a/%2e%2e', '/a/%252e%252e',
    '/a?part=b', '/a#section', '/a%', '/a%GG', '/a%C0%AF', '/valid%20folder',
    '/a b', '/a ', ' /a', '/a\n', '/a\t', '/a\u0000b', '/a\uFF0Fb',
    '/a" onload="bad', '/a<bad>', '/a&#47;b',
  ]) {
    assert.equal(getFaviconInstallation(path), null, JSON.stringify(path));
  }
});
