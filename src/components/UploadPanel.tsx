import { uploadData } from 'aws-amplify/storage';
import { type DragEvent, type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { PHOTO_PREFIX } from '../../amplify/constants';
import { dataClient } from '../lib/data';
import { errorMessage, formatBytes } from '../lib/format';
import { useSession } from '../session/context';

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];

type Status = 'idle' | 'uploading' | 'saving' | 'error';

function titleFromFile(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .slice(0, 80);
}

function safeFileName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(-80);
}

export function UploadPanel({ onUploaded }: { onUploaded?: () => void }) {
  const session = useSession();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const previewRef = useRef<string | null>(null);

  // Object URLs are created in event handlers and released here and on unmount.
  function setPreviewUrl(next: string | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = next;
    setPreview(next);
  }
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const busy = status === 'uploading' || status === 'saving';

  function choose(next: File | undefined) {
    setError(null);
    if (!next) return;
    if (!ACCEPTED.includes(next.type)) {
      setError('Please choose a JPEG, PNG, GIF, WebP or AVIF image.');
      return;
    }
    if (next.size > MAX_BYTES) {
      setError(`That file is ${formatBytes(next.size)}. The limit is ${formatBytes(MAX_BYTES)}.`);
      return;
    }
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
    setTitle((current) => current || titleFromFile(next.name));
  }

  function reset() {
    setFile(null);
    setPreviewUrl(null);
    setTitle('');
    setCaption('');
    setProgress(0);
    setStatus('idle');
    if (inputRef.current) inputRef.current.value = '';
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setError(null);
    setStatus('uploading');
    setProgress(0);

    try {
      // 1. Upload the image to S3 under the caller's identity folder.
      const { path } = await uploadData({
        path: ({ identityId }) =>
          `${PHOTO_PREFIX}${identityId}/${Date.now()}-${safeFileName(file.name)}`,
        data: file,
        options: {
          contentType: file.type,
          onProgress: ({ transferredBytes, totalBytes }) => {
            if (totalBytes) setProgress(Math.round((transferredBytes / totalBytes) * 100));
          },
        },
      }).result;

      // 2. Save the metadata through the GraphQL API.
      setStatus('saving');
      const { errors } = await dataClient().models.Photo.create({
        title: title.trim() || titleFromFile(file.name) || 'Untitled',
        caption: caption.trim() || null,
        path,
        uploaderName: session.displayName,
        contentType: file.type,
        sizeBytes: file.size,
      });
      if (errors?.length) throw new Error(errorMessage(errors));

      reset();
      onUploaded?.();
    } catch (err) {
      setStatus('error');
      setError(errorMessage(err));
    }
  }

  return (
    <form className="card upload" onSubmit={onSubmit} aria-busy={busy}>
      <label
        htmlFor={inputId}
        className={`dropzone${dragging ? ' dropzone--active' : ''}${preview ? ' dropzone--filled' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {preview ? (
          <img src={preview} alt="Selected file preview" />
        ) : (
          <span className="dropzone__hint">
            <strong>Drop an image here</strong>
            <span>or click to browse · up to {formatBytes(MAX_BYTES)}</span>
          </span>
        )}
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept={ACCEPTED.join(',')}
          className="visually-hidden"
          onChange={(event) => choose(event.target.files?.[0])}
          disabled={busy}
        />
      </label>

      <div className="upload__fields">
        <h2>Upload a photo</h2>
        <label className="field">
          <span>Title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder="Sunset over the harbour"
            disabled={busy}
            required
          />
        </label>
        <label className="field">
          <span>
            Caption <em>(optional)</em>
          </span>
          <textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            maxLength={280}
            rows={3}
            placeholder="Where was it taken? What's the story?"
            disabled={busy}
          />
        </label>

        {busy && (
          <div
            className="progress"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="progress__bar"
              style={{ width: `${status === 'saving' ? 100 : progress}%` }}
            />
            <span>{status === 'saving' ? 'Saving details…' : `Uploading ${progress}%`}</span>
          </div>
        )}
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}

        <div className="upload__actions">
          {file && !busy && (
            <button type="button" className="btn btn--ghost" onClick={reset}>
              Clear
            </button>
          )}
          <button type="submit" className="btn btn--primary" disabled={!file || busy}>
            {busy ? 'Uploading…' : 'Upload photo'}
          </button>
        </div>
      </div>
    </form>
  );
}
