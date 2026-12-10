interface NovaraLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export function NovaraLogo({ size = 'md', showWordmark = true, className = '' }: NovaraLogoProps) {
  const iconDims = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDims} shrink-0`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="novaraPrismA" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="55%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
          <linearGradient id="novaraPrismB" x1="36" y1="6" x2="6" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <rect
          x="2"
          y="2"
          width="36"
          height="36"
          rx="10"
          fill="#0B0C14"
          stroke="url(#novaraPrismA)"
          strokeWidth="1.5"
        />
        <path
          d="M12.5 28.5V11.5L27.5 28.5V11.5"
          stroke="url(#novaraPrismA)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 7.5L23.5 14L20 20L16.5 14L20 7.5Z"
          fill="url(#novaraPrismB)"
          fillOpacity="0.35"
        />
      </svg>
      {showWordmark && (
        <span className={`font-display font-semibold tracking-tight text-slate-900 dark:text-[#F4F5FA] ${textSize}`}>
          NOVARA
        </span>
      )}
    </div>
  );
}
