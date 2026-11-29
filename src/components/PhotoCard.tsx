import { usePhotoUrl } from '../hooks/usePhotoUrl';
import type { Photo } from '../lib/data';
import { timeAgo } from '../lib/format';

interface PhotoCardProps {
  photo: Photo;
  now: number;
  canDelete: boolean;
  deleting: boolean;
  onOpen: (photo: Photo) => void;
  onDelete: (photo: Photo) => void;
}

export function PhotoCard({ photo, now, canDelete, deleting, onOpen, onDelete }: PhotoCardProps) {
  const url = usePhotoUrl(photo.path);

  return (
    <article className={`photo${deleting ? ' photo--deleting' : ''}`}>
      <button type="button" className="photo__frame" onClick={() => onOpen(photo)}>
        {url ? (
          <img src={url} alt={photo.title} loading="lazy" />
        ) : (
          <span className="photo__placeholder" aria-hidden="true" />
        )}
        <span className="visually-hidden">Open {photo.title}</span>
      </button>
      <div className="photo__body">
        <h3 title={photo.title}>{photo.title}</h3>
        <p className="photo__meta">
          {photo.uploaderName ?? 'Someone'} · {timeAgo(photo.createdAt, now)}
        </p>
        {canDelete && (
          <button
            type="button"
            className="btn btn--danger-ghost btn--small photo__delete"
            onClick={() => onDelete(photo)}
            disabled={deleting}
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        )}
      </div>
    </article>
  );
}
