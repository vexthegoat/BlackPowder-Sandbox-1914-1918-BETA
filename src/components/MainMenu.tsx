import { Play, Settings } from 'lucide-react';

interface MainMenuProps {
  onPlayClick: () => void;
  onSettingsClick: () => void;
}

export function MainMenu({ onPlayClick, onSettingsClick }: MainMenuProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-12">
      {/* Subtle top-left editorial scrim so title stays high-contrast over 3D tour */}
      <div className="pointer-events-auto max-w-xl bg-[#111315]/82 p-7 border border-[#c29b57]/30 shadow-2xl">
        {/* Bespoke inline SVG WW1 Crest Emblem */}
        <div className="mb-4 flex items-center gap-4">
          <svg
            viewBox="0 0 64 64"
            className="h-14 w-14 shrink-0"
            aria-hidden="true"
          >
            <circle
              cx="32"
              cy="32"
              r="29"
              fill="#1b1e22"
              stroke="#c29b57"
              strokeWidth="2.5"
            />
            <path
              d="M14 44 L50 20 M14 20 L50 44"
              stroke="#8c7348"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M18 38 Q32 22 46 38 Z"
              fill="#5c6345"
              stroke="#eae4d7"
              strokeWidth="1.5"
            />
            <rect x="26" y="42" width="12" height="4" fill="#c29b57" />
          </svg>
          <div>
            <h1 className="font-display text-4xl font-bold tracking-wide text-[#eae4d7] md:text-5xl">
              No Man&apos;s Land: 1916
            </h1>
            <p className="mt-1 text-sm text-[#b9b2a4]">
              Great War 3D Tactical Sandbox · Ballistics, Trenches &amp; Artillery
            </p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-[#cfc8ba]">
          Deploy Entente and Central Powers squads across deformable 3D terrain,
          carve timber trenches and concrete pillboxes, customize modular rifles,
          and command heavy field artillery with full ragdoll physics.
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlayClick}
            className="inline-flex items-center gap-2.5 whitespace-nowrap bg-[#c29b57] px-7 py-3 text-base font-semibold text-[#111315] transition-colors hover:bg-[#d8b16a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#eae4d7]"
          >
            <Play className="h-5 w-5 fill-current" />
            Play
          </button>

          <button
            type="button"
            onClick={onSettingsClick}
            className="inline-flex items-center gap-2 whitespace-nowrap border border-[#444a54] bg-[#1e2228] px-5 py-3 text-sm font-medium text-[#eae4d7] transition-colors hover:bg-[#282d35]"
          >
            <Settings className="h-4 w-4" />
            Settings
          </button>
        </div>
      </div>

      {/* Bottom flat control hint */}
      <div className="flex items-center justify-between text-xs text-[#ccc5b7]">
        <span className="bg-[#111315]/75 px-3 py-1.5">
          Left-Click Deploy &amp; Inspect · Right-Drag / WASD Pan · Wheel Zoom · Esc Pause
        </span>
      </div>
    </div>
  );
}
