import React from 'react';
import { Download, Upload } from 'lucide-react';

export type NavSection =
  | 'uploads'
  | 'overview'
  | 'trends'
  | 'mom'
  | 'insights'
  | 'inventory'
  | 'matrix';

interface HeaderProps {
  activeSection: NavSection;
  hasData: boolean;
  isExporting: boolean;
  onNavigate: (section: NavSection) => void;
  onPrimaryAction: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeSection,
  hasData,
  isExporting,
  onNavigate,
  onPrimaryAction,
}) => {
  const navItems: Array<{ id: NavSection; label: string }> = [
    { id: 'uploads', label: 'Data Sources' },
    { id: 'overview', label: 'Overview' },
    { id: 'trends', label: 'Trends' },
    { id: 'mom', label: 'MoM Analytics' },
    { id: 'insights', label: 'Insights' },
    { id: 'inventory', label: 'Inventory' },
    { id: 'matrix', label: 'Growth Matrix' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div
        className="h-1 w-full bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#0284C7]"
        aria-hidden="true"
      />
      <div className="max-w-[1360px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('uploads');
          }}
          className="flex items-center gap-2.5 text-slate-900 no-underline whitespace-nowrap shrink-0"
        >
          <svg
            width="30"
            height="30"
            viewBox="0 0 512 512"
            className="rounded-lg shrink-0"
            aria-hidden="true"
          >
            <rect width="512" height="512" rx="112" fill="#1D4ED8" />
            <text
              x="256"
              y="320"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight="bold"
              fontSize="210"
              textAnchor="middle"
            >
              <tspan fill="#FFFFFF">blink</tspan>
              <tspan fill="#7DD3FC">it</tspan>
            </text>
          </svg>
          <span className="text-lg font-bold tracking-tight text-[#1E3A8A] whitespace-nowrap shrink-0">
            Blinkit Merger 2026
          </span>
        </a>

        {/* Zone 2: 5 concise single-line navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1.5 bg-transparent border-0 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-[#1D4ED8] font-bold'
                    : 'text-slate-600 hover:text-[#1E3A8A]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[1px] h-0.5 bg-[#1D4ED8] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            className="btn-primary"
            disabled={hasData && isExporting}
            onClick={onPrimaryAction}
          >
            {hasData ? (
              <>
                <Download size={15} />
                <span>{isExporting ? 'Exporting...' : 'Export Master Report'}</span>
              </>
            ) : (
              <>
                <Upload size={15} />
                <span>Upload Reports</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
