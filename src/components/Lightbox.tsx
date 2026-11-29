import { useEffect, useRef } from 'react';
import { usePhotoUrl } from '../hooks/usePhotoUrl';
import type { Photo } from '../lib/data';
import { formatBytes, timeAgo } from '../lib/format';

interface LightboxProps {
  photo: Photo;
  now: number;
  onClose: () => void;
}

export function Lightbox({ photo, now, onClose }: LightboxProps) {
  const url = usePhotoUrl(photo.path);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={photo.title}
      onClick={onClose}
    >
      <figure className="lightbox__figure" onClick={(event) => event.stopPropagation()}>
        {url ? (
          <img src={url} alt={photo.title} />
        ) : (
          <div className="lightbox__loading">Loading…</div>
        )}
        <figcaption>
          <div>
            <h2>{photo.title}</h2>
            {photo.caption && <p>{photo.caption}</p>}
            <p className="photo__meta">
              {photo.uploaderName ?? 'Someone'} · {timeAgo(photo.createdAt, now)}
              {photo.sizeBytes ? ` · ${formatBytes(photo.sizeBytes)}` : ''}
            </p>
          </div>
          <button ref={closeRef} type="button" className="btn btn--ghost" onClick={onClose}>
            Close
          </button>
        </figcaption>
      </figure>
    </div>
  );
}
