export interface Revision {
  file: File;
  label: string;
}

export interface ImageSession {
  versions: Revision[];
  index: number;
}

export function appendResult(session: ImageSession | null, input: File, result: Revision): ImageSession {
  const versions = session && session.versions[session.index].file === input
    ? session.versions.slice(0, session.index + 1)
    : [{ file: input, label: 'Original' }];
  versions.push(result);

  // Keep the original and current file. Evict older intermediate blobs first.
  let bytes = versions.reduce((sum, step) => sum + step.file.size, 0);
  while (versions.length > 2 && (versions.length > 6 || bytes > 96 * 1024 * 1024)) {
    bytes -= versions.splice(1, 1)[0].file.size;
  }
  return { versions, index: versions.length - 1 };
}

// One-shot handoff across a Next.js client navigation. Files and their names
// never appear in history.state, URLs, persistent stores or server requests.
let pending: { route: string; session: ImageSession } | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;

export function stageTransfer(route: string, session: ImageSession) {
  clearTimeout(expiry);
  pending = { route, session };
  expiry = setTimeout(() => { pending = null; }, 30_000);
}

export function takeTransfer(route: string) {
  clearTimeout(expiry);
  const result = pending?.route === route ? pending.session : null;
  pending = null;
  return result;
}
