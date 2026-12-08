const folderSegment = /^\.?[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;

function normalizeDirectory(path: string): string | null {
  if (path === '' || path === '/') return '/';
  // Restrict the path to literal folder names, so neither HTML nor a URL
  // parser (or an intermediary that decodes %) can reinterpret the input.
  if (!path.startsWith('/') || /[^A-Za-z0-9._/-]/.test(path)) return null;
  const segments = path.slice(1).replace(/\/$/, '').split('/');
  return segments.every((segment) => folderSegment.test(segment)) ? '/' + segments.join('/') + '/' : null;
}

export function getFaviconInstallation(path: string) {
  const directory = normalizeDirectory(path);
  if (directory === null) return null;
  // Keep the existing root manifest URLs. For other installs, the manifest
  // resolves the filenames against its own URL, not against the current page.
  const iconPath = directory === '/' ? '/' : './';
  return {
    directory,
    html: [
      '<link rel="icon" href="' + directory + 'favicon.ico" sizes="48x48">',
      '<link rel="icon" href="' + directory + 'favicon.svg" type="image/svg+xml">',
      '<link rel="icon" href="' + directory + 'favicon-48x48.png" sizes="48x48" type="image/png">',
      '<link rel="icon" href="' + directory + 'favicon-32x32.png" sizes="32x32" type="image/png">',
      '<link rel="icon" href="' + directory + 'favicon-16x16.png" sizes="16x16" type="image/png">',
      '<link rel="apple-touch-icon" href="' + directory + 'apple-touch-icon.png">',
      '<link rel="manifest" href="' + directory + 'site.webmanifest">',
    ].join('\n'),
    manifestIcons: [
      { src: iconPath + 'android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: iconPath + 'android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
      {
        src: iconPath + 'android-chrome-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
