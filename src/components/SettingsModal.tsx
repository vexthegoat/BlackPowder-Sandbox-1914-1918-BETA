import { Sliders, X } from 'lucide-react';
import type { GameSettings, GoreLevel } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
  onSimulateCrashTest?: () => void;
}

export function SettingsModal({
  settings,
  onChange,
  onClose,
  onSimulateCrashTest,
}: SettingsModalProps) {
  const update = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-heading"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c0e10]/85 p-4"
    >
      <div className="w-full max-w-lg border border-[#c29b57]/35 bg-[#16191d] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2b3038] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-[#c29b57]" />
            <h2
              id="settings-heading"
              className="font-display text-2xl font-bold tracking-wide text-[#eae4d7]"
            >
              Field Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-2 text-[#a8a196] transition-colors hover:bg-[#23272e] hover:text-[#eae4d7]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6 text-sm">
          {/* Volume */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="set-vol" className="font-medium text-[#eae4d7]">
                Master Audio Volume
              </label>
              <span className="font-mono-tabular text-xs text-[#c29b57]">
                {Math.round(settings.masterVolume * 100)}%
              </span>
            </div>
            <input
              id="set-vol"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => update('masterVolume', parseFloat(e.target.value))}
              className="w-full accent-[#c29b57]"
            />
          </div>

          {/* Gore Level */}
          <div>
            <span className="mb-2 block font-medium text-[#eae4d7]">
              Gore &amp; Viscera Intensity
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(['minimal', 'standard', 'heavy'] as GoreLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => update('goreLevel', lvl)}
                  className={`border py-2 text-xs font-medium capitalize transition-colors ${
                    settings.goreLevel === lvl
                      ? 'border-[#c29b57] bg-[#2a251b] text-[#eae4d7]'
                      : 'border-[#2f353d] bg-[#1b1f24] text-[#a29b8e] hover:text-[#eae4d7]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {/* Weather Intensity */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="set-weather" className="font-medium text-[#eae4d7]">
                Default Weather Intensity
              </label>
              <span className="font-mono-tabular text-xs text-[#c29b57]">
                {Math.round(settings.weatherIntensity * 100)}%
              </span>
            </div>
            <input
              id="set-weather"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={settings.weatherIntensity}
              onChange={(e) =>
                update('weatherIntensity', parseFloat(e.target.value))
              }
              className="w-full accent-[#c29b57]"
            />
          </div>

          {/* Toggles */}
          <div className="space-y-3 border-t border-[#2b3038] pt-4">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[#dad3c5]">
                AI Infantry Anti-Artillery Scatter (Split Up)
              </span>
              <input
                type="checkbox"
                checked={settings.aiArtillerySplit}
                onChange={(e) => update('aiArtillerySplit', e.target.checked)}
                className="h-4 w-4 accent-[#c29b57]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[#dad3c5]">
                Artillery Blast Camera Shake
              </span>
              <input
                type="checkbox"
                checked={settings.cameraShake}
                onChange={(e) => update('cameraShake', e.target.checked)}
                className="h-4 w-4 accent-[#c29b57]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[#dad3c5]">
                3D Dynamic Shadows (GPU)
              </span>
              <input
                type="checkbox"
                checked={settings.shadowsEnabled}
                onChange={(e) => update('shadowsEnabled', e.target.checked)}
                className="h-4 w-4 accent-[#c29b57]"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#2b3038] bg-[#131619] px-6 py-4">
          {onSimulateCrashTest ? (
            <button
              type="button"
              onClick={onSimulateCrashTest}
              className="text-xs text-[#9c9589] underline-offset-4 hover:text-[#e05a47] hover:underline"
            >
              Test Crash Handler
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap bg-[#c29b57] px-5 py-2 text-sm font-semibold text-[#111315] transition-colors hover:bg-[#d8b16a]"
          >
            Save &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
}
