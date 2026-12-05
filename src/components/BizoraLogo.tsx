export function BizoraLogo({
  tone = 'auto',
  size = 'md',
}: {
  tone?: 'auto' | 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
}) {
  const iconSize = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-9 w-9' : 'h-8 w-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';
  const textColor =
    tone === 'light'
      ? 'text-white'
      : tone === 'dark'
        ? 'text-[#0F1F1A]'
        : 'text-[#0F1F1A] dark:text-[#ECF5F1]';

  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap select-none">
      <span
        aria-hidden="true"
        className={`inline-flex ${iconSize} shrink-0 items-center justify-center rounded-[10px] bg-[#0B3B2E] text-[#84E01A] shadow-xs ring-1 ring-[#84E01A]/25`}
      >
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
          <path
            d="M12 2.5L13.9 8.1L19.5 6.4L15.9 11.1L21.5 12L15.9 12.9L19.5 17.6L13.9 15.9L12 21.5L10.1 15.9L4.5 17.6L8.1 12.9L2.5 12L8.1 11.1L4.5 6.4L10.1 8.1L12 2.5Z"
            fill="currentColor"
          />
          <circle cx="12" cy="12" r="2.2" fill="#0B3B2E" />
        </svg>
      </span>
      <span className={`font-display ${textSize} font-bold tracking-tight ${textColor}`}>
        Bizora
      </span>
    </span>
  );
}
