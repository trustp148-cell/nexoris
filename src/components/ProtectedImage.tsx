import React, { useEffect, useState } from 'react';
import { fetchAuthenticatedBlobUrl } from '../lib/api';

interface ProtectedImageProps {
  src: string;
  alt: string;
  className?: string;
}

export const ProtectedImage: React.FC<ProtectedImageProps> = ({ src, alt, className }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);

    if (!src) {
      setBlobUrl(null);
      return;
    }

    if (!src.startsWith('/api/files/')) {
      setBlobUrl(src);
      return;
    }

    fetchAuthenticatedBlobUrl(src)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 ${className ?? ''}`}
      >
        Protected file unavailable
      </div>
    );
  }

  if (!blobUrl) {
    return (
      <div className={`animate-pulse bg-slate-200 dark:bg-slate-800 ${className ?? ''}`} />
    );
  }

  return <img src={blobUrl} alt={alt} className={className} />;
};
