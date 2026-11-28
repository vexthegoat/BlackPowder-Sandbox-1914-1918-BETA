export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type Faction = 'entente' | 'central';

export type TeamStance = 'attack' | 'defend';

export type UnitKind =
  | 'rifleman'
  | 'assault'
  | 'machinegunner'
  | 'officer'
  | 'artillery'
  | 'mortar'
  | 'biplane';

export type WeaponReceiverId =
  | 'bolt_rifle'
  | 'carbine'
  | 'trench_shotgun'
  | 'smg'
  | 'heavy_mg';

export type MuzzleAttachmentId =
  | 'none'
  | 'bayonet'
  | 'compensator'
  | 'rifle_grenade';

export type OpticAttachmentId =
  | 'iron_sights'
  | 'trench_periscope'
  | 'sniper_scope';

export type AmmoTypeId =
  | 'fmj'
  | 'armor_piercing'
  | 'incendiary'
  | 'hollow_point';

export type StockAttachmentId =
  | 'standard_wood'
  | 'light_carbine'
  | 'reinforced_trench';

export interface WeaponLoadout {
  receiver: WeaponReceiverId;
  muzzle: MuzzleAttachmentId;
  optic: OpticAttachmentId;
  ammo: AmmoTypeId;
  stock: StockAttachmentId;
}

export interface ComputedWeaponStats {
  name: string;
  damage: number;
  penetration: number;
  muzzleVelocity: number;
  range: number;
  fireInterval: number;
  boltCycleTime: number;
  isBoltAction: boolean;
  magazineSize: number;
  reloadTime: number;
  spreadRad: number;
  pellets: number;
  blastRadius: number;
  bleedMultiplier: number;
  incendiary: boolean;
  meleeBonus: number;
  ricochetBonus: number;
}

export type BodyZone = 'head' | 'torso' | 'arms' | 'legs';

export interface WoundEntry {
  zone: BodyZone;
  severity: 'graze' | 'deep' | 'arterial' | 'shrapnel';
  bleeding: boolean;
}

export interface HealthState {
  head: number;   // 0..100
  torso: number;  // 0..100
  arms: number;   // 0..100
  legs: number;   // 0..100
  blood: number;  // 0..100 (liters proxy)
  bleedRate: number; // blood lost per second
  shock: number;  // 0..100 suppression/stagger
  helmetIntact: boolean;
  wounds: WoundEntry[];
  missingLimb: 'none' | 'left_arm' | 'right_arm' | 'leg' | 'head';
}

export type SoldierActionState =
  | 'idle'
  | 'walking'
  | 'aiming'
  | 'firing'
  | 'bolt_cycling'
  | 'reloading'
  | 'scattering'
  | 'in_cover'
  | 'rescuing'
  | 'carrying'
  | 'healing'
  | 'being_carried'
  | 'being_healed'
  | 'flying'
  | 'crashing'
  | 'dying'
  | 'ragdoll'
  | 'dead';

export interface RagdollState {
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  angVelX: number;
  angVelY: number;
  angVelZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  bounces: number;
  settled: boolean;
  flingSource: 'artillery' | 'explosion' | 'bullet';
}

