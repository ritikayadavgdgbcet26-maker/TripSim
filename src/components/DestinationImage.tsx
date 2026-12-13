import { useState } from 'react';
import { IMAGE_ASSETS } from '../data/presets';
import type { ImageKey } from '../types/trip';

interface DestinationImageProps {
  imageKey: ImageKey | 'hero';
  alt: string;
  className?: string;
}

export function DestinationImage({ imageKey, alt, className = '' }: DestinationImageProps) {
  const [failed, setFailed] = useState(false);
  const src = IMAGE_ASSETS[imageKey] ?? IMAGE_ASSETS.default;

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`bg-gradient-to-br from-light-primary/20 via-light-surface-variant to-light-secondary/15 flex items-center justify-center text-light-primary ${className}`}
      >
        <span className="material-symbols-outlined text-4xl opacity-60" aria-hidden="true">
          landscape
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
