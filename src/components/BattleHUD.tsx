import {
  ChevronDown,
  ChevronUp,
  CloudFog,
  CloudRain,
  CloudSnow,
  Crosshair,
  Eraser,
  Flame,
  Hammer,
  HeartPulse,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { MAP_CONFIGS } from '../game/maps';
import type {
  BattleSnapshot,
  Faction,
  FortificationKind,
  MapId,
  TeamStance,
  ToolMode,
  Unit,
  UnitKind,
  WeaponLoadout,
  WeatherState,
  WeatherType,
} from '../game/types';
import {
  AMMO_OPTIONS,
  computeWeaponStats,
  MUZZLE_OPTIONS,
  OPTIC_OPTIONS,
  RECEIVER_OPTIONS,
  STOCK_OPTIONS,
} from '../game/weapons';

type DockTab = 'units' | 'weapons' | 'build' | 'weather' | 'tools';

interface BattleHUDProps {
  mapId: MapId;
  snapshot: BattleSnapshot;
  weather: WeatherState;
  activeFaction: Faction;
  teamStances: Record<Faction, TeamStance>;
  activeUnitKind: UnitKind;
  activeFortKind: FortificationKind;
  fortFacing: 'auto' | 'face_central' | 'face_allies' | 'flank';
  activeTool: ToolMode;
  defaultLoadout: WeaponLoadout;
  selectedUnit: Unit | null;
  muted: boolean;
  onTogglePause: () => void;
  onToggleSpeed: () => void;
  onToggleMute: () => void;
  onResetBattlefield: () => void;
  onOpenSettings: () => void;
  onOpenMaps: () => void;
  onReturnMenu: () => void;
  onCameraPreset: (preset: 'tactical' | 'low' | 'overhead') => void;
  onSelectFaction: (f: Faction) => void;
  onChangeTeamStance: (f: Faction, stance: TeamStance) => void;
  onSelectUnitKind: (k: UnitKind) => void;
  onSelectFortKind: (f: FortificationKind) => void;
  onToggleFortRotation: () => void;
  onSelectTool: (t: ToolMode) => void;
  onChangeDefaultLoadout: (loadout: WeaponLoadout) => void;
  onApplyLoadoutToAll: (faction: Faction, loadout: WeaponLoadout) => void;
  onCustomizeSelectedUnit: (unitId: string, loadout: WeaponLoadout) => void;
  onDeleteUnit: (unitId: string) => void;
  onClearAll: () => void;
  onCloseInspector: () => void;
  onSpawnSkirmishWave: () => void;
  onWeatherChange: (type: WeatherType, intensity: number, windSpeed: number) => void;
}

const UNIT_CARDS: { id: UnitKind; label: string; role: string }[] = [
  { id: 'rifleman', label: 'Infantry Rifleman', role: 'Bolt-action rifle' },
  { id: 'assault', label: 'Trench Raider', role: 'SMG + Bayonet' },
  { id: 'machinegunner', label: 'Heavy MG Team', role: 'Suppressive fire' },
  { id: 'officer', label: 'Field Officer', role: '+85% reload aura' },
  { id: 'biplane', label: 'Combat Biplane', role: 'Strafe & bomb' },
  { id: 'artillery', label: 'Field Artillery', role: 'HE blast shells' },
  { id: 'mortar', label: 'Trench Mortar', role: 'High-arc mortar' },
];

const FORT_CARDS: { id: FortificationKind; label: string; role: string }[] = [
  { id: 'trench', label: 'Dugout Trench', role: 'Carves 3D cover & duckboards' },
  { id: 'sandbags', label: 'Sandbag Wall', role: 'Absorbs rifle fire' },
  { id: 'barbed_wire', label: 'Barbed Wire', role: 'Slows & snags infantry' },
  { id: 'pillbox', label: 'Concrete Pillbox', role: 'Heavy bunker · Ricochets' },
  { id: 'supply_crate', label: 'Medical / Ammo Crate', role: 'Stops nearby bleeding' },
];

const WEATHER_OPTIONS: { id: WeatherType; label: string; icon: typeof Sun }[] = [
  { id: 'clear', label: 'Clear', icon: Sun },
  { id: 'rain', label: 'Storm Rain', icon: CloudRain },
  { id: 'fog', label: 'Trench Fog', icon: CloudFog },
  { id: 'snow', label: 'Winter Snow', icon: CloudSnow },
  { id: 'gas', label: 'Mustard Gas', icon: Flame },
];

export function BattleHUD({
  mapId,
  snapshot,
  weather,
  activeFaction,
  teamStances,
  activeUnitKind,
  activeFortKind,
  fortFacing,
  activeTool,
  defaultLoadout,
  selectedUnit,
  muted,
  onTogglePause,
  onToggleSpeed,
  onToggleMute,
  onResetBattlefield,
  onOpenSettings,
  onOpenMaps,
  onReturnMenu,
  onCameraPreset,
  onSelectFaction,
  onChangeTeamStance,
  onSelectUnitKind,
  onSelectFortKind,
  onToggleFortRotation,
  onSelectTool,
  onChangeDefaultLoadout,
  onApplyLoadoutToAll,
  onCustomizeSelectedUnit,
  onDeleteUnit,
  onClearAll,
  onCloseInspector,
  onSpawnSkirmishWave,
  onWeatherChange,
}: BattleHUDProps) {
  const [dockTab, setDockTab] = useState<DockTab>('units');
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const mapCfg = MAP_CONFIGS[mapId];
  const weaponPreview = computeWeaponStats(
    selectedUnit ? selectedUnit.loadout : defaultLoadout,
    selectedUnit ? selectedUnit.kind : activeUnitKind,
  );
  const editedLoadout = selectedUnit ? selectedUnit.loadout : defaultLoadout;

  const handleLoadoutField = <K extends keyof WeaponLoadout>(
    key: K,
    val: WeaponLoadout[K],
  ) => {
    const next = { ...editedLoadout, [key]: val };
    if (selectedUnit) {
      onCustomizeSelectedUnit(selectedUnit.id, next);
    } else {
      onChangeDefaultLoadout(next);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 md:p-4">
      {/* Top Perimeter Clusters */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* Top-Left: Battlefield Forces & Sector Telemetry */}
        <div className="pointer-events-auto border border-[#c29b57]/30 bg-[#14171a]/90 px-4 py-2.5 shadow-lg">
          <div className="flex items-center gap-3 text-xs text-[#a69f91]">
            <button
              type="button"
              onClick={onOpenMaps}
              className="font-display text-sm font-semibold tracking-wide text-[#eae4d7] hover:text-[#c29b57]"
            >
              {mapCfg.name}
            </button>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{weather.type}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              Craters {snapshot.cratersCount}
            </span>
          </div>

          <div className="mt-1.5 flex items-center gap-5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#8ab87a]">Entente</span>
              <span className="font-mono-tabular text-base font-bold text-[#eae4d7]">
                {snapshot.ententeAlive}
              </span>
              <span className="font-mono-tabular text-[#8f897e]">
                ({snapshot.ententeKia} KIA)
              </span>
            </div>
            <div className="h-3.5 w-px bg-[#2f353d]" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#d47563]">Central</span>
              <span className="font-mono-tabular text-base font-bold text-[#eae4d7]">
                {snapshot.centralAlive}
              </span>
              <span className="font-mono-tabular text-[#8f897e]">
                ({snapshot.centralKia} KIA)
              </span>
            </div>
          </div>
        </div>

        {/* Top-Right: Simulation & Camera Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 border border-[#2f353d] bg-[#14171a]/90 p-1.5 shadow-lg">
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={snapshot.paused ? 'Resume Simulation' : 'Pause Simulation'}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs font-semibold transition-colors ${
              snapshot.paused
                ? 'bg-[#c29b57] text-[#111315]'
                : 'bg-[#232830] text-[#eae4d7] hover:bg-[#2f3640]'
            }`}
          >
            {snapshot.paused ? (
              <>
                <Play className="h-3.5 w-3.5 fill-current" /> Resume
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" /> Pause
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleSpeed}
            className="font-mono-tabular whitespace-nowrap bg-[#20242a] px-2.5 py-1.5 text-xs font-medium text-[#dad3c5] hover:bg-[#2a3038]"
          >
            {snapshot.simSpeed}x
          </button>

          <div className="mx-0.5 h-4 w-px bg-[#2f353d]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onCameraPreset('tactical')}
            className="whitespace-nowrap px-2.5 py-1.5 text-xs text-[#cfc8ba] hover:bg-[#232830] hover:text-[#eae4d7]"
          >
            2.5D View
          </button>
          <button
            type="button"
            onClick={() => onCameraPreset('low')}
            className="whitespace-nowrap px-2.5 py-1.5 text-xs text-[#cfc8ba] hover:bg-[#232830] hover:text-[#eae4d7]"
          >
            3D Low
          </button>
          <button
            type="button"
            onClick={() => onCameraPreset('overhead')}
            className="whitespace-nowrap px-2.5 py-1.5 text-xs text-[#cfc8ba] hover:bg-[#232830] hover:text-[#eae4d7]"
          >
            Top
          </button>

          <div className="mx-0.5 h-4 w-px bg-[#2f353d]" aria-hidden="true" />

          <button
            type="button"
            onClick={() =>
              onSelectTool(activeTool === 'erase' ? 'place_unit' : 'erase')
            }
            aria-label="Delete Tool"
            title="Click soldiers or fortifications on the map to delete them"
            className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTool === 'erase'
                ? 'bg-[#b94436] text-[#fff6f4]'
                : 'bg-[#20242a] text-[#dad3c5] hover:bg-[#2a3038]'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
            Delete
          </button>

          <button
            type="button"
            onClick={onClearAll}
            aria-label="Clear All Units"
            title="Remove all soldiers and projectiles from the map"
            className="inline-flex items-center gap-1.5 whitespace-nowrap border border-[#5e322d] bg-[#2a1a18] px-2.5 py-1.5 text-xs font-semibold text-[#f0b3aa] transition-colors hover:bg-[#3c221f]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All
          </button>

          <div className="mx-0.5 h-4 w-px bg-[#2f353d]" aria-hidden="true" />

          <button
            type="button"
            onClick={onResetBattlefield}
            aria-label="Reset Battlefield"
            title="Reset Map & Terrain"
            className="p-1.5 text-[#cfc8ba] hover:bg-[#232830] hover:text-[#eae4d7]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="p-1.5 text-[#cfc8ba] hover:bg-[#232830] hover:text-[#eae4d7]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Settings"
            className="p-1.5 text-[#cfc8ba] hover:bg-[#232830] hover:text-[#eae4d7]"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onReturnMenu}
            className="whitespace-nowrap border border-[#3a4048] px-2.5 py-1 text-xs text-[#dad3c5] hover:bg-[#232830]"
          >
            Menu
          </button>
        </div>
      </div>

      {/* Middle-Right Selected Unit Inspector (Realistic Health + Live Weapon Stats) */}
      {selectedUnit && (
        <div className="pointer-events-auto ml-auto my-auto w-72 border border-[#c29b57]/40 bg-[#14171a]/94 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#2b3038] pb-2">
            <div>
              <div className="font-display text-base font-semibold capitalize text-[#eae4d7]">
                {selectedUnit.faction} {selectedUnit.kind}
              </div>
              <div className="text-xs text-[#c29b57] capitalize">
                State: {selectedUnit.action.replace('_', ' ')}
                {selectedUnit.isSplittingFromArtillery ? ' (Splitting!)' : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseInspector}
              className="px-2 py-0.5 text-xs text-[#9c9589] hover:text-[#eae4d7]"
            >
              Close
            </button>
          </div>

          {/* Zone Health */}
          <div className="mt-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-[#b9b2a4]">
              <span className="inline-flex items-center gap-1">
                <HeartPulse className="h-3.5 w-3.5 text-[#d46a55]" /> Blood Volume
              </span>
              <span className="font-mono-tabular font-semibold text-[#eae4d7]">
                {Math.round(selectedUnit.health.blood)}% · Bleed{' '}
                {selectedUnit.health.bleedRate.toFixed(1)}/s
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1">
              {(['head', 'torso', 'arms', 'legs'] as const).map((zone) => {
                const val = Math.round(selectedUnit.health[zone]);
                return (
                  <div key={zone}>
                    <div className="flex justify-between text-[11px] capitalize text-[#a69f91]">
                      <span>{zone}</span>
                      <span className="font-mono-tabular">{val}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-[#242930]">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${val}%`,
                          backgroundColor:
                            val > 60 ? '#6ba86b' : val > 30 ? '#d9a441' : '#c94a38',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between pt-1 text-[11px] text-[#9c9589]">
              <span>
                Helmet: {selectedUnit.health.helmetIntact ? 'Intact' : 'Lost'}
              </span>
              <span className="font-mono-tabular">
                Mag: {selectedUnit.ammoInMag}/{selectedUnit.stats.magazineSize} · Kills{' '}
                {selectedUnit.kills}
              </span>
            </div>

            {selectedUnit.action !== 'dead' &&
              selectedUnit.action !== 'dying' &&
              selectedUnit.action !== 'crashing' &&
              selectedUnit.action !== 'ragdoll' && (
                <div className="flex items-center justify-between text-[11px] text-[#9c9589]">
                  <span>
                    Mind:{' '}
                    <span className="capitalize text-[#cfc8ba]">
                      {selectedUnit.aiGoal.replace('_', ' ')} ({selectedUnit.aiPersonality})
                    </span>
                  </span>
                  {selectedUnit.reloadBoostTimer > 0 && (
                    <span className="font-semibold text-[#e5c17d]">
                      Reload +85%
                    </span>
                  )}
                  {(selectedUnit.action === 'rescuing' ||
                    selectedUnit.action === 'carrying' ||
                    selectedUnit.action === 'healing') && (
                    <span className="font-semibold text-[#6ee095]">
                      Field Aid
                    </span>
                  )}
                  {(selectedUnit.action === 'being_carried' ||
                    selectedUnit.action === 'being_healed') && (
                    <span className="font-semibold text-[#7fc4e8]">
                      Evacuated
                    </span>
                  )}
                </div>
              )}

            {(selectedUnit.health.wounds.length > 0 ||
              selectedUnit.health.missingLimb !== 'none') && (
              <div className="space-y-1 border-t border-[#2b3038] pt-1.5 text-[11px]">
                {selectedUnit.health.missingLimb !== 'none' && (
                  <div className="font-semibold text-[#f08070] capitalize">
                    Trauma: Lost {selectedUnit.health.missingLimb.replace('_', ' ')}
                  </div>
                )}
                {selectedUnit.health.wounds.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedUnit.health.wounds.slice(-4).map((w, idx) => (
                      <span
                        key={`${w.zone}-${idx}`}
                        className="border border-[#6e2a25] bg-[#2a1615] px-1.5 py-0.5 text-[10px] capitalize text-[#e8a399]"
                      >
                        {w.zone}: {w.severity}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedUnit.action === 'dead' && (
              <div className="space-y-1 border-t border-[#2b3038] pt-1.5 text-[11px]">
                <div className="flex justify-between text-[#a69f91]">
                  <span>Corpse Decay / Rot</span>
                  <span className="font-mono-tabular text-[#c9b47a]">
                    {Math.round(selectedUnit.rotProgress * 100)}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#242930]">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.round(selectedUnit.rotProgress * 100)}%`,
                      backgroundColor: '#7a8052',
                    }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => onDeleteUnit(selectedUnit.id)}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 border border-[#6e352e] bg-[#2d1a18] px-2.5 py-1.5 text-xs font-semibold text-[#f2b3a9] transition-colors hover:bg-[#41231f]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Unit
            </button>
          </div>
        </div>
      )}

      {/* Bottom Unified Collapsible Tactical Dock */}
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto inline-flex items-center gap-1.5 border border-b-0 border-[#c29b57]/35 bg-[#14171a]/92 px-3.5 py-1 text-xs font-medium text-[#dad3c5] hover:text-[#c29b57]"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" /> Show Command Dock
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" /> Hide Command Dock
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full border border-[#c29b57]/35 bg-[#14171a]/94 shadow-2xl">
            {/* Dock Tab Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b3038] px-3 py-1.5">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'units', label: 'Units', icon: Users, tool: 'place_unit' as ToolMode },
                    { id: 'weapons', label: 'Weapon Lab', icon: Wrench, tool: null },
                    { id: 'build', label: 'Fortifications', icon: Hammer, tool: 'build_fortification' as ToolMode },
                    { id: 'weather', label: 'Weather', icon: Wind, tool: null },
                    { id: 'tools', label: 'Barrage & Tools', icon: Crosshair, tool: null },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = dockTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setDockTab(tab.id);
                        if (tab.tool) onSelectTool(tab.tool);
                      }}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#c29b57] text-[#111315]'
                          : 'text-[#bfb8aa] hover:bg-[#22272e] hover:text-[#eae4d7]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 text-xs text-[#9c9589]">
                <span className="hidden sm:inline">
                  Mode: <strong className="text-[#eae4d7]">{activeTool.replace('_', ' ')}</strong>
                </span>
                <button
                  type="button"
                  onClick={onSpawnSkirmishWave}
                  className="whitespace-nowrap border border-[#4a5240] bg-[#252b20] px-2.5 py-1 text-xs font-medium text-[#b5d49c] hover:bg-[#313a2a]"
                >
                  + Reinforce Wave
                </button>
              </div>
            </div>

            {/* Tab Content */}
            <div className="p-3">
              {dockTab === 'units' && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-[#9c9589]">Faction:</span>
                        <button
                          type="button"
                          onClick={() => onSelectFaction('entente')}
                          className={`whitespace-nowrap border px-3 py-1 text-xs font-semibold ${
                            activeFaction === 'entente'
                              ? 'border-[#7fb069] bg-[#243320] text-[#d5ecc8]'
                              : 'border-[#2f353d] bg-[#1b1f24] text-[#9c9589]'
                          }`}
                        >
                          Entente (Allies)
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectFaction('central')}
                          className={`whitespace-nowrap border px-3 py-1 text-xs font-semibold ${
                            activeFaction === 'central'
                              ? 'border-[#d46a55] bg-[#36201c] text-[#f5d0c9]'
                              : 'border-[#2f353d] bg-[#1b1f24] text-[#9c9589]'
                          }`}
                        >
                          Central Powers
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-[#9c9589]">Team Stance:</span>
                        <button
                          type="button"
                          onClick={() => onChangeTeamStance(activeFaction, 'attack')}
                          className={`whitespace-nowrap border px-3 py-1 text-xs font-semibold transition-colors ${
                            teamStances[activeFaction] === 'attack'
                              ? 'border-[#c29b57] bg-[#2b2418] text-[#f2dcad]'
                              : 'border-[#2f353d] bg-[#1b1f24] text-[#9c9589] hover:text-[#dad3c5]'
                          }`}
                        >
                          Attacking
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeTeamStance(activeFaction, 'defend')}
                          className={`whitespace-nowrap border px-3 py-1 text-xs font-semibold transition-colors ${
                            teamStances[activeFaction] === 'defend'
                              ? 'border-[#6b9ec2] bg-[#1b2933] text-[#cde5f5]'
                              : 'border-[#2f353d] bg-[#1b1f24] text-[#9c9589] hover:text-[#dad3c5]'
                          }`}
                        >
                          Defending
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 text-right">
                      <span className="text-xs text-[#9c9589]">
                        Click anywhere on the 3D terrain to deploy
                      </span>
                      <span className="text-[11px] text-[#8f897e]">
                        Entente: <strong className="capitalize text-[#8ab87a]">{teamStances.entente}</strong>
                        {' · '}
                        Central: <strong className="capitalize text-[#d47563]">{teamStances.central}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                    {UNIT_CARDS.map((u) => {
                      const active =
                        activeUnitKind === u.id && activeTool === 'place_unit';
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            onSelectUnitKind(u.id);
                            onSelectTool('place_unit');
                          }}
                          className={`border p-2 text-left transition-colors ${
                            active
                              ? 'border-[#c29b57] bg-[#26231b]'
                              : 'border-[#2d323a] bg-[#1a1e23] hover:border-[#4e4b42]'
                          }`}
                        >
                          <div className="truncate text-xs font-semibold text-[#eae4d7]">
                            {u.label}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-[#9c9589]">
                            {u.role}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {dockTab === 'weapons' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[#dad3c5]">
                      {selectedUnit ? (
                        <span>
                          Customizing Selected Soldier:{' '}
                          <strong className="text-[#c29b57]">{selectedUnit.id}</strong>
                        </span>
                      ) : (
                        <span>
                          Default Infantry Loadout (or click a soldier to customize live)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 font-mono-tabular text-[11px] text-[#b9b2a4]">
                      <span>DMG {weaponPreview.damage}</span>
                      <span>PEN {weaponPreview.penetration.toFixed(1)}</span>
                      <span>RNG {Math.round(weaponPreview.range)}m</span>
                      <span>MAG {weaponPreview.magazineSize}</span>
                      {!selectedUnit && (
                        <button
                          type="button"
                          onClick={() =>
                            onApplyLoadoutToAll(activeFaction, defaultLoadout)
                          }
                          className="border border-[#c29b57]/50 bg-[#282319] px-2.5 py-0.5 font-sans text-xs font-medium text-[#e5c17d] hover:bg-[#362f21]"
                        >
                          Equip All {activeFaction === 'entente' ? 'Entente' : 'Central'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9c9589]">
                        Receiver
                      </label>
                      <select
                        aria-label="Weapon Receiver"
                        value={editedLoadout.receiver}
                        onChange={(e) =>
                          handleLoadoutField(
                            'receiver',
                            e.target.value as WeaponLoadout['receiver'],
                          )
                        }
                        className="w-full border border-[#343a44] bg-[#1a1e24] px-2 py-1.5 text-xs text-[#eae4d7]"
                      >
                        {RECEIVER_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-[#9c9589]">
                        Muzzle / Bayonet
                      </label>
                      <select
                        aria-label="Muzzle Attachment"
                        value={editedLoadout.muzzle}
                        onChange={(e) =>
                          handleLoadoutField(
                            'muzzle',
                            e.target.value as WeaponLoadout['muzzle'],
                          )
                        }
                        className="w-full border border-[#343a44] bg-[#1a1e24] px-2 py-1.5 text-xs text-[#eae4d7]"
                      >
                        {MUZZLE_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-[#9c9589]">
                        Optics
                      </label>
                      <select
                        aria-label="Optic Attachment"
                        value={editedLoadout.optic}
                        onChange={(e) =>
                          handleLoadoutField(
                            'optic',
                            e.target.value as WeaponLoadout['optic'],
                          )
                        }
                        className="w-full border border-[#343a44] bg-[#1a1e24] px-2 py-1.5 text-xs text-[#eae4d7]"
                      >
                        {OPTIC_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-[#9c9589]">
                        Ammunition
                      </label>
                      <select
                        aria-label="Ammunition Type"
                        value={editedLoadout.ammo}
                        onChange={(e) =>
                          handleLoadoutField(
                            'ammo',
                            e.target.value as WeaponLoadout['ammo'],
                          )
                        }
                        className="w-full border border-[#343a44] bg-[#1a1e24] px-2 py-1.5 text-xs text-[#eae4d7]"
                      >
                        {AMMO_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-[#9c9589]">
                        Stock
                      </label>
                      <select
                        aria-label="Stock Attachment"
                        value={editedLoadout.stock}
                        onChange={(e) =>
                          handleLoadoutField(
                            'stock',
                            e.target.value as WeaponLoadout['stock'],
                          )
                        }
                        className="w-full border border-[#343a44] bg-[#1a1e24] px-2 py-1.5 text-xs text-[#eae4d7]"
                      >
                        {STOCK_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {dockTab === 'build' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#9c9589]">
                      Select fortification &amp; click 3D ground to construct
                    </span>
                    <button
                      type="button"
                      onClick={onToggleFortRotation}
                      className="inline-flex items-center gap-1.5 border border-[#3a4048] bg-[#1b1f24] px-2.5 py-1 text-xs text-[#eae4d7] hover:bg-[#242a31]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Facing:{' '}
                      {fortFacing === 'auto'
                        ? 'Auto (Face Opposing Side)'
                        : fortFacing === 'face_central'
                          ? 'Face Central Powers'
                          : fortFacing === 'face_allies'
                            ? 'Face Allies (Entente)'
                            : 'East-West Flank'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {FORT_CARDS.map((f) => {
                      const active =
                        activeFortKind === f.id &&
                        activeTool === 'build_fortification';
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            onSelectFortKind(f.id);
                            onSelectTool('build_fortification');
                          }}
                          className={`border p-2 text-left transition-colors ${
                            active
                              ? 'border-[#c29b57] bg-[#26231b]'
                              : 'border-[#2d323a] bg-[#1a1e23] hover:border-[#4e4b42]'
                          }`}
                        >
                          <div className="truncate text-xs font-semibold text-[#eae4d7]">
                            {f.label}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-[#9c9589]">
                            {f.role}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {dockTab === 'weather' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {WEATHER_OPTIONS.map((w) => {
                      const Icon = w.icon;
                      const active = weather.type === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() =>
                            onWeatherChange(w.id, weather.intensity, weather.windSpeed)
                          }
                          className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#c29b57] bg-[#26231b] text-[#eae4d7]'
                              : 'border-[#2d323a] bg-[#1a1e23] text-[#a69f91] hover:text-[#eae4d7]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {w.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="mb-1 flex justify-between text-[#a69f91]">
                        <span>Intensity</span>
                        <span className="font-mono-tabular">
                          {Math.round(weather.intensity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Weather Intensity"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={weather.intensity}
                        onChange={(e) =>
                          onWeatherChange(
                            weather.type,
                            parseFloat(e.target.value),
                            weather.windSpeed,
                          )
                        }
                        className="w-full accent-[#c29b57]"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[#a69f91]">
                        <span>Wind Drift</span>
                        <span className="font-mono-tabular">
                          {weather.windSpeed.toFixed(1)} m/s
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Wind Speed"
                        min={-14}
                        max={14}
                        step={0.5}
                        value={weather.windSpeed}
                        onChange={(e) =>
                          onWeatherChange(
                            weather.type,
                            weather.intensity,
                            parseFloat(e.target.value),
                          )
                        }
                        className="w-full accent-[#c29b57]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {dockTab === 'tools' && (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTool('inspect')}
                    className={`flex items-center gap-2 border p-2.5 text-left text-xs ${
                      activeTool === 'inspect'
                        ? 'border-[#c29b57] bg-[#26231b] text-[#eae4d7]'
                        : 'border-[#2d323a] bg-[#1a1e23] text-[#b9b2a4]'
                    }`}
                  >
                    <Shield className="h-4 w-4 shrink-0 text-[#c29b57]" />
                    <div>
                      <div className="font-semibold">Inspect &amp; Customize</div>
                      <div className="text-[11px] text-[#8f897e]">
                        View zone health &amp; edit gear
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTool('artillery_strike')}
                    className={`flex items-center gap-2 border p-2.5 text-left text-xs ${
                      activeTool === 'artillery_strike'
                        ? 'border-[#c29b57] bg-[#36201c] text-[#eae4d7]'
                        : 'border-[#2d323a] bg-[#1a1e23] text-[#b9b2a4]'
                    }`}
                  >
                    <Crosshair className="h-4 w-4 shrink-0 text-[#e05a47]" />
                    <div>
                      <div className="font-semibold">Artillery Strike</div>
                      <div className="text-[11px] text-[#8f897e]">
                        Click terrain to drop 77mm shell
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTool('erase')}
                    className={`flex items-center gap-2 border p-2.5 text-left text-xs ${
                      activeTool === 'erase'
                        ? 'border-[#c29b57] bg-[#26231b] text-[#eae4d7]'
                        : 'border-[#2d323a] bg-[#1a1e23] text-[#b9b2a4]'
                    }`}
                  >
                    <Eraser className="h-4 w-4 shrink-0 text-[#d46a55]" />
                    <div>
                      <div className="font-semibold">Delete Unit / Fort</div>
                      <div className="text-[11px] text-[#8f897e]">
                        Click soldiers or fortifications to remove
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
