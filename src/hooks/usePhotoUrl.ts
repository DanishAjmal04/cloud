import { getUrl } from 'aws-amplify/storage';
import { useEffect, useState } from 'react';

/** Signs a short-lived S3 URL for a photo path (signed locally, no network call). */
export function usePhotoUrl(path: string): string | null {
  const [url, setUrl] = useState<{ path: string; href: string } | null>(null);
  useEffect(() => {
    let active = true;
    getUrl({ path, options: { expiresIn: 3600 } })
      .then(({ url: signed }) => active && setUrl({ path, href: signed.toString() }))
      .catch(() => active && setUrl(null));
    return () => {
      active = false;
    };
  }, [path]);
  return url?.path === path ? url.href : null;
}