export interface Unit {
  id: string;
  faction: Faction;
  kind: UnitKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number; // yaw angle in radians
  health: HealthState;
  loadout: WeaponLoadout;
  stats: ComputedWeaponStats;
  ammoInMag: number;
  action: SoldierActionState;
  actionTimer: number;
  firingTimer: number;
  fireCooldown: number;
  walkPhase: number;
  recoilOffset: number;
  boltPhase: number;   // 0..1 during bolt_cycling
  reloadPhase: number; // 0..1 during reloading
  deathTimer: number;
  deathTiltDir: number;
  ragdoll: RagdollState;
  targetUnitId: string | null;
  scatterTargetX: number | null;
  scatterTargetZ: number | null;
  isSplittingFromArtillery: boolean;
  artillerySplitTimer: number;
  inTrench: boolean;
  hitFlashTimer: number;
  muzzleFlashTimer: number;
  rotProgress: number;
  aiPersonality: 'cautious' | 'aggressive' | 'dutiful';
  aiGoal: 'idle_patrol' | 'seek_cover' | 'seek_aid' | 'engage' | 'scatter' | 'air_patrol' | 'rescue';
  wanderX: number | null;
  wanderZ: number | null;
  wanderCooldown: number;
  stuckTimer: number;
  wallDetourTimer: number;
  flankDir: number;
  reloadBoostTimer: number;
  // NPC wounded rescue & field healing interaction
  carryingUnitId: string | null;
  carriedByUnitId: string | null;
  rescueTargetX: number | null;
  rescueTargetZ: number | null;
  rescueHealUnitId: string | null;
  rescueRollDone: boolean;
  rescueCooldown: number;
  // Aerial biplane flight state
  bankAngle: number;
  pitchAngle: number;
  propPhase: number;
  bombCooldown: number;
  flightOrbitOffset: number;
  crashExploded: boolean;
  kills: number;
}

export type FortificationKind =
  | 'trench'
  | 'sandbags'
  | 'barbed_wire'
  | 'pillbox'
  | 'supply_crate';

export interface Fortification {
  id: string;
  kind: FortificationKind;
  x: number;
  y: number;
  z: number;
  rotation: number;
  hp: number;
  maxHp: number;
  radius: number;
  length: number;
  materialType: 'wood' | 'sandbag' | 'concrete' | 'metal' | 'dirt';
}

export type PropKind = 'tree' | 'ruin_wall' | 'crate' | 'telegraph_pole' | 'boulder';

export interface TerrainProp {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotation: number;
  scale: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  fallAngle: number;
  fallDir: number;
  materialType: 'wood' | 'stone';
}

export type ImpactMaterial = 'dirt' | 'wood' | 'sandbag' | 'steel' | 'stone' | 'flesh';

export interface Projectile {
  id: string;
  ownerId: string;
  faction: Faction;
  kind: 'bullet' | 'shell' | 'mortar_shell' | 'rifle_grenade';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  penetration: number;
  blastRadius: number;
  bleedMultiplier: number;
  incendiary: boolean;
  ricochetCount: number;
  age: number;
  maxAge: number;
  alive: boolean;
}

export type WeatherType = 'clear' | 'rain' | 'fog' | 'snow' | 'gas';

export interface WeatherState {
  type: WeatherType;
  intensity: number; // 0..1
  windSpeed: number; // -15..15 (along X/Z)
  windAngle: number; // radians
  lightningFlash: number; // 0..1
}

export type MapId = 'somme' | 'verdun' | 'passchendaele' | 'belleau';

export interface MapConfig {
  id: MapId;
  name: string;
  year: string;
  sector: string;
  description: string;
  tacticalNote: string;
  defaultWeather: WeatherType;
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  groundBaseColor: string;
  groundAccentColor: string;
  mudFactor: number;
  elevationScale: number;
  width: number;
  depth: number;
}

export interface Crater {
  x: number;
  z: number;
  radius: number;
  depth: number;
}

export type ToolMode =
  | 'place_unit'
  | 'build_fortification'
  | 'artillery_strike'
  | 'inspect'
  | 'erase';

export type GoreLevel = 'standard' | 'heavy' | 'minimal';

export interface GameSettings {
  masterVolume: number; // 0..1
  goreLevel: GoreLevel;
  weatherIntensity: number; // 0..1
  cameraShake: boolean;
  aiArtillerySplit: boolean;
  shadowsEnabled: boolean;
  ragdollDuration: number; // seconds before body settles permanently
}

export interface BattleSnapshot {
  ententeAlive: number;
  centralAlive: number;
  ententeKia: number;
  centralKia: number;
  activeProjectiles: number;
  cratersCount: number;
  fortificationsCount: number;
  paused: boolean;
  simSpeed: number;
  elapsedTime: number;
}

export interface CrashReport {
  id: string;
  message: string;
  stack?: string;
  source: 'react' | 'window' | 'promise' | 'webgl' | 'simulation';
  timestamp: string;
}
