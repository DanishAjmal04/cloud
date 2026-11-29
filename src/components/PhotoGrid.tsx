import { remove } from 'aws-amplify/storage';
import { useCallback, useState } from 'react';
import { useNow } from '../hooks/useNow';
import { dataClient, type Photo } from '../lib/data';
import { errorMessage } from '../lib/format';
import { ownsPhoto, useSession } from '../session/context';
import { Lightbox } from './Lightbox';
import { PhotoCard } from './PhotoCard';

interface PhotoGridProps {
  photos: Photo[];
  loading: boolean;
  emptyTitle: string;
  emptyHint: string;
}

export function PhotoGrid({ photos, loading, emptyTitle, emptyHint }: PhotoGridProps) {
  const session = useSession();
  const now = useNow();
  const [open, setOpen] = useState<Photo | null>(null);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);

  async function onDelete(photo: Photo) {
    const mine = ownsPhoto(photo.owner, session);
    const prompt = mine
      ? `Delete “${photo.title}”? This cannot be undone.`
      : `Delete “${photo.title}” by ${photo.uploaderName ?? 'another user'} as an admin? This cannot be undone.`;
    if (!window.confirm(prompt)) return;

    setError(null);
    setDeleting((prev) => new Set(prev).add(photo.id));
    try {
      await remove({ path: photo.path });
      const { errors } = await dataClient().models.Photo.delete({ id: photo.id });
      if (errors?.length) throw new Error(errorMessage(errors));
    } catch (err) {
      setError(`Could not delete “${photo.title}”: ${errorMessage(err)}`);
    } finally {
      setDeleting((prev) => {
        const next = new Set(prev);
        next.delete(photo.id);
        return next;
      });
    }
  }

  if (loading) {
    return (
      <div className="grid" aria-busy="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="photo photo--skeleton" />
        ))}
      </div>
    );
  }

  return (
    <>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {photos.length === 0 ? (
        <div className="empty">
          <h3>{emptyTitle}</h3>
          <p>{emptyHint}</p>
        </div>
      ) : (
        <div className="grid">
          {photos.map((photo) => (
            <PhotoCard
              key={photo.id}
              photo={photo}
              now={now}
              canDelete={session.isAdmin || ownsPhoto(photo.owner, session)}
              deleting={deleting.has(photo.id)}
              onOpen={setOpen}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
      {open && <Lightbox photo={open} now={now} onClose={close} />}
    </>
  );
}
