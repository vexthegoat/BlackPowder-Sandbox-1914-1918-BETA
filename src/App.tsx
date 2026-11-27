import { useCallback, useEffect, useRef, useState } from 'react';
import { BattleHUD } from './components/BattleHUD';
import { CrashErrorBoundary, CrashOverlay } from './components/CrashHandler';
import { MainMenu } from './components/MainMenu';
import { MapSelectionModal } from './components/MapSelectionModal';
import { SettingsModal } from './components/SettingsModal';
import { soundEngine } from './game/audio';
import { BattlefieldSimulation } from './game/simulation';
import { BattlefieldScene } from './game/three/BattlefieldScene';
import type {
  BattleSnapshot,
  CrashReport,
  Faction,
  FortificationKind,
  GameScreenState,
  GameSettings,
  MapId,
  TeamStance,
  ToolMode,
  Unit,
  UnitKind,
  WeaponLoadout,
  WeatherState,
  WeatherType,
} from './game/types';
import { getDefaultLoadoutForUnit } from './game/weapons';

export type FortFacingMode = 'auto' | 'face_central' | 'face_allies' | 'flank';

const FORT_FACING_ORDER: FortFacingMode[] = [
  'auto',
  'face_central',
  'face_allies',
  'flank',
];

function resolveFortRotation(mode: FortFacingMode, worldX: number): number {
  if (mode === 'face_central') return -Math.PI / 2;
  if (mode === 'face_allies') return Math.PI / 2;
  if (mode === 'flank') return 0;
  return worldX < 0 ? -Math.PI / 2 : Math.PI / 2;
}

const SETTINGS_KEY = 'ww1_sandbox_settings_v1';

function loadSavedSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage failures
  }
  return DEFAULT_SETTINGS;
}

const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.6,
  goreLevel: 'standard',
  weatherIntensity: 0.7,
  cameraShake: true,
  aiArtillerySplit: true,
  shadowsEnabled: true,
  ragdollDuration: 12,
};

