import React from 'react';

interface MediarulezLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
  wordmarkClassName?: string;
}

export const MediarulezLogo: React.FC<MediarulezLogoProps> = ({
  size = 28,
  showWordmark = true,
  className = '',
  wordmarkClassName = '',
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="mrNavBlue" x1="12" y1="50" x2="52" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1A6DFF" />
            <stop offset="55%" stopColor="#4E95FF" />
            <stop offset="100%" stopColor="#8CC0FF" />
          </linearGradient>
          <linearGradient id="mrNavInk" x1="12" y1="14" x2="46" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0B0F19" />
            <stop offset="100%" stopColor="#1E2C47" />
          </linearGradient>
        </defs>
        <path
          d="M11 49L21.5 16.8C22.5 13.7 26.8 13.5 28.1 16.5L34.4 30.6L41.9 16.4C43.4 13.6 47.6 14 48.5 17.1L52.2 49H43.4L40.5 30.2L34.1 41.8C33 43.9 30 43.8 29 41.7L23.1 29.7L19.6 49H11Z"
          fill="url(#mrNavInk)"
        />
        <path
          d="M27.2 32.1C30.4 24.6 36.2 18.2 44.7 14.9C47.2 14 49.4 16.3 48.3 18.8C44.5 27.1 38.1 33.8 29.8 37.5C27.7 38.5 26.2 34.4 27.2 32.1Z"
          fill="url(#mrNavBlue)"
          opacity="0.95"
        />
      </svg>
      {showWordmark && (
        <span
          className={`font-display text-[1.125rem] font-semibold tracking-[-0.025em] text-[#0B0F19] ${wordmarkClassName}`}
        >
          Mediarulez
        </span>
      )}
    </span>
  );
};
