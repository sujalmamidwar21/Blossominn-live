import React, { useState } from 'react';
import { BedDouble } from 'lucide-react';

interface RoomPhotoProps {
  src?: string | null;
  alt: string;
  className?: string;
  isBanner?: boolean;
  eager?: boolean;
}

/**
 * Displays Blossom Inn photography with clean 16:9 crop framing so mobile screenshot
 * letterbox borders are clipped cleanly, plus a styled fallback if an asset fails.
 */
export const RoomPhoto: React.FC<RoomPhotoProps> = ({
  src,
  alt,
  className = '',
  isBanner = false,
  eager = false,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-stone-200 to-stone-300 text-stone-600 dark:from-stone-800 dark:to-stone-900 dark:text-stone-400 ${className}`}
      >
        <BedDouble className="h-8 w-8 opacity-60" />
        <span className="mt-2 px-3 text-center text-xs font-medium">{alt}</span>
      </div>
    );
  }

  const isPhoneScreenshot = src.includes('Screenshot_');

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
      className={`object-cover ${
        isPhoneScreenshot
          ? isBanner
            ? 'object-[50%_49.5%] scale-[1.14] origin-[50%_49.5%]'
            : 'object-[50%_47.5%] scale-[1.12] origin-[50%_47.5%]'
          : 'object-center'
      } ${className}`}
    />
  );
};