function AppContent() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<BattlefieldSimulation | null>(null);
  const sceneRef = useRef<BattlefieldScene | null>(null);

  if (!simRef.current) {
    simRef.current = new BattlefieldSimulation();
  }

  const [settings, setSettings] = useState<GameSettings>(() => loadSavedSettings());
  const [screenState, setScreenState] = useState<GameScreenState>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'playing' : 'title';
  });

  const [showMapSelect, setShowMapSelect] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [crashReport, setCrashReport] = useState<CrashReport | null>(null);

  const [mapId, setMapId] = useState<MapId>('somme');
  const [activeFaction, setActiveFaction] = useState<Faction>('entente');
  const [teamStances, setTeamStances] = useState<Record<Faction, TeamStance>>({
    entente: 'attack',
    central: 'attack',
  });
  const [activeUnitKind, setActiveUnitKind] = useState<UnitKind>('rifleman');
  const [activeFortKind, setActiveFortKind] = useState<FortificationKind>('trench');
  const [fortFacing, setFortFacing] = useState<FortFacingMode>('auto');
  const [activeTool, setActiveTool] = useState<ToolMode>('place_unit');
  const [defaultLoadout, setDefaultLoadout] = useState<WeaponLoadout>(() =>
    getDefaultLoadoutForUnit('rifleman'),
  );
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const [snapshot, setSnapshot] = useState<BattleSnapshot>(() =>
    simRef.current!.getSnapshot(),
  );
  const [weather, setWeather] = useState<WeatherState>(() => ({
    ...simRef.current!.weather,
  }));

  // Refs for latest tool choices inside WebGL click handler
  const toolStateRef = useRef({
    activeFaction,
    activeUnitKind,
    activeFortKind,
    fortFacing,
    activeTool,
    defaultLoadout,
  });
  toolStateRef.current = {
    activeFaction,
    activeUnitKind,
    activeFortKind,
    fortFacing,
    activeTool,
    defaultLoadout,
  };

  // Sync document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = screenState;
    if (sceneRef.current) {
      sceneRef.current.mode = screenState === 'title' ? 'title' : 'playing';
    }
  }, [screenState]);

  // Apply settings to simulation & audio
  useEffect(() => {
    soundEngine.setVolume(settings.masterVolume);
    if (simRef.current) {
      simRef.current.settings = settings;
    }
    if (sceneRef.current) {
      sceneRef.current.setShadowsEnabled(settings.shadowsEnabled);
    }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Global Crash Handler listeners (window errors & unhandled rejections)
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      setCrashReport({
        id: `win-${Date.now()}`,
        message: event.message || 'Runtime JavaScript error',
        stack: event.error?.stack,
        source: 'window',
        timestamp: new Date().toLocaleTimeString(),
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      setCrashReport({
        id: `rej-${Date.now()}`,
        message:
          event.reason instanceof Error
            ? event.reason.message
            : String(event.reason || 'Unhandled promise rejection'),
        stack: event.reason instanceof Error ? event.reason.stack : undefined,
        source: 'promise',
        timestamp: new Date().toLocaleTimeString(),
      });
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  // Mount Three.js BattlefieldScene once
  useEffect(() => {
    const el = mountRef.current;
    const sim = simRef.current;
    if (!el || !sim) return;

    sim.loadMap('somme', false);
    setSnapshot(sim.getSnapshot());
    setWeather({ ...sim.weather });

    const scene = new BattlefieldScene(el, sim, {
      onUnitSelected: (unitId) => {
        setSelectedUnitId(unitId);
      },
      onMapClick: (worldX, worldZ) => {
        const st = toolStateRef.current;
        try {
          if (st.activeTool === 'place_unit') {
            const loadout =
              st.activeUnitKind === 'rifleman' ? st.defaultLoadout : undefined;
            sim.spawnUnit(
              st.activeFaction,
              st.activeUnitKind,
              worldX,
              worldZ,
              loadout,
            );
            soundEngine.playPlaceClick();
          } else if (st.activeTool === 'build_fortification') {
            sim.placeFortification(
              st.activeFortKind,
              worldX,
              worldZ,
              resolveFortRotation(st.fortFacing, worldX),
            );
            soundEngine.playPlaceClick();
          } else if (st.activeTool === 'artillery_strike') {
            sim.callArtilleryStrike(worldX, worldZ, st.activeFaction);
          } else if (st.activeTool === 'erase') {
            sim.eraseNear(worldX, worldZ);
            soundEngine.playPlaceClick();
          }
          setSnapshot(sim.getSnapshot());
        } catch (err) {
          setCrashReport({
            id: `sim-${Date.now()}`,
            message: err instanceof Error ? err.message : 'Simulation interaction error',
            stack: err instanceof Error ? err.stack : undefined,
            source: 'simulation',
            timestamp: new Date().toLocaleTimeString(),
          });
        }
      },
      onContextLost: (reason) => {
        setCrashReport({
          id: `webgl-${Date.now()}`,
          message: reason,
          source: 'webgl',
          timestamp: new Date().toLocaleTimeString(),
        });
      },
      onSnapshotTick: () => {
        setSnapshot(sim.getSnapshot());
      },
    });

    scene.mode =
      new URLSearchParams(window.location.search).get('autostart') === '1'
        ? 'playing'
        : 'title';
    sceneRef.current = scene;

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screenState === 'title' && !showMapSelect && !showSettings) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          setShowMapSelect(true);
        }
        return;
      }

      if (screenState === 'playing') {
        if (e.code === 'Escape') {
          if (showSettings) setShowSettings(false);
          else if (showMapSelect) setShowMapSelect(false);
          else {
            const sim = simRef.current!;
            sim.paused = !sim.paused;
            setSnapshot(sim.getSnapshot());
          }
        } else if (e.code === 'KeyM') {
          setMuted((prev) => {
            const next = !prev;
            soundEngine.setMuted(next);
            return next;
          });
        } else if (e.code === 'KeyP') {
          const sim = simRef.current!;
          sim.paused = !sim.paused;
          setSnapshot(sim.getSnapshot());
        } else if (
          (e.code === 'Delete' || e.code === 'Backspace') &&
          selectedUnitId &&
          !(
            document.activeElement instanceof HTMLInputElement ||
            document.activeElement instanceof HTMLSelectElement ||
            document.activeElement instanceof HTMLTextAreaElement
          )
        ) {
          e.preventDefault();
          const sim = simRef.current!;
          if (sim.deleteUnit(selectedUnitId)) {
            setSelectedUnitId(null);
            if (sceneRef.current) sceneRef.current.selectedUnitId = null;
            soundEngine.playPlaceClick();
            setSnapshot(sim.getSnapshot());
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screenState, showMapSelect, showSettings, selectedUnitId]);

  const handleDeployMap = useCallback((nextMapId: MapId) => {
    const sim = simRef.current!;
    const scene = sceneRef.current;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    scene?.clearSceneEntities();
    sim.loadMap(nextMapId, false);
    sim.paused = false;
    scene?.rebuildTerrainGeometry();
    scene?.resetCamera();
    setMapId(nextMapId);
    setSelectedUnitId(null);
    setShowMapSelect(false);
    setScreenState('playing');
    setSnapshot(sim.getSnapshot());
    setWeather({ ...sim.weather });
  }, []);

  const handleSelectUnitKind = (kind: UnitKind) => {
    setActiveUnitKind(kind);
    if (
      kind === 'rifleman' ||
      kind === 'assault' ||
      kind === 'machinegunner' ||
      kind === 'officer'
    ) {
      setDefaultLoadout(getDefaultLoadoutForUnit(kind));
    }
    if (sceneRef.current) sceneRef.current.activeUnitKind = kind;
  };

  const handleSelectTool = (tool: ToolMode) => {
    setActiveTool(tool);
    if (sceneRef.current) sceneRef.current.activeTool = tool;
  };

  const handleCustomizeSelectedUnit = (unitId: string, loadout: WeaponLoadout) => {
    simRef.current?.customizeUnitLoadout(unitId, loadout);
    sceneRef.current?.refreshSoldierVisual(unitId);
    setSnapshot(simRef.current!.getSnapshot());
  };

  const handleApplyLoadoutToAll = (faction: Faction, loadout: WeaponLoadout) => {
    const sim = simRef.current!;
    for (const u of sim.units) {
      if (
        u.faction === faction &&
        u.kind !== 'artillery' &&
        u.kind !== 'mortar' &&
        u.kind !== 'biplane'
      ) {
        sim.customizeUnitLoadout(u.id, loadout);
        sceneRef.current?.refreshSoldierVisual(u.id);
      }
    }
    setSnapshot(sim.getSnapshot());
  };

  const handleWeatherChange = (
    type: WeatherType,
    intensity: number,
    windSpeed: number,
  ) => {
    simRef.current?.setWeather(type, intensity, windSpeed);
    setWeather({ ...simRef.current!.weather });
  };

  const handleChangeTeamStance = (faction: Faction, stance: TeamStance) => {
    simRef.current?.setTeamStance(faction, stance);
    setTeamStances({ ...simRef.current!.teamStance });
  };

  const handleSpawnSkirmishWave = () => {
    const sim = simRef.current!;
    for (let i = 0; i < 4; i++) {
      const z = -14 + i * 9;
      sim.spawnUnit(
        'entente',
        i === 0 ? 'officer' : i === 1 ? 'assault' : 'rifleman',
        -29,
        z,
        i > 1 ? defaultLoadout : undefined,
      );
      sim.spawnUnit(
        'central',
        i === 0 ? 'officer' : i === 2 ? 'assault' : 'rifleman',
        29,
        z,
      );
    }
    soundEngine.playPlaceClick();
    setSnapshot(sim.getSnapshot());
  };

  const handleDeleteUnit = useCallback((unitId: string) => {
    const sim = simRef.current!;
    if (sim.deleteUnit(unitId)) {
      soundEngine.playPlaceClick();
    }
    setSelectedUnitId((prev) => (prev === unitId ? null : prev));
    if (sceneRef.current && sceneRef.current.selectedUnitId === unitId) {
      sceneRef.current.selectedUnitId = null;
    }
    setSnapshot(sim.getSnapshot());
  }, []);

  const handleClearAll = useCallback(() => {
    const sim = simRef.current!;
    sim.clearAllUnits();
    sceneRef.current?.clearBloodDecals();
    setSelectedUnitId(null);
    if (sceneRef.current) sceneRef.current.selectedUnitId = null;
    soundEngine.playPlaceClick();
    setSnapshot(sim.getSnapshot());
  }, []);

  const selectedUnit: Unit | null = selectedUnitId
    ? simRef.current?.units.find((u) => u.id === selectedUnitId) ?? null
    : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#111315]">
      {/* Isolated 3D WebGL Viewport */}
      <div
        ref={mountRef}
        data-testid="battlefield-viewport"
        className="absolute inset-0 h-full w-full"
      />

      {screenState === 'title' && (
        <MainMenu
          onPlayClick={() => setShowMapSelect(true)}
          onSettingsClick={() => setShowSettings(true)}
        />
      )}

      {screenState === 'playing' && (
        <BattleHUD
          mapId={mapId}
          snapshot={snapshot}
          weather={weather}
          activeFaction={activeFaction}
          teamStances={teamStances}
          activeUnitKind={activeUnitKind}
          activeFortKind={activeFortKind}
          fortFacing={fortFacing}
          activeTool={activeTool}
          defaultLoadout={defaultLoadout}
          selectedUnit={selectedUnit}
          muted={muted}
          onTogglePause={() => {
            const sim = simRef.current!;
            sim.paused = !sim.paused;
            setSnapshot(sim.getSnapshot());
          }}
          onToggleSpeed={() => {
            const sim = simRef.current!;
            sim.simSpeed = sim.simSpeed === 1 ? 2 : 1;
            setSnapshot(sim.getSnapshot());
          }}
          onToggleMute={() => {
            setMuted((prev) => {
              const next = !prev;
              soundEngine.setMuted(next);
              return next;
            });
          }}
          onResetBattlefield={() => handleDeployMap(mapId)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenMaps={() => setShowMapSelect(true)}
          onReturnMenu={() => {
            setScreenState('title');
            setSelectedUnitId(null);
          }}
          onCameraPreset={(preset) => sceneRef.current?.setCameraPreset(preset)}
          onSelectFaction={(f) => {
            setActiveFaction(f);
            if (sceneRef.current) sceneRef.current.activeFaction = f;
          }}
          onChangeTeamStance={handleChangeTeamStance}
          onSelectUnitKind={handleSelectUnitKind}
          onSelectFortKind={(f) => {
            setActiveFortKind(f);
            if (sceneRef.current) sceneRef.current.activeFortKind = f;
          }}
          onToggleFortRotation={() =>
            setFortFacing((prev) => {
              const idx = FORT_FACING_ORDER.indexOf(prev);
              return FORT_FACING_ORDER[(idx + 1) % FORT_FACING_ORDER.length];
            })
          }
          onSelectTool={handleSelectTool}
          onChangeDefaultLoadout={setDefaultLoadout}
          onApplyLoadoutToAll={handleApplyLoadoutToAll}
          onCustomizeSelectedUnit={handleCustomizeSelectedUnit}
          onDeleteUnit={handleDeleteUnit}
          onClearAll={handleClearAll}
          onCloseInspector={() => {
            setSelectedUnitId(null);
            if (sceneRef.current) sceneRef.current.selectedUnitId = null;
          }}
          onSpawnSkirmishWave={handleSpawnSkirmishWave}
          onWeatherChange={handleWeatherChange}
        />
      )}

      {showMapSelect && (
        <MapSelectionModal
          initialMapId={mapId}
          onSelectAndDeploy={handleDeployMap}
          onClose={() => setShowMapSelect(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettings(false)}
          onSimulateCrashTest={() => {
            setShowSettings(false);
            setCrashReport({
              id: `test-${Date.now()}`,
              message: 'Diagnostic Crash Handler Verification Test',
              stack: 'Triggered manually from Field Settings to verify fault recovery.',
              source: 'simulation',
              timestamp: new Date().toLocaleTimeString(),
            });
          }}
        />
      )}

      {crashReport && (
        <CrashOverlay
          report={crashReport}
          onRecover={() => {
            setCrashReport(null);
          }}
          onClearField={() => {
            setCrashReport(null);
            handleDeployMap(mapId);
          }}
          onMainMenu={() => {
            setCrashReport(null);
            setScreenState('title');
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  const [fatalCrash, setFatalCrash] = useState<CrashReport | null>(null);

  return (
    <CrashErrorBoundary onCrash={setFatalCrash}>
      {fatalCrash ? (
        <CrashOverlay
          report={fatalCrash}
          onRecover={() => window.location.reload()}
          onClearField={() => window.location.reload()}
          onMainMenu={() => window.location.reload()}
        />
      ) : (
        <AppContent />
      )}
    </CrashErrorBoundary>
  );
}
