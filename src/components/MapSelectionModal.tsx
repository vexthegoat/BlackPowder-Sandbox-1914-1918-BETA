import { Check, Compass, Mountain, X } from 'lucide-react';
import { useState } from 'react';
import { MAP_LIST } from '../game/maps';
import type { MapId } from '../game/types';

interface MapSelectionModalProps {
  initialMapId: MapId;
  onSelectAndDeploy: (mapId: MapId) => void;
  onClose: () => void;
}

const ELEVATION_PROFILES: Record<MapId, string> = {
  somme: 'M0,38 Q30,28 60,36 T120,32 T180,40 T240,30',
  verdun: 'M0,42 Q60,36 120,12 T240,40',
  passchendaele: 'M0,34 Q60,42 120,44 T240,34',
  belleau: 'M0,36 Q45,18 90,32 T165,20 T240,34',
};

export function MapSelectionModal({
  initialMapId,
  onSelectAndDeploy,
  onClose,
}: MapSelectionModalProps) {
  const [selectedId, setSelectedId] = useState<MapId>(initialMapId);
  const activeMap = MAP_LIST.find((m) => m.id === selectedId) ?? MAP_LIST[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-select-heading"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c0e10]/85 p-4 md:p-8"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col border border-[#c29b57]/35 bg-[#16191d] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2b3038] px-6 py-4">
          <div className="flex items-center gap-3">
            <Compass className="h-5 w-5 text-[#c29b57]" />
            <h2
              id="map-select-heading"
              className="font-display text-2xl font-bold tracking-wide text-[#eae4d7]"
            >
              Select 3D Sector Map
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Map Selection"
            className="p-2 text-[#a8a196] transition-colors hover:bg-[#23272e] hover:text-[#eae4d7]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Map Cards Grid */}
        <div className="grid flex-1 gap-4 overflow-y-auto p-6 md:grid-cols-2">
          {MAP_LIST.map((map) => {
            const isSelected = map.id === selectedId;
            return (
              <button
                key={map.id}
                type="button"
                onClick={() => setSelectedId(map.id)}
                className={`flex flex-col justify-between border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-[#c29b57] bg-[#22262c]'
                    : 'border-[#2d323a] bg-[#1b1f24] hover:border-[#5b564a]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-semibold text-[#eae4d7]">
                      {map.name}
                    </h3>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#c29b57]">
                        <Check className="h-3.5 w-3.5" /> Selected
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9c9589]">
                    <span>{map.year}</span>
                    <span aria-hidden="true">·</span>
                    <span>{map.sector}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">Weather: {map.defaultWeather}</span>
                  </div>

                  {/* 3D Terrain Elevation Profile Preview */}
                  <div className="mt-3 border border-[#2b3038] bg-[#121518] p-2.5">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-[#8d877b]">
                      <span className="inline-flex items-center gap-1">
                        <Mountain className="h-3 w-3" /> 3D Elevation Profile
                      </span>
                      <span className="font-mono-tabular">
                        {map.width}m × {map.depth}m
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 240 52"
                      className="h-11 w-full"
                      aria-hidden="true"
                    >
                      <path
                        d={`${ELEVATION_PROFILES[map.id]} L240,52 L0,52 Z`}
                        fill={map.groundBaseColor}
                        opacity="0.7"
                      />
                      <path
                        d={ELEVATION_PROFILES[map.id]}
                        fill="none"
                        stroke="#c29b57"
                        strokeWidth="2"
                      />
                    </svg>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-[#c7c0b3]">
                    {map.description}
                  </p>
                </div>

                <p className="mt-3 border-t border-[#2b3038] pt-2.5 text-xs text-[#a99e87]">
                  {map.tacticalNote}
                </p>
              </button>
            );
          })}
        </div>

        {/* Footer Deploy Action */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#2b3038] bg-[#131619] px-6 py-4">
          <div className="text-sm text-[#b9b2a4]">
            Deploying to <strong className="text-[#eae4d7]">{activeMap.name}</strong> ·{' '}
            3D Deformable Terrain Active
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="whitespace-nowrap border border-[#3a4048] px-4 py-2 text-sm text-[#c7c0b3] transition-colors hover:bg-[#23272e]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSelectAndDeploy(selectedId)}
              className="whitespace-nowrap bg-[#c29b57] px-6 py-2 text-sm font-semibold text-[#111315] transition-colors hover:bg-[#d8b16a]"
            >
              Deploy to Sector
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
