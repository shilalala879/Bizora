import {useState} from 'react';
import {Eye, EyeOff} from 'lucide-react';
import {formatMoney} from '../../lib/inventoryMath';

export function BalanceCard({
  businessName,
  cashBalance,
  inventoryValuation,
  currencySymbol = '₹',
  financialYearLabel,
  invoiceCount,
}: {
  businessName: string;
  cashBalance: number;
  inventoryValuation: number;
  currencySymbol?: string;
  financialYearLabel: string;
  invoiceCount: number;
}) {
  const [showInventoryMode, setShowInventoryMode] = useState(false);
  const [hiddenAmount, setHiddenAmount] = useState(false);

  const displayedAmount = showInventoryMode ? inventoryValuation : cashBalance;
  const activeLabel = showInventoryMode ? 'Inventory Value (WAC)' : 'Cash Balance';

  return (
    <div className="bizora-balance-card bizora-card-hover relative flex min-h-[156px] flex-col justify-between overflow-hidden rounded-2xl p-5 text-white">
      {/* Subtle curved fintech contour pattern */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 180"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-25 select-none"
      >
        <path
          d="M-20,140 C65,75 155,165 245,85 C285,50 315,65 340,45"
          fill="none"
          stroke="#84E01A"
          strokeWidth="1.4"
          strokeOpacity="0.45"
        />
        <path
          d="M-20,165 C80,105 170,185 265,112 C295,88 320,98 340,85"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1"
          strokeOpacity="0.28"
        />
        <circle cx="272" cy="34" r="56" fill="#84E01A" fillOpacity="0.06" />
      </svg>

      {/* Top row: Business name + toggle */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-white">
            {businessName}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHiddenAmount((prev) => !prev)}
            aria-label={hiddenAmount ? 'Show balance amount' : 'Hide balance amount'}
            title={hiddenAmount ? 'Show amount' : 'Hide amount'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/85 transition-colors hover:bg-white/20"
          >
            {hiddenAmount ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={showInventoryMode}
            aria-label="Toggle between Cash Balance and Inventory Value"
            onClick={() => setShowInventoryMode((prev) => !prev)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-white/20 transition-colors ${
              showInventoryMode ? 'bg-[#84E01A]' : 'bg-white/15'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full transition-transform ${
                showInventoryMode
                  ? 'translate-x-5.5 bg-[#0B3B2E]'
                  : 'translate-x-1 bg-white'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Bottom row: Cash Balance + Meta */}
      <div className="relative z-10 mt-6 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#D6E8E1]">{activeLabel}</p>
          <p className="mt-1 truncate font-display text-2xl font-semibold tracking-tight text-white tabular-nums sm:text-[26px]">
            {hiddenAmount ? `${currencySymbol} ••••••` : formatMoney(displayedAmount, currencySymbol)}
          </p>
        </div>
        <div className="shrink-0 text-right text-[11px] leading-tight text-[#B5D1C7]">
          <p>{financialYearLabel}</p>
          <p className="mt-0.5 tabular-nums">
            {invoiceCount} {invoiceCount === 1 ? 'invoice' : 'invoices'}
          </p>
        </div>
      </div>
    </div>
  );
}
