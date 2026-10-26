import { useState, type CSSProperties, type ReactNode } from 'react';

interface LogoLoopProps {
  size: number;
  borderRadius?: number;
  fallback: ReactNode;
  style?: CSSProperties;
}

/**
 * The BiliRoute brand mark — a small, silent, looping video (`/Biliroute_LogoLoop.webm`, served
 * from `public/`), used everywhere the app shows its own logo as a decorative badge. Falls back
 * to the given icon if the video fails to load/decode, so a logo spot never renders as a blank gap.
 */
export function LogoLoop({ size, borderRadius, fallback, style }: LogoLoopProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        style={{
          width: size,
          height: size,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius,
          ...style,
        }}
      >
        {fallback}
      </div>
    );
  }

  return (
    <video
      src="/Biliroute_LogoLoop.webm"
      autoPlay
      loop
      muted
      playsInline
      onError={() => setFailed(true)}
      style={{
        width: size,
        height: size,
        objectFit: 'cover',
        borderRadius,
        ...style,
      }}
    />
  );
}
