import {useId} from 'react';

export type AmbientSceneVariant =
  | 'dashboard'
  | 'intelligence'
  | 'inventory'
  | 'transactions'
  | 'finance'
  | 'settings'
  | 'auth';

export function resolveSceneVariant(pathname: string): AmbientSceneVariant {
  if (pathname === '/intelligence') return 'intelligence';
  if (
    pathname === '/products' ||
    pathname.startsWith('/products/') ||
    pathname === '/inventory' ||
    pathname === '/services' ||
    pathname === '/categories'
  ) {
    return 'inventory';
  }
  if (
    pathname === '/sales' ||
    pathname.startsWith('/sales/') ||
    pathname === '/purchases' ||
    pathname.startsWith('/purchases/') ||
    pathname === '/customers' ||
    pathname.startsWith('/customers/') ||
    pathname === '/suppliers' ||
    pathname.startsWith('/suppliers/')
  ) {
    return 'transactions';
  }
  if (
    pathname === '/reports' ||
    pathname === '/gst-reports' ||
    pathname === '/expenses' ||
    pathname === '/staff'
  ) {
    return 'finance';
  }
  if (pathname === '/settings' || pathname === '/profile') {
    return 'settings';
  }
  if (pathname === '/login' || pathname === '/signup' || pathname === '/onboarding') {
    return 'auth';
  }
  return 'dashboard';
}

type SceneProfile = {
  orbOpacity: string;
  showGrid: boolean;
  gridOpacity: string;
  showDots: boolean;
  showNodes: boolean;
  showWaves: boolean;
  waveOpacity: string;
};

const SCENE_PROFILES: Record<AmbientSceneVariant, SceneProfile> = {
  dashboard: {
    orbOpacity: 'opacity-85 dark:opacity-100',
    showGrid: true,
    gridOpacity: 'opacity-55 dark:opacity-65',
    showDots: true,
    showNodes: true,
    showWaves: true,
    waveOpacity: 'opacity-55 dark:opacity-75',
  },
  intelligence: {
    orbOpacity: 'opacity-100',
    showGrid: true,
    gridOpacity: 'opacity-65 dark:opacity-80',
    showDots: true,
    showNodes: true,
    showWaves: true,
    waveOpacity: 'opacity-80 dark:opacity-100',
  },
  inventory: {
    orbOpacity: 'opacity-40 dark:opacity-55',
    showGrid: false,
    gridOpacity: 'opacity-0',
    showDots: false,
    showNodes: false,
    showWaves: false,
    waveOpacity: 'opacity-0',
  },
  transactions: {
    orbOpacity: 'opacity-55 dark:opacity-70',
    showGrid: false,
    gridOpacity: 'opacity-0',
    showDots: true,
    showNodes: false,
    showWaves: false,
    waveOpacity: 'opacity-0',
  },
  finance: {
    orbOpacity: 'opacity-70 dark:opacity-85',
    showGrid: true,
    gridOpacity: 'opacity-40 dark:opacity-50',
    showDots: true,
    showNodes: false,
    showWaves: false,
    waveOpacity: 'opacity-0',
  },
  settings: {
    orbOpacity: 'opacity-40 dark:opacity-50',
    showGrid: false,
    gridOpacity: 'opacity-0',
    showDots: false,
    showNodes: false,
    showWaves: false,
    waveOpacity: 'opacity-0',
  },
  auth: {
    orbOpacity: 'opacity-90 dark:opacity-100',
    showGrid: true,
    gridOpacity: 'opacity-65 dark:opacity-75',
    showDots: true,
    showNodes: true,
    showWaves: true,
    waveOpacity: 'opacity-65 dark:opacity-85',
  },
};

