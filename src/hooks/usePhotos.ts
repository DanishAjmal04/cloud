import { useEffect, useState } from 'react';
import { dataClient, type Photo, sortNewestFirst } from '../lib/data';
import { errorMessage } from '../lib/format';

interface PhotosState {
  photos: Photo[];
  loading: boolean;
  error: string | null;
}

/**
 * Live list of photos from AppSync. observeQuery lists every page, then keeps
 * the list in sync through GraphQL subscriptions (create/update/delete).
 */
export function usePhotos(): PhotosState {
  const [state, setState] = useState<PhotosState>({ photos: [], loading: true, error: null });

  useEffect(() => {
    const subscription = dataClient()
      .models.Photo.observeQuery()
      .subscribe({
        next: ({ items, isSynced }) =>
          setState({
            photos: sortNewestFirst(items),
            loading: !isSynced && items.length === 0,
            error: null,
          }),
        error: (err: unknown) =>
          setState((prev) => ({ ...prev, loading: false, error: errorMessage(err) })),
      });
    return () => subscription.unsubscribe();
  }, []);

  return state;
}
