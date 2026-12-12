'use client';

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, History } from 'lucide-react';
import { appendResult, stageTransfer, takeTransfer, type ImageSession } from '@/lib/image-session';
import { formatBytes, triggerBlobDownload } from '@/lib/image-engine/download';
import { MAX_FILE_BYTES } from '@/lib/image-engine/magic-bytes';
import styles from './SessionWorkspace.module.css';

type Destination = { route: string; label: string };
type WorkspaceProps = { route: string; destinations: Destination[]; children: ReactNode };
const Workspace = createContext<{
  route: string;
  destinations: Destination[];
  session: ImageSession | null;
  release: (file?: File) => void;
  claim: () => File | undefined;
} | null>(null);

export function useImageSession() {
  return useContext(Workspace);
}

export function SessionWorkspace({ route, destinations, children }: WorkspaceProps) {
  const [session, setSession] = useState<ImageSession | null>(null);
  const incoming = useRef<File | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const open = (next: ImageSession) => {
    incoming.current = next.versions[next.index].file;
    setSession(next);
    setRevision(n => n + 1);
  };
  useEffect(() => {
    const transfer = takeTransfer(route);
    if (transfer) open(transfer);
  }, [route]);

  function release(file?: File) {
    if (file && file !== session?.versions[session.index].file) return;
    incoming.current = undefined;
    setSession(null);
  }

  function claim() {
    const file = incoming.current;
    incoming.current = undefined;
    return file;
  }

  return (
    <>
      {session && <VersionPicker session={session} onOpen={open} onForget={() => release()} />}
      <Workspace.Provider key={revision} value={{ session, destinations, route, release, claim }}>
        {children}
      </Workspace.Provider>
    </>
  );
}

function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  if (failed) return <p>Preview unavailable for this format.</p>;
  return url && <img src={url} className={styles.preview + ' tool-checkerboard'} alt="Selected version" onError={() => setFailed(true)} />;
}

function VersionPicker({ session, onOpen, onForget }: {
  session: ImageSession; onOpen: (value: ImageSession) => void; onForget: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const { versions, index } = session;
  const selected = preview ?? index;
  const { file, label } = versions[selected];
  return (
    <div className={styles.history}>
      <span role="status">Editing {versions[index].label.toLowerCase()} · {formatBytes(versions[index].file.size)}</span>
      <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => {
        setPreview(index);
        dialog.current?.showModal();
      }}><History size={16} aria-hidden="true" /> Image history</button>
      <dialog ref={dialog} aria-labelledby={title} className={styles.dialog} onClose={() => setPreview(null)}>
        <h2 id={title}>Image history</h2>
        <p aria-live="polite">{selected+1} of {versions.length} · {label} · {formatBytes(file.size)}</p>
        {preview !== null && <FilePreview key={selected} file={file} />}
        <div className={styles.row}>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!selected} onClick={() => setPreview(selected - 1)}>Undo</button>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={selected === versions.length - 1} onClick={() => setPreview(selected + 1)}>Redo</button>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!selected} onClick={() => setPreview(0)}>Original</button>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => triggerBlobDownload(file, file.name)}>Download version</button>
        </div>
        <p>Opening a version replaces all files and settings in this tool. Clear history to keep only your current work.</p>
        <div className={styles.row}>
          <button type="button" className="tool-btn tool-btn--primary" onClick={() => {
            dialog.current?.close();
            onOpen({ versions, index: selected });
          }}>Open version</button>
          <button type="button" className="tool-btn tool-btn--secondary" onClick={onForget}>Clear history</button>
          <button type="button" className="tool-btn tool-btn--secondary" onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </dialog>
    </div>
  );
}

interface ContinueProps {
  source: File;
  output: () => Promise<{ blob: Blob; filename: string }>;
  disabled?: boolean;
  lossless?: boolean;
}

export function ContinueEditing({ source, output, disabled, lossless }: ContinueProps) {
  const session = useImageSession();
  const router = useRouter();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!session) return null;
  const { route, destinations } = session;
  const current = destinations.find(d => d.route === route);
  const send = async (target: Destination) => {
    setError('');
    setBusy(true);
    try {
      const { blob, filename } = await output();
      if (!dialog.current?.open) return;
      if (!blob.size || blob.size > MAX_FILE_BYTES) throw new Error('Choose a smaller output. The next tool accepts up to 100 MB.');
      const file = new File([blob], filename, { type: blob.type });
      stageTransfer(target.route, appendResult(session.session, source, {file, label: current?.label ?? 'Result'}));
      router.push(target.route);
      dialog.current.close();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not prepare the image. Try downloading it instead.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={styles.next + ' tool-btn tool-btn--secondary tool-btn--sm'}
        disabled={disabled || busy} onClick={() => { setError(''); dialog.current?.showModal(); }}>
        Continue <ArrowRight size={15} aria-hidden="true" />
      </button>
      <dialog ref={dialog} aria-labelledby={title} className={styles.dialog}>
        <h2 id={title}>Continue editing</h2>
        <p>Open just this {lossless ? 'image as a lossless PNG' : 'result'} in another tool. Download any other files first. Recent versions stay in memory in this tab until you leave the workflow or reload.</p>
        <div className={styles.targets}>
          {destinations.filter(d => d.route !== route).map(d => (
            <button type="button" key={d.route} disabled={busy} className="tool-btn tool-btn--secondary" onClick={() => void send(d)}>{d.label}</button>
          ))}
        </div>
        <p role="status">{busy ? 'Preparing image…' : error}</p>
        <button type="button" className="tool-btn tool-btn--secondary" onClick={() => dialog.current?.close()}>Cancel</button>
      </dialog>
    </>
  );
}