export function AuroraBackground({variant = 'dashboard'}: {variant?: AmbientSceneVariant}) {
  const uid = useId().replace(/:/g, '');
  const gridPatternId = `bizora-grid-${uid}`;
  const dotPatternId = `bizora-dots-${uid}`;
  const waveGradPrimaryId = `bizora-wave-a-${uid}`;
  const waveGradSecondaryId = `bizora-wave-b-${uid}`;
  const profile = SCENE_PROFILES[variant];

  return (
    <div
      aria-hidden="true"
      className={`no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none bizora-app-backdrop bizora-app-backdrop--${variant}`}
    >
      {/* Corner Ambient Glow Orbs */}
      <div className={`absolute inset-0 transition-opacity duration-500 ${profile.orbOpacity}`}>
        <div className="bizora-orb-a absolute -top-44 -left-36 h-[32rem] w-[32rem] rounded-full blur-3xl sm:h-[40rem] sm:w-[40rem]" />
        <div
          className={`bizora-orb-b absolute -top-36 -right-40 rounded-full blur-3xl ${
            variant === 'intelligence'
              ? 'h-[36rem] w-[36rem] sm:h-[46rem] sm:w-[46rem]'
              : 'h-[28rem] w-[28rem] sm:h-[38rem] sm:w-[38rem]'
          }`}
        />
        <div className="bizora-orb-c absolute -bottom-48 left-1/3 h-[30rem] w-[30rem] -translate-x-1/2 rounded-full blur-3xl sm:h-[40rem] sm:w-[40rem]" />
      </div>

      {/* Subtle Geometric Grid & Scattered Dot Matrix */}
      {(profile.showGrid || profile.showDots || profile.showNodes) && (
        <svg
          className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${profile.gridOpacity}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {profile.showGrid && (
              <pattern id={gridPatternId} width="56" height="56" patternUnits="userSpaceOnUse">
                <path
                  d="M 56 0 L 0 0 0 56"
                  fill="none"
                  stroke="var(--bizora-grid-stroke)"
                  strokeWidth="1"
                />
              </pattern>
            )}
            {profile.showDots && (
              <pattern id={dotPatternId} width="28" height="28" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="var(--bizora-dot-fill)" />
              </pattern>
            )}
          </defs>

          {profile.showGrid && <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />}
          {profile.showDots && (
            <rect width="100%" height="100%" fill={`url(#${dotPatternId})`} opacity="0.55" />
          )}

          {profile.showNodes && (
            <g stroke="var(--bizora-grid-stroke)" strokeWidth="1" fill="none" opacity="0.85">
              <path d="M 120 90 L 340 180 L 620 110 L 940 220" />
              <path d="M 780 60 L 1060 150 L 1320 95" />
              <circle cx="340" cy="180" r="2.2" fill="var(--bizora-dot-fill)" stroke="none" />
              <circle cx="620" cy="110" r="2.2" fill="var(--bizora-dot-fill)" stroke="none" />
              <circle cx="1060" cy="150" r="2.2" fill="var(--bizora-dot-fill)" stroke="none" />
            </g>
          )}
        </svg>
      )}

      {/* Smooth Curved Abstract Light Waves */}
      {profile.showWaves && (
        <svg
          viewBox="0 0 1440 520"
          preserveAspectRatio="none"
          className={`bizora-wave-motion absolute top-0 left-0 h-[56vh] w-[108%] -translate-x-[4%] transition-opacity duration-500 ${profile.waveOpacity}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={waveGradPrimaryId} x1="0%" y1="0%" x2="100%" y2="25%">
              <stop offset="0%" stopColor="rgba(132, 224, 26, 0.16)" />
              <stop offset="50%" stopColor="rgba(31, 77, 64, 0.18)" />
              <stop offset="100%" stopColor="rgba(16, 185, 129, 0.16)" />
            </linearGradient>
            <linearGradient id={waveGradSecondaryId} x1="100%" y1="0%" x2="0%" y2="40%">
              <stop offset="0%" stopColor="rgba(132, 224, 26, 0.18)" />
              <stop offset="55%" stopColor="rgba(31, 77, 64, 0.14)" />
              <stop offset="100%" stopColor="rgba(16, 185, 129, 0.12)" />
            </linearGradient>
          </defs>
          <path
            d="M0,180 C260,90 480,260 760,175 C1040,90 1230,220 1440,130 L1440,0 L0,0 Z"
            fill={`url(#${waveGradPrimaryId})`}
            opacity="0.32"
          />
          <path
            d="M0,255 C320,310 560,135 890,220 C1140,285 1300,190 1440,235"
            fill="none"
            stroke={`url(#${waveGradSecondaryId})`}
            strokeWidth="2"
            opacity="0.65"
          />
          <path
            d="M0,295 C380,210 690,320 1010,235 C1210,182 1345,255 1440,215"
            fill="none"
            stroke={`url(#${waveGradPrimaryId})`}
            strokeWidth="1.25"
            opacity="0.45"
          />
        </svg>
      )}
    </div>
  );
}

export function AuroraSectionWave({className = ''}: {className?: string}) {
  const uid = useId().replace(/:/g, '');
  const gradId = `bizora-section-wave-${uid}`;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 220"
      preserveAspectRatio="none"
      className={`no-print pointer-events-none absolute inset-0 h-full w-full select-none ${className}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="rgba(132, 224, 26, 0.18)" />
          <stop offset="50%" stopColor="rgba(31, 77, 64, 0.16)" />
          <stop offset="100%" stopColor="rgba(16, 185, 129, 0.18)" />
        </linearGradient>
      </defs>
      <path
        d="M0,155 C190,80 390,195 600,115 C690,82 750,105 800,88 L800,220 L0,220 Z"
        fill={`url(#${gradId})`}
        opacity="0.34"
      />
      <path
        d="M0,130 C220,185 430,65 660,130 C725,148 765,128 800,120"
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="1.5"
        opacity="0.65"
      />
    </svg>
  );
}
