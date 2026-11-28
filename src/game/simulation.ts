import { soundEngine } from './audio';
import { createInitialMapLayout, MAP_CONFIGS } from './maps';
import {
  applyBulletHit,
  applyFieldMedicHeal,
  calculateMovementSpeed,
  computeArtilleryBlastImpulse,
  computeUnitAISteering,
  createInitialHealth,
  extractSolidObstacles,
  findRescueSafetyPoint,
  getUnitStandHeight,
  groundHeightWithCratersAndTrenches,
  isPointInTrench,
  isUnitEligibleRescuer,
  isUnitSeriouslyWounded,
  resolveBulletMaterialImpact,
  resolveObstacleCollisions,
  rollWoundedRescueChance,
  stepRagdollBody,
  tickBleedAndShock,
} from './physics';
import type {
  BattleSnapshot,
  Crater,
  Faction,
  Fortification,
  FortificationKind,
  GameSettings,
  ImpactMaterial,
  MapId,
  Projectile,
  TeamStance,
  TerrainProp,
  Unit,
  UnitKind,
  WeaponLoadout,
  WeatherState,
  WeatherType,
} from './types';
import { computeWeaponStats, getDefaultLoadoutForUnit } from './weapons';

export interface VisualEffectEvent {
  type:
    | 'muzzle_flash'
    | 'brass_casing'
    | 'impact'
    | 'blood_spray'
    | 'blood_pool'
    | 'gore_chunk'
    | 'corpse_flies'
    | 'plane_smoke'
    | 'explosion'
    | 'helmet_fly'
    | 'heal_pulse'
    | 'terrain_dirty';
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  material?: ImpactMaterial;
  radius?: number;
  count?: number;
  incendiary?: boolean;
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * Math.min(1, Math.max(0, t)));
}

export class BattlefieldSimulation {
  public mapId: MapId = 'somme';
  public units: Unit[] = [];
  public projectiles: Projectile[] = [];
  public fortifications: Fortification[] = [];
  public props: TerrainProp[] = [];
  public craters: Crater[] = [];
  public weather: WeatherState = {
    type: 'rain',
    intensity: 0.7,
    windSpeed: 4.5,
    windAngle: 0.35,
    lightningFlash: 0,
  };
  public teamStance: Record<Faction, TeamStance> = {
    entente: 'attack',
    central: 'attack',
  };
  public settings: GameSettings = {
    masterVolume: 0.6,
    goreLevel: 'standard',
    weatherIntensity: 0.7,
    cameraShake: true,
    aiArtillerySplit: true,
    shadowsEnabled: true,
    ragdollDuration: 12,
  };

  public paused = false;
  public simSpeed = 1;
  public elapsedTime = 0;
  public cameraTrauma = 0;
  public terrainNeedsRebuild = true;
  public events: VisualEffectEvent[] = [];

  private nextId = 1;
  private rngState = 1337;

  private rand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) % 4294967296;
    return this.rngState / 4294967296;
  }

  private genId(prefix: string): string {
    return `${prefix}-${this.nextId++}`;
  }

  public loadMap(mapId: MapId, spawnStarterSkirmish = false) {
    this.mapId = mapId;
    const cfg = MAP_CONFIGS[mapId];
    this.units = [];
    this.projectiles = [];
    this.events = [];
    this.elapsedTime = 0;
    this.cameraTrauma = 0;

    const layout = createInitialMapLayout(mapId);
    this.craters = layout.craters;
    this.fortifications = layout.fortifications;
    this.props = layout.props;

    // Ground initial fortifications & props
    for (const f of this.fortifications) {
      f.y = this.getHeightAt(f.x, f.z);
    }
    for (const p of this.props) {
      p.y = this.getHeightAt(p.x, p.z);
    }

    this.weather = {
      type: cfg.defaultWeather,
      intensity: this.settings.weatherIntensity,
      windSpeed: cfg.defaultWeather === 'snow' ? 7.5 : cfg.defaultWeather === 'rain' ? 5.0 : 2.5,
      windAngle: 0.35,
      lightningFlash: 0,
    };

    if (spawnStarterSkirmish) {
      this.spawnStarterForces();
    }
    this.terrainNeedsRebuild = true;
  }

  public deleteUnit(unitId: string): boolean {
    const idx = this.units.findIndex((u) => u.id === unitId);
    if (idx === -1) return false;
    const removed = this.units[idx];
    for (const u of this.units) {
      if (u.carryingUnitId === removed.id) {
        u.carryingUnitId = null;
        if (u.action === 'rescuing' || u.action === 'carrying') {
          u.action = 'idle';
        }
      }
      if (u.rescueHealUnitId === removed.id) {
        u.rescueHealUnitId = null;
        if (u.action === 'healing') u.action = 'idle';
      }
      if (u.carriedByUnitId === removed.id) {
        u.carriedByUnitId = null;
        if (u.action === 'being_carried' || u.action === 'being_healed') {
          u.action = 'idle';
          u.y = this.getStandHeightAt(u.x, u.z);
        }
      }
    }
    this.units.splice(idx, 1);
    return true;
  }

  public clearAllUnits() {
    this.units = [];
    this.projectiles = [];
    this.events = [];
  }

  public spawnStarterForces() {
    // Entente squad on left
    const ententeOffsets = [-26, -24, -22, -25, -23];
    const zOffsets = [-15, -6, 0, 7, 15];
    for (let i = 0; i < 5; i++) {
      const kind: UnitKind = i === 2 ? 'machinegunner' : i === 3 ? 'assault' : 'rifleman';
      this.spawnUnit('entente', kind, ententeOffsets[i], zOffsets[i]);
    }
    this.spawnUnit('entente', 'artillery', -36, -10);

    // Central Powers squad on right
    const centralOffsets = [26, 24, 22, 25, 23];
    for (let i = 0; i < 5; i++) {
      const kind: UnitKind = i === 2 ? 'machinegunner' : i === 1 ? 'assault' : 'rifleman';
      this.spawnUnit('central', kind, centralOffsets[i], zOffsets[i]);
    }
    this.spawnUnit('central', 'artillery', 36, 10);
  }

  public getHeightAt(x: number, z: number): number {
    return groundHeightWithCratersAndTrenches(
      this.mapId,
      x,
      z,
      this.craters,
      this.fortifications,
    );
  }

  public getStandHeightAt(x: number, z: number): number {
    return getUnitStandHeight(
      this.mapId,
      x,
      z,
      this.craters,
      this.fortifications,
    );
  }

  public spawnUnit(
    faction: Faction,
    kind: UnitKind,
    x: number,
    z: number,
    customLoadout?: WeaponLoadout,
  ): Unit {
    const loadout = customLoadout
      ? { ...customLoadout }
      : getDefaultLoadoutForUnit(kind);
    const stats = computeWeaponStats(loadout, kind);
    const isPlane = kind === 'biplane';
    const y = isPlane ? this.getHeightAt(x, z) + 10.8 : this.getStandHeightAt(x, z);
    const facing = faction === 'entente' ? 0 : Math.PI;
    const health = createInitialHealth(kind);
    if (isPlane) {
      health.helmetIntact = false;
    }

    const unit: Unit = {
      id: this.genId('u'),
      faction,
      kind,
      x,
      y,
      z,
      vx: isPlane ? Math.cos(facing) * 15 : 0,
      vy: 0,
      vz: isPlane ? -Math.sin(facing) * 15 : 0,
      facing,
      health,
      loadout,
      stats,
      ammoInMag: stats.magazineSize,
      action: isPlane ? 'flying' : 'idle',
      actionTimer: 0,
      firingTimer: 0,
      fireCooldown: this.rand() * 0.4,
      walkPhase: this.rand() * Math.PI * 2,
      recoilOffset: 0,
      boltPhase: 0,
      reloadPhase: 0,
      deathTimer: 0,
      deathTiltDir: this.rand() > 0.5 ? 1 : -1,
      ragdoll: {
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        angVelX: 0,
        angVelY: 0,
        angVelZ: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        bounces: 0,
        settled: false,
        flingSource: 'bullet',
      },
      targetUnitId: null,
      scatterTargetX: null,
      scatterTargetZ: null,
      isSplittingFromArtillery: false,
      artillerySplitTimer: 0,
      inTrench: isPlane ? false : isPointInTrench(x, z, this.fortifications),
      hitFlashTimer: 0,
      muzzleFlashTimer: 0,
      rotProgress: 0,
      aiPersonality:
        kind === 'assault'
          ? 'aggressive'
          : this.rand() < 0.45
            ? 'cautious'
            : 'dutiful',
      aiGoal: isPlane ? 'air_patrol' : 'idle_patrol',
      wanderX: null,
      wanderZ: null,
      wanderCooldown: 0.6 + this.rand() * 2.4,
      stuckTimer: 0,
      wallDetourTimer: 0,
      flankDir: this.rand() > 0.5 ? 1 : -1,
      reloadBoostTimer: 0,
      carryingUnitId: null,
      carriedByUnitId: null,
      rescueTargetX: null,
      rescueTargetZ: null,
      rescueHealUnitId: null,
      rescueRollDone: false,
      rescueCooldown: 0,
      bankAngle: 0,
      pitchAngle: 0,
      propPhase: this.rand() * Math.PI * 2,
      bombCooldown: 1.5 + this.rand() * 1.5,
      flightOrbitOffset: this.rand() * Math.PI * 2,
      crashExploded: false,
      kills: 0,
    };

    this.units.push(unit);
    return unit;
  }

  public customizeUnitLoadout(unitId: string, loadout: WeaponLoadout) {
    const u = this.units.find((item) => item.id === unitId);
    if (!u) return;
    u.loadout = { ...loadout };
    u.stats = computeWeaponStats(u.loadout, u.kind);
    u.ammoInMag = Math.min(u.ammoInMag, u.stats.magazineSize);
  }

  public placeFortification(
    kind: FortificationKind,
    x: number,
    z: number,
    rotation = Math.PI / 2,
  ): Fortification {
    const specs: Record<
      FortificationKind,
      { hp: number; radius: number; length: number; material: Fortification['materialType'] }
    > = {
      trench: { hp: 700, radius: 3.4, length: 9.0, material: 'dirt' },
      sandbags: { hp: 280, radius: 2.0, length: 5.2, material: 'sandbag' },
      barbed_wire: { hp: 160, radius: 2.2, length: 5.8, material: 'metal' },
      pillbox: { hp: 820, radius: 2.8, length: 4.4, material: 'concrete' },
      supply_crate: { hp: 110, radius: 1.4, length: 2.2, material: 'wood' },
    };

    const spec = specs[kind];
    const fort: Fortification = {
      id: this.genId('fort'),
      kind,
      x,
      y: this.getHeightAt(x, z),
      z,
      rotation,
      hp: spec.hp,
      maxHp: spec.hp,
      radius: spec.radius,
      length: spec.length,
      materialType: spec.material,
    };

    this.fortifications.push(fort);
    if (kind === 'trench') {
      this.terrainNeedsRebuild = true;
    }
    return fort;
  }

  public callArtilleryStrike(targetX: number, targetZ: number, faction: Faction = 'entente') {
    const aimX = targetX + (this.rand() - 0.5) * 2.0;
    const aimZ = targetZ + (this.rand() - 0.5) * 2.0;
    const startX = aimX - (faction === 'entente' ? 16 : -16);
    const startY = 30;
    const startZ = aimZ + (this.rand() - 0.5) * 3.0;
    const groundY = this.getHeightAt(aimX, aimZ);
    const gravity = 16.0;
    const flightTime = 1.35;
    const vx = (aimX - startX) / flightTime;
    const vz = (aimZ - startZ) / flightTime;
    const vy = (groundY - startY + 0.5 * gravity * flightTime * flightTime) / flightTime;

    const shell: Projectile = {
      id: this.genId('shell'),
      ownerId: 'offmap-battery',
      faction,
      kind: 'shell',
      x: startX,
      y: startY,
      z: startZ,
      vx,
      vy,
      vz,
      damage: 195,
      penetration: 3.8,
      blastRadius: 7.2,
      bleedMultiplier: 2.4,
      incendiary: false,
      ricochetCount: 0,
      age: 0,
      maxAge: 6,
      alive: true,
    };
    this.projectiles.push(shell);
  }

  public eraseNear(x: number, z: number, radius = 3.2) {
    this.units = this.units.filter((u) => Math.hypot(u.x - x, u.z - z) > radius);
    const beforeForts = this.fortifications.length;
    this.fortifications = this.fortifications.filter((f) => {
      const keep = Math.hypot(f.x - x, f.z - z) > radius;
      return keep;
    });
    if (this.fortifications.length !== beforeForts) {
      this.terrainNeedsRebuild = true;
    }
  }

  public setWeather(type: WeatherType, intensity?: number, windSpeed?: number) {
    this.weather.type = type;
    if (intensity !== undefined) this.weather.intensity = intensity;
    if (windSpeed !== undefined) this.weather.windSpeed = windSpeed;
  }

  public setTeamStance(faction: Faction, stance: TeamStance) {
    this.teamStance[faction] = stance;
  }

  public step(rawDt: number) {
    const dt = Math.min(rawDt, 0.05) * (this.paused ? 0 : this.simSpeed);
    this.cameraTrauma = Math.max(0, this.cameraTrauma - Math.min(rawDt, 0.05) * 1.4);

    if (this.weather.lightningFlash > 0) {
      this.weather.lightningFlash = Math.max(0, this.weather.lightningFlash - rawDt * 2.8);
    } else if (
      this.weather.type === 'rain' &&
      this.weather.intensity > 0.6 &&
      this.rand() < 0.0025
    ) {
      this.weather.lightningFlash = 1.0;
    }

    if (dt <= 0) return;
    this.elapsedTime += dt;

    // 1. Update Units (AI, animations, health bleed, ragdolls)
    this.updateUnits(dt);

    // 2. Update Projectiles & Impact Physics
    this.updateProjectiles(dt);

    // 3. Update Prop falling animations
    for (const prop of this.props) {
      if (prop.destroyed && prop.fallAngle < Math.PI * 0.48) {
        prop.fallAngle = Math.min(Math.PI * 0.48, prop.fallAngle + dt * 2.4);
      }
    }

    // 4. Cap dead bodies if huge sandbox battles occur
    if (this.units.length > 140) {
      const deadIdx = this.units.findIndex(
        (u) => u.action === 'dead' && u.deathTimer > this.settings.ragdollDuration,
      );
      if (deadIdx !== -1) {
        this.units.splice(deadIdx, 1);
      }
    }
  }

  private updateUnits(dt: number) {
    const cfg = MAP_CONFIGS[this.mapId];
    const halfW = cfg.width * 0.48;
    const halfD = cfg.depth * 0.47;
    const fogVisionLimit =
      this.weather.type === 'fog'
        ? Math.max(18, 48 - this.weather.intensity * 26)
        : this.weather.type === 'gas'
          ? 34
          : 120;

    const solidObstacles = extractSolidObstacles(
      this.fortifications,
      this.props,
      this.units,
    );

    // Collect living Officer reload-boost aura positions
    const officers: Unit[] = [];
    for (let i = 0; i < this.units.length; i++) {
      const o = this.units[i];
      if (
        o.kind === 'officer' &&
        o.action !== 'dead' &&
        o.action !== 'dying' &&
        o.action !== 'ragdoll'
      ) {
        officers.push(o);
      }
    }

    // 45% chance NPC wounded rescue pairing pass (runs once per wound episode)
    for (let i = 0; i < this.units.length; i++) {
      const w = this.units[i];
      if (w.rescueCooldown > 0) w.rescueCooldown = Math.max(0, w.rescueCooldown - dt);
      if (w.kind === 'biplane') continue;

      if (
        w.rescueRollDone &&
        w.carriedByUnitId === null &&
        w.health.blood >= 78 &&
        w.health.bleedRate < 0.5 &&
        w.health.legs >= 65 &&
        w.health.torso >= 65
      ) {
        w.rescueRollDone = false;
      }

      if (isUnitSeriouslyWounded(w) && !w.rescueRollDone && w.rescueCooldown <= 0) {
        w.rescueRollDone = true;
        if (rollWoundedRescueChance(this.rand())) {
          let bestRescuer: Unit | null = null;
          let bestDist = 34;
          for (let j = 0; j < this.units.length; j++) {
            const cand = this.units[j];
            if (cand.id === w.id || cand.faction !== w.faction) continue;
            if (!isUnitEligibleRescuer(cand)) continue;
            const d = Math.hypot(cand.x - w.x, cand.z - w.z);
            if (d < bestDist) {
              bestDist = d;
              bestRescuer = cand;
            }
          }
          if (bestRescuer) {
            const enemies = this.units.filter((e) => e.faction !== w.faction);
            const safe = findRescueSafetyPoint(
              w.faction,
              w.x,
              w.z,
              this.fortifications,
              enemies,
            );
            bestRescuer.carryingUnitId = w.id;
            bestRescuer.action = 'rescuing';
            bestRescuer.aiGoal = 'rescue';
            bestRescuer.rescueTargetX = safe.x;
            bestRescuer.rescueTargetZ = safe.z;
            w.carriedByUnitId = bestRescuer.id;
          }
        }
      }
    }

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.hitFlashTimer > 0) u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);
      if (u.muzzleFlashTimer > 0) u.muzzleFlashTimer = Math.max(0, u.muzzleFlashTimer - dt);
      if (u.firingTimer > 0) u.firingTimer = Math.max(0, u.firingTimer - dt);
      if (u.recoilOffset > 0) u.recoilOffset = Math.max(0, u.recoilOffset - dt * 6);
      if (u.wallDetourTimer > 0) u.wallDetourTimer = Math.max(0, u.wallDetourTimer - dt);
      if (u.artillerySplitTimer > 0) u.artillerySplitTimer = Math.max(0, u.artillerySplitTimer - dt);

      // Update Officer reload boost aura (friendly units within 20m of a living Officer reload 85% faster)
      if (u.kind !== 'biplane') {
        let boosted = false;
        for (let k = 0; k < officers.length; k++) {
          const off = officers[k];
          if (off.faction === u.faction && Math.hypot(off.x - u.x, off.z - u.z) <= 20) {
            boosted = true;
            break;
          }
        }
        u.reloadBoostTimer = boosted ? 0.25 : Math.max(0, u.reloadBoostTimer - dt);
      }

      // Dedicated aerial biplane update
      if (u.kind === 'biplane') {
        this.updateBiplaneUnit(u, dt, i, fogVisionLimit);
        continue;
      }

      // Release any carried/healed comrade if this unit falls dead or ragdoll
      if (
        (u.action === 'dead' || u.action === 'dying' || u.action === 'ragdoll') &&
        (u.carryingUnitId !== null || u.rescueHealUnitId !== null)
      ) {
        const partnerId = u.carryingUnitId ?? u.rescueHealUnitId;
        const partner = this.units.find((p) => p.id === partnerId);
        if (partner) {
          partner.carriedByUnitId = null;
          if (partner.action === 'being_carried' || partner.action === 'being_healed') {
            partner.action = 'idle';
            partner.y = this.getStandHeightAt(partner.x, partner.z);
          }
        }
        u.carryingUnitId = null;
        u.rescueHealUnitId = null;
      }

      // Ragdoll physics state
      if (u.action === 'ragdoll') {
        u.deathTimer += dt;
        const gY = this.getStandHeightAt(u.x, u.z);
        const { bounced, impactSpeed } = stepRagdollBody(u, gY, dt);
        if (bounced && impactSpeed > 4.5) {
          this.events.push({
            type: 'blood_spray',
            x: u.x,
            y: u.y,
            z: u.z,
            count: 6,
          });
        }
        if (u.ragdoll.settled) {
          u.action = 'dead';
          this.events.push({ type: 'blood_pool', x: u.x, y: gY + 0.02, z: u.z });
        }
        continue;
      }

      if (u.action === 'dying') {
        u.deathTimer += dt;
        u.y = this.getStandHeightAt(u.x, u.z);
        if (u.deathTimer >= 0.65) {
          u.action = 'dead';
          this.events.push({ type: 'blood_pool', x: u.x, y: u.y + 0.02, z: u.z });
        }
        continue;
      }

      if (u.action === 'dead') {
        u.deathTimer += dt;
        // Dead bodies decompose and rot progressively over ~28 seconds
        u.rotProgress = Math.min(1, u.deathTimer / 28);
        if (u.rotProgress > 0.28 && u.rotProgress < 0.96 && this.rand() < dt * 1.45) {
          this.events.push({
            type: 'corpse_flies',
            x: u.x + (this.rand() - 0.5) * 0.5,
            y: u.y + 0.22,
            z: u.z + (this.rand() - 0.5) * 0.5,
            count: 2,
          });
        }
        continue;
      }

      // Realistic bleed & shock tick + blood trail drips when heavily bleeding
      const bledOut = tickBleedAndShock(u.health, dt);
      if (u.health.bleedRate > 1.2 && this.rand() < dt * Math.min(3.5, u.health.bleedRate * 0.45)) {
        this.events.push({
          type: 'blood_spray',
          x: u.x,
          y: u.y + 0.75,
          z: u.z,
          count: 2,
        });
        if (this.rand() < 0.35) {
          this.events.push({
            type: 'blood_pool',
            x: u.x + (this.rand() - 0.5) * 0.3,
            y: u.y + 0.02,
            z: u.z + (this.rand() - 0.5) * 0.3,
          });
        }
      }

      // Mustard gas weather damage
      if (this.weather.type === 'gas' && this.weather.intensity > 0.2) {
        const gasDmg = 2.4 * this.weather.intensity * dt;
        u.health.torso = Math.max(0, u.health.torso - gasDmg);
      }

      if (bledOut || u.health.torso <= 0 || u.health.head <= 0) {
        u.action = 'dying';
        u.deathTimer = 0;
        continue;
      }

      // Trench check & supply crate healing
      u.inTrench = isPointInTrench(u.x, u.z, this.fortifications);
      for (const f of this.fortifications) {
        if (f.hp <= 0) continue;
        const dist = Math.hypot(f.x - u.x, f.z - u.z);
        if (f.kind === 'supply_crate' && dist < 3.6 && u.health.bleedRate > 0) {
          u.health.bleedRate = Math.max(0, u.health.bleedRate - 2.5 * dt);
          u.health.blood = Math.min(100, u.health.blood + 4.0 * dt);
        }
        if (f.kind === 'barbed_wire' && dist < 2.2 && u.kind !== 'artillery') {
          u.health.legs = Math.max(20, u.health.legs - 6 * dt);
        }
      }

      if (u.fireCooldown > 0) {
        u.fireCooldown = Math.max(0, u.fireCooldown - dt);
      }

      // Handle Bolt-Action cycling animation timer (soldiers can cycle bolts while running!)
      const isBoltCycling = u.action === 'bolt_cycling';
      if (isBoltCycling) {
        u.actionTimer -= dt;
        u.boltPhase = 1 - Math.max(0, u.actionTimer / Math.max(0.05, u.stats.boltCycleTime));
        if (u.actionTimer <= 0) {
          u.action = 'idle';
          u.boltPhase = 0;
        }
      }

      // Handle Reloading animation timer (arms injury slows reload; nearby Officer boosts reload!)
      if (u.action === 'reloading') {
        const armFactor = 0.55 + 0.45 * (u.health.arms / 100);
        const officerBoost = u.reloadBoostTimer > 0 ? 1.85 : 1.0;
        u.actionTimer -= dt * armFactor * officerBoost;
        const totalReload = Math.max(0.1, u.stats.reloadTime);
        u.reloadPhase = 1 - Math.max(0, u.actionTimer / totalReload);
        if (u.actionTimer <= 0) {
          u.ammoInMag = u.stats.magazineSize;
          u.action = 'idle';
          u.reloadPhase = 0;
        }
        // Defending units or stationary units hold position while reloading; attacking units outside cover jog forward smoothly
        const attackJogReload =
          this.teamStance[u.faction] === 'attack' &&
          !u.inTrench &&
          u.kind !== 'artillery' &&
          u.kind !== 'mortar';
        if (!attackJogReload) {
          u.vx = 0;
          u.vz = 0;
          u.y = this.getStandHeightAt(u.x, u.z);
          continue;
        }
      }

      // NPC Wounded Rescue & Field Healing States
      if (u.action === 'being_carried') {
        const rescuer = this.units.find(
          (r) =>
            r.id === u.carriedByUnitId &&
            r.carryingUnitId === u.id &&
            r.action !== 'dead' &&
            r.action !== 'dying' &&
            r.action !== 'ragdoll',
        );
        if (!rescuer) {
          u.carriedByUnitId = null;
          u.action = 'idle';
          u.y = this.getStandHeightAt(u.x, u.z);
        } else {
          u.x = rescuer.x - Math.cos(rescuer.facing) * 0.16;
          u.z = rescuer.z + Math.sin(rescuer.facing) * 0.16;
          u.y = rescuer.y + 0.52;
          u.vx = rescuer.vx;
          u.vz = rescuer.vz;
          u.facing = rescuer.facing;
          // Carrying stabilizes severe hemorrhage slightly until treated
          u.health.bleedRate = Math.max(0, u.health.bleedRate - dt * 0.45);
          continue;
        }
      }

      if (u.action === 'being_healed') {
        const medic = this.units.find(
          (m) =>
            m.id === u.carriedByUnitId &&
            m.rescueHealUnitId === u.id &&
            m.action === 'healing',
        );
        u.vx = 0;
        u.vz = 0;
        u.y = this.getStandHeightAt(u.x, u.z);
        u.health.bleedRate = 0;
        if (!medic) {
          u.carriedByUnitId = null;
          u.action = 'idle';
        } else {
          continue;
        }
      }

      if (u.action === 'healing') {
        const patient = this.units.find((p) => p.id === u.rescueHealUnitId);
        u.vx = 0;
        u.vz = 0;
        u.y = this.getStandHeightAt(u.x, u.z);
        if (
          !patient ||
          patient.action === 'dead' ||
          patient.action === 'dying' ||
          patient.action === 'ragdoll'
        ) {
          u.rescueHealUnitId = null;
          u.carryingUnitId = null;
          u.rescueTargetX = null;
          u.rescueTargetZ = null;
          u.action = 'idle';
        } else {
          u.facing = lerpAngle(
            u.facing,
            Math.atan2(-(patient.z - u.z), patient.x - u.x),
            dt * 10,
          );
          u.actionTimer -= dt;
          if (this.rand() < dt * 4.5) {
            this.events.push({
              type: 'heal_pulse',
              x: patient.x,
              y: patient.y + 0.85,
              z: patient.z,
              count: 2,
            });
          }
          if (u.actionTimer <= 0) {
            applyFieldMedicHeal(patient.health);
            this.events.push({
              type: 'heal_pulse',
              x: patient.x,
              y: patient.y + 0.95,
              z: patient.z,
              count: 9,
            });
            patient.action = 'idle';
            patient.carriedByUnitId = null;
            patient.rescueCooldown = 12;
            u.action = 'idle';
            u.rescueHealUnitId = null;
            u.carryingUnitId = null;
            u.rescueTargetX = null;
            u.rescueTargetZ = null;
            u.rescueCooldown = 7;
          }
          continue;
        }
      }

      if (u.carryingUnitId !== null) {
        const wounded = this.units.find((w) => w.id === u.carryingUnitId);
        if (
          !wounded ||
          wounded.action === 'dead' ||
          wounded.action === 'dying' ||
          wounded.action === 'ragdoll'
        ) {
          if (wounded) wounded.carriedByUnitId = null;
          u.carryingUnitId = null;
          u.rescueTargetX = null;
          u.rescueTargetZ = null;
          u.action = 'idle';
        } else if (wounded.action !== 'being_carried') {
          // Phase 1: Sprint over to pick up wounded comrade
          const dx = wounded.x - u.x;
          const dz = wounded.z - u.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 1.65) {
            wounded.action = 'being_carried';
            wounded.carriedByUnitId = u.id;
            u.action = 'carrying';
            u.aiGoal = 'rescue';
            if (u.rescueTargetX === null || u.rescueTargetZ === null) {
              const safe = findRescueSafetyPoint(
                u.faction,
                wounded.x,
                wounded.z,
                this.fortifications,
                this.units.filter((e) => e.faction !== u.faction),
              );
              u.rescueTargetX = safe.x;
              u.rescueTargetZ = safe.z;
            }
          } else {
            const steer = computeUnitAISteering(
              u,
              null,
              this.units,
              this.projectiles,
              false,
              solidObstacles,
              u.flankDir,
              { x: (dx / (dist || 1)) * 1.15, z: (dz / (dist || 1)) * 1.15 },
              this.teamStance[u.faction],
            );
            const speed = calculateMovementSpeed(u, this.weather, cfg.mudFactor) * 1.12;
            const prevX = u.x;
            const prevZ = u.z;
            const res = resolveObstacleCollisions(
              prevX + steer.dirX * speed * dt,
              prevZ + steer.dirZ * speed * dt,
              0.52,
              solidObstacles,
              halfW,
              halfD,
              u.id,
            );
            u.x = res.x;
            u.z = res.z;
            u.vx = (u.x - prevX) / dt;
            u.vz = (u.z - prevZ) / dt;
            const moved = Math.hypot(u.x - prevX, u.z - prevZ);
            u.walkPhase += moved * 3.1;
            u.action = 'rescuing';
            u.aiGoal = 'rescue';
            if (moved > 0.002) {
              u.facing = lerpAngle(u.facing, Math.atan2(-(u.z - prevZ), u.x - prevX), dt * 9);
            }
            u.y = this.getStandHeightAt(u.x, u.z);
          }
          continue;
        } else {
          // Phase 2: Carry wounded comrade to safety, then set down and heal
          const safeX = u.rescueTargetX ?? (u.faction === 'entente' ? -30 : 30);
          const safeZ = u.rescueTargetZ ?? u.z;
          const dx = safeX - u.x;
          const dz = safeZ - u.z;
          const dist = Math.hypot(dx, dz);

          if (dist <= 1.85 || u.stuckTimer > 1.8) {
            const dropX = Math.max(-halfW + 1, Math.min(halfW - 1, u.x + Math.cos(u.facing) * 0.85));
            const dropZ = Math.max(-halfD + 1, Math.min(halfD - 1, u.z - Math.sin(u.facing) * 0.85));
            wounded.x = dropX;
            wounded.z = dropZ;
            wounded.y = this.getStandHeightAt(dropX, dropZ);
            wounded.vx = 0;
            wounded.vz = 0;
            wounded.action = 'being_healed';
            wounded.carriedByUnitId = u.id;

            u.carryingUnitId = null;
            u.rescueHealUnitId = wounded.id;
            u.action = 'healing';
            u.actionTimer = 2.6;
            u.aiGoal = 'rescue';
            u.stuckTimer = 0;
            u.vx = 0;
            u.vz = 0;
            u.y = this.getStandHeightAt(u.x, u.z);
          } else {
            const steer = computeUnitAISteering(
              u,
              null,
              this.units,
              this.projectiles,
              false,
              solidObstacles,
              u.flankDir,
              { x: (dx / (dist || 1)) * 1.1, z: (dz / (dist || 1)) * 1.1 },
              this.teamStance[u.faction],
            );
            const speed = calculateMovementSpeed(u, this.weather, cfg.mudFactor) * 0.84;
            const prevX = u.x;
            const prevZ = u.z;
            const res = resolveObstacleCollisions(
              prevX + steer.dirX * speed * dt,
              prevZ + steer.dirZ * speed * dt,
              0.52,
              solidObstacles,
              halfW,
              halfD,
              u.id,
            );
            u.x = res.x;
            u.z = res.z;
            u.vx = (u.x - prevX) / dt;
            u.vz = (u.z - prevZ) / dt;
            const moved = Math.hypot(u.x - prevX, u.z - prevZ);
            if (res.collided || moved < speed * dt * 0.55) {
              u.stuckTimer += dt;
              if (u.stuckTimer > 0.28) u.wallDetourTimer = 1.25;
              if (u.stuckTimer > 1.8) {
                u.flankDir *= -1;
              }
            } else {
              u.stuckTimer = Math.max(0, u.stuckTimer - dt * 2);
            }
            u.walkPhase += moved * 2.7;
            u.action = 'carrying';
            u.aiGoal = 'rescue';
            if (moved > 0.002) {
              u.facing = lerpAngle(u.facing, Math.atan2(-(u.z - prevZ), u.x - prevX), dt * 8);
            }
            u.y = this.getStandHeightAt(u.x, u.z);
          }
          continue;
        }
      }

      // Trigger reload if magazine empty
      if (u.ammoInMag <= 0 && u.action !== 'reloading') {
        u.action = 'reloading';
        u.actionTimer = u.stats.reloadTime;
        u.reloadPhase = 0;
        const attackJogReload =
          this.teamStance[u.faction] === 'attack' &&
          !u.inTrench &&
          u.kind !== 'artillery' &&
          u.kind !== 'mortar';
        if (!attackJogReload) {
          u.vx = 0;
          u.vz = 0;
          u.y = this.getStandHeightAt(u.x, u.z);
          continue;
        }
      }

      // Find nearest living enemy within awareness range
      let bestTarget: Unit | null = null;
      let bestDist = Infinity;
      const detectRange = Math.min(Math.max(u.stats.range * 1.3, 28), fogVisionLimit);
      for (let j = 0; j < this.units.length; j++) {
        const cand = this.units[j];
        if (
          cand.faction === u.faction ||
          cand.action === 'dead' ||
          cand.action === 'dying' ||
          cand.action === 'crashing' ||
          cand.action === 'ragdoll'
        ) {
          continue;
        }
        const d = Math.hypot(cand.x - u.x, cand.z - u.z);
        if (d < bestDist && d <= detectRange) {
          bestDist = d;
          bestTarget = cand;
        }
      }
      u.targetUnitId = bestTarget ? bestTarget.id : null;

      // Autonomous "mind their own" goal selection
      let autonomousVec: { x: number; z: number } | null = null;
      let autonomousWantsStop = false;
      const stance = this.teamStance[u.faction];
      const needsAid =
        (stance === 'defend'
          ? u.health.blood < 62 || u.health.bleedRate > 1.8
          : u.health.blood < 42) &&
        u.kind !== 'artillery' &&
        u.kind !== 'mortar';

      if (needsAid) {
        let bestAidX: number | null = null;
        let bestAidZ: number | null = null;
        let bestAidD = stance === 'attack' ? 16 : 26;
        for (const f of this.fortifications) {
          if (f.hp <= 0) continue;
          const validAid =
            f.kind === 'supply_crate' || (stance === 'defend' && f.kind === 'trench');
          if (validAid) {
            const d = Math.hypot(f.x - u.x, f.z - u.z);
            if (d < bestAidD) {
              bestAidD = d;
              bestAidX = f.x;
              bestAidZ = f.z;
            }
          }
        }
        if (bestAidX !== null && bestAidZ !== null && bestAidD > 1.8) {
          u.aiGoal = 'seek_aid';
          const d = bestAidD || 1;
          autonomousVec = {
            x: ((bestAidX - u.x) / d) * 0.95,
            z: ((bestAidZ - u.z) / d) * 0.95,
          };
        }
      }

      let hasEnemyToCharge = bestTarget !== null;

      if (!autonomousVec && !bestTarget && u.kind !== 'artillery' && u.kind !== 'mortar') {
        if (stance === 'defend') {
          // Defending team goes out to the nearest friendly-side trench cover and holds its defensive line
          let insideCenteredTrench = false;
          for (const f of this.fortifications) {
            if (f.hp <= 0 || f.kind !== 'trench') continue;
            const cos = Math.cos(-f.rotation);
            const sin = Math.sin(-f.rotation);
            const lx = (u.x - f.x) * cos - (u.z - f.z) * sin;
            const lz = (u.x - f.x) * sin + (u.z - f.z) * cos;
            if (Math.abs(lx) <= f.length * 0.5 - 0.6 && Math.abs(lz) <= 0.72) {
              insideCenteredTrench = true;
              break;
            }
          }
          if (!insideCenteredTrench) {
            let nearTrenchX: number | null = null;
            let nearTrenchZ: number | null = null;
            let nearTrenchD = 52.0;
            for (const f of this.fortifications) {
              if (f.hp <= 0 || f.kind !== 'trench') continue;
              const friendlySide = u.faction === 'entente' ? f.x <= 4 : f.x >= -4;
              const d = Math.hypot(f.x - u.x, f.z - u.z) + (friendlySide ? 0 : 18);
              if (d < nearTrenchD) {
                nearTrenchD = d;
                nearTrenchX = f.x;
                nearTrenchZ = f.z;
              }
            }
            if (nearTrenchX !== null && nearTrenchZ !== null) {
              u.aiGoal = 'seek_cover';
              const rawD = Math.hypot(nearTrenchX - u.x, nearTrenchZ - u.z) || 1;
              autonomousVec = {
                x: ((nearTrenchX - u.x) / rawD) * 0.9,
                z: ((nearTrenchZ - u.z) / rawD) * 0.9,
              };
            } else {
              u.aiGoal = 'idle_patrol';
              autonomousWantsStop = true;
            }
          } else {
            u.aiGoal = 'seek_cover';
            autonomousWantsStop = true;
          }
        } else {
          // Attacking team advances toward distant living enemies across No Man's Land (including leaving trenches!)
          let longRangeEnemy: Unit | null = null;
          let longRangeDist = Infinity;
          for (let j = 0; j < this.units.length; j++) {
            const cand = this.units[j];
            if (
              cand.faction === u.faction ||
              cand.kind === 'biplane' ||
              cand.action === 'dead' ||
              cand.action === 'dying' ||
              cand.action === 'crashing' ||
              cand.action === 'ragdoll'
            ) {
              continue;
            }
            const d = Math.hypot(cand.x - u.x, cand.z - u.z);
            if (d < longRangeDist) {
              longRangeDist = d;
              longRangeEnemy = cand;
            }
          }

          if (longRangeEnemy && longRangeDist > 1.5) {
            hasEnemyToCharge = true;
            u.aiGoal = 'engage';
            autonomousVec = {
              x: ((longRangeEnemy.x - u.x) / longRangeDist) * 0.95,
              z: ((longRangeEnemy.z - u.z) / longRangeDist) * 0.95,
            };
          } else {
            // No enemies yet: attacking units hold ready facing the enemy front without running backward into trenches
            u.aiGoal = u.inTrench ? 'seek_cover' : 'idle_patrol';
            autonomousWantsStop = true;
          }
        }
      } else if (bestTarget && !autonomousVec) {
        u.aiGoal = 'engage';
      }

      // Check whether an airborne shell is actually incoming nearby vs static enemy artillery
      const incomingShellThreat = this.projectiles.some((p) => {
        if (!p.alive || (p.kind !== 'shell' && p.kind !== 'mortar_shell')) return false;
        const predX = p.x + p.vx * 0.85;
        const predZ = p.z + p.vz * 0.85;
        return Math.min(Math.hypot(u.x - p.x, u.z - p.z), Math.hypot(u.x - predX, u.z - predZ)) < 18;
      });

      // Compute AI steering (includes splitting up from enemy artillery & unified wall/model avoidance!)
      const steering = computeUnitAISteering(
        u,
        bestTarget,
        this.units,
        this.projectiles,
        this.settings.aiArtillerySplit,
        solidObstacles,
        u.flankDir,
        autonomousVec,
        stance,
      );
      if (steering.splitting) {
        u.artillerySplitTimer = 1.15;
      }
      // Urgent artillery sprint/scatter only for incoming shells or tight overlap; smooth separation otherwise
      u.isSplittingFromArtillery = incomingShellThreat || (steering.splitting && u.artillerySplitTimer > 0.85);
      if (incomingShellThreat) u.aiGoal = 'scatter';

      const effectiveRange = Math.min(u.stats.range, fogVisionLimit);
      const canShootTarget =
        bestTarget !== null &&
        bestDist <= effectiveRange &&
        !(u.kind === 'artillery' && bestDist < 10);

      // Defending units hold their position/cover while firing; attacking infantry run until reaching
      // a forward/enemy trench or closing very close to the enemy!
      const holdingDefensiveGround = stance === 'defend';
      const closeCombatDist =
        u.kind === 'artillery' || u.kind === 'mortar'
          ? effectiveRange
          : u.kind === 'assault'
            ? 3.8
            : u.kind === 'machinegunner'
              ? 9.5
              : 5.5;
      const reachedAssaultTrench =
        u.inTrench &&
        bestTarget !== null &&
        (bestDist <= 18.0 || (u.faction === 'entente' ? u.x > -4 : u.x < 4));
      const infantryNeedsAdvance =
        bestTarget !== null && !reachedAssaultTrench && bestDist > closeCombatDist;

      const shouldMove =
        incomingShellThreat ||
        steering.splitting ||
        autonomousVec !== null ||
        (u.wallDetourTimer > 0 && !holdingDefensiveGround) ||
        (!autonomousWantsStop &&
          !holdingDefensiveGround &&
          (!canShootTarget || infantryNeedsAdvance));

      // Gentle ladder guidance when climbing out of a trench toward an objective/enemy
      let steerX = steering.dirX;
      let steerZ = steering.dirZ;
      if (shouldMove && u.inTrench && u.kind !== 'artillery' && u.kind !== 'mortar') {
        for (const f of this.fortifications) {
          if (f.hp <= 0 || f.kind !== 'trench') continue;
          const cos = Math.cos(-f.rotation);
          const sin = Math.sin(-f.rotation);
          const lx = (u.x - f.x) * cos - (u.z - f.z) * sin;
          const lz = (u.x - f.x) * sin + (u.z - f.z) * cos;
          const halfLen = f.length * 0.5;
          if (Math.abs(lx) <= halfLen && Math.abs(lz) <= 1.25) {
            const localVelZ = steerX * sin + steerZ * cos;
            const localVelX = steerX * cos - steerZ * sin;
            const exitingFront = lz > 0.35 && localVelZ > 0.25;
            const exitingRear = lz < -0.35 && localVelZ < -0.25;
            if (exitingFront || exitingRear) {
              const frontOffset = Math.min(2.1, halfLen * 0.5);
              const ladderLx = exitingFront
                ? Math.abs(lx - frontOffset) < Math.abs(lx + frontOffset)
                  ? frontOffset
                  : -frontOffset
                : 0;
              const dLx = ladderLx - lx;
              if (Math.abs(dLx) > 0.45 && Math.abs(dLx) < 3.4) {
                const nLx = localVelX + Math.sign(dLx) * 0.55;
                const invCos = Math.cos(f.rotation);
                const invSin = Math.sin(f.rotation);
                const wx = nLx * invCos - localVelZ * invSin;
                const wz = nLx * invSin + localVelZ * invCos;
                const wLen = Math.hypot(wx, wz) || 1;
                steerX = wx / wLen;
                steerZ = wz / wLen;
              }
            }
            break;
          }
        }
      }

      if (shouldMove && (Math.abs(steerX) > 0.05 || Math.abs(steerZ) > 0.05)) {
        const isCharging =
          stance === 'attack' &&
          hasEnemyToCharge &&
          u.kind !== 'artillery' &&
          u.kind !== 'mortar' &&
          (infantryNeedsAdvance || (!bestTarget && autonomousVec !== null));
        const reloadJogFactor = u.action === 'reloading' ? 0.65 : 1.0;
        const speed =
          calculateMovementSpeed(u, this.weather, cfg.mudFactor) *
          (isCharging ? 1.24 : 1.0) *
          reloadJogFactor;
        u.vx = steerX * speed;
        u.vz = steerZ * speed;
        const prevX = u.x;
        const prevZ = u.z;
        const nextX = prevX + u.vx * dt;
        const nextZ = prevZ + u.vz * dt;

        const resolved = resolveObstacleCollisions(
          nextX,
          nextZ,
          u.kind === 'artillery' ? 1.55 : 0.52,
          solidObstacles,
          halfW,
          halfD,
          u.id,
        );
        u.x = resolved.x;
        u.z = resolved.z;

        const movedDist = Math.hypot(u.x - prevX, u.z - prevZ);
        if (resolved.collided || movedDist < speed * dt * 0.48) {
          u.stuckTimer += dt;
          if (u.stuckTimer > 0.32) {
            u.wallDetourTimer = 1.45;
          }
          if (u.stuckTimer > 1.85) {
            u.flankDir *= -1;
            u.stuckTimer = 0;
            u.wanderX = null;
            u.wanderZ = null;
          }
        } else {
          u.stuckTimer = Math.max(0, u.stuckTimer - dt * 2.5);
        }

        u.walkPhase += movedDist * 2.9;
        if (u.firingTimer <= 0 && u.action !== 'bolt_cycling' && u.action !== 'reloading') {
          u.action = incomingShellThreat || isCharging ? 'scattering' : 'walking';
        }

        if (movedDist > 0.015) {
          const moveYaw = Math.atan2(-(u.z - prevZ), u.x - prevX);
          u.facing = lerpAngle(u.facing, moveYaw, dt * 8.0);
        }
      } else {
        u.vx = 0;
        u.vz = 0;
        if (u.action !== 'bolt_cycling' && u.action !== 'reloading') {
          if (bestTarget) {
            const targetYaw = Math.atan2(-(bestTarget.z - u.z), bestTarget.x - u.x);
            u.facing = lerpAngle(u.facing, targetYaw, dt * 11.0);
            u.action = u.firingTimer > 0 ? 'firing' : 'aiming';
          } else {
            const frontYaw = u.faction === 'entente' ? 0 : Math.PI;
            u.facing = lerpAngle(u.facing, frontYaw, dt * 6.0);
            u.action = u.inTrench ? 'in_cover' : 'idle';
          }
        }
      }

      u.y = this.getStandHeightAt(u.x, u.z);

      // Melee bayonet check for close-quarters assault/rifleman
      if (
        bestTarget &&
        bestTarget.kind !== 'biplane' &&
        bestDist < 2.1 &&
        u.stats.meleeBonus > 0 &&
        u.fireCooldown <= 0 &&
        u.action !== 'bolt_cycling' &&
        u.action !== 'reloading'
      ) {
        const hit = applyBulletHit(
          bestTarget.health,
          u.stats.meleeBonus,
          1.4,
          1.6,
          0.55,
          false,
          this.rand(),
        );
        u.fireCooldown = 0.75;
        u.firingTimer = 0.16;
        u.recoilOffset = 0.25;
        this.events.push({
          type: 'blood_spray',
          x: bestTarget.x,
          y: bestTarget.y + 1.0,
          z: bestTarget.z,
          count: 10,
        });
        if (hit.killed) {
          bestTarget.action = 'dying';
          bestTarget.deathTimer = 0;
          u.kills++;
        }
        continue;
      }

      // Fire weapon! Charging attackers sprint first and open fire once inside 20m or in a trench
      const inChargingFireWindow =
        stance !== 'attack' ||
        u.kind === 'artillery' ||
        u.kind === 'mortar' ||
        reachedAssaultTrench ||
        bestDist <= 20;
      if (
        canShootTarget &&
        bestTarget &&
        inChargingFireWindow &&
        u.fireCooldown <= 0 &&
        !incomingShellThreat &&
        u.action !== 'bolt_cycling' &&
        u.action !== 'reloading'
      ) {
        this.fireUnitWeapon(u, bestTarget);
      }
    }
  }

  private updateBiplaneUnit(u: Unit, dt: number, idx: number, fogVisionLimit: number) {
    u.propPhase += dt * (u.action === 'crashing' ? 18 : 42);
    if (u.bombCooldown > 0) u.bombCooldown = Math.max(0, u.bombCooldown - dt);
    if (u.fireCooldown > 0) u.fireCooldown = Math.max(0, u.fireCooldown - dt);

    if (u.action === 'dead') {
      u.deathTimer += dt;
      u.rotProgress = Math.min(1, u.deathTimer / 28);
      return;
    }

    if (u.action === 'crashing') {
      u.deathTimer += dt;
      u.vy -= 14.5 * dt;
      u.facing = normalizeAngle(u.facing + u.deathTiltDir * 2.6 * dt);
      u.bankAngle += u.deathTiltDir * 4.8 * dt;
      u.pitchAngle = Math.max(-0.92, u.pitchAngle - 0.85 * dt);

      const speed = 13.5;
      u.vx = Math.cos(u.facing) * speed;
      u.vz = -Math.sin(u.facing) * speed;
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      u.z += u.vz * dt;

      if (this.rand() < dt * 18) {
        this.events.push({
          type: 'plane_smoke',
          x: u.x,
          y: u.y,
          z: u.z,
          incendiary: true,
        });
      }

      const groundY = this.getHeightAt(u.x, u.z);
      if (u.y <= groundY + 0.45) {
        u.y = groundY + 0.25;
        u.action = 'dead';
        u.deathTimer = 0;
        if (!u.crashExploded) {
          u.crashExploded = true;
          this.detonateExplosive({
            id: this.genId('crash'),
            ownerId: u.id,
            faction: u.faction,
            kind: 'shell',
            x: u.x,
            y: groundY + 0.1,
            z: u.z,
            vx: 0,
            vy: 0,
            vz: 0,
            damage: 135,
            penetration: 2.5,
            blastRadius: 5.5,
            bleedMultiplier: 2.0,
            incendiary: true,
            ricochetCount: 0,
            age: 0,
            maxAge: 1,
            alive: false,
          });
        }
      }
      return;
    }

    // Check airframe destruction
    if (u.health.torso <= 0 || u.health.head <= 0 || u.health.blood <= 0) {
      u.action = 'crashing';
      u.deathTimer = 0;
      u.vy = -2.5;
      return;
    }

    // Damaged smoke trail
    if ((u.health.torso < 95 || u.health.blood < 75) && this.rand() < dt * 9) {
      this.events.push({
        type: 'plane_smoke',
        x: u.x,
        y: u.y,
        z: u.z,
        incendiary: u.health.torso < 45,
      });
    }

    // Handle airborne MG reload seamlessly
    if (u.action === 'reloading') {
      u.actionTimer -= dt;
      u.reloadPhase = 1 - Math.max(0, u.actionTimer / Math.max(0.1, u.stats.reloadTime));
      if (u.actionTimer <= 0) {
        u.ammoInMag = u.stats.magazineSize;
        u.action = 'flying';
        u.reloadPhase = 0;
      }
    } else if (u.ammoInMag <= 0) {
      u.action = 'reloading';
      u.actionTimer = u.stats.reloadTime;
      u.reloadPhase = 0;
    } else {
      u.action = 'flying';
    }

    // Target acquisition: prioritize enemy biplanes for dogfights, else ground troops
    let bestAir: Unit | null = null;
    let bestAirDist = Infinity;
    let bestGround: Unit | null = null;
    let bestGroundDist = Infinity;
    const detectRange = Math.min(82, fogVisionLimit + 24);

    for (let j = 0; j < this.units.length; j++) {
      const cand = this.units[j];
      if (
        cand.faction === u.faction ||
        cand.action === 'dead' ||
        cand.action === 'dying' ||
        cand.action === 'crashing' ||
        cand.action === 'ragdoll'
      ) {
        continue;
      }
      const d = Math.hypot(cand.x - u.x, cand.z - u.z);
      if (d > detectRange) continue;
      if (cand.kind === 'biplane') {
        if (d < bestAirDist) {
          bestAirDist = d;
          bestAir = cand;
        }
      } else if (d < bestGroundDist) {
        bestGroundDist = d;
        bestGround = cand;
      }
    }

    const activeTarget = bestAir ?? bestGround;
    u.targetUnitId = activeTarget ? activeTarget.id : null;

    // Smooth figure-8 / strafing flight waypoint
    const t = this.elapsedTime * 0.42 + u.flightOrbitOffset + idx * 0.7;
    const patrolX = Math.sin(t) * 34;
    const patrolZ = Math.sin(t * 2) * 18;

    let goalX = patrolX;
    let goalZ = patrolZ;
    let desiredAltOffset = 10.5;

    if (bestAir) {
      u.aiGoal = 'engage';
      if (bestAirDist > 13) {
        goalX = bestAir.x + bestAir.vx * 0.35;
        goalZ = bestAir.z + bestAir.vz * 0.35;
      }
      desiredAltOffset = 11.2;
    } else if (bestGround) {
      u.aiGoal = 'engage';
      if (bestGroundDist > 15) {
        goalX = bestGround.x;
        goalZ = bestGround.z;
        desiredAltOffset = 9.6;
      } else {
        // Maintain pass heading until clear before banking back for another strafing run
        goalX = u.x + Math.cos(u.facing) * 24;
        goalZ = u.z - Math.sin(u.facing) * 24;
        desiredAltOffset = 10.6;
      }
    } else {
      u.aiGoal = 'air_patrol';
    }

    // Soft airspace boundary turn-back so biplanes always fly over the battlefield
    if (Math.abs(u.x) > 42 || Math.abs(u.z) > 25) {
      goalX = 0;
      goalZ = 0;
    }

    const desiredYaw = Math.atan2(-(goalZ - u.z), goalX - u.x);
    const yawDiff = normalizeAngle(desiredYaw - u.facing);
    const maxTurn = 1.48 * dt;
    const turnStep = Math.max(-maxTurn, Math.min(maxTurn, yawDiff));
    u.facing = normalizeAngle(u.facing + turnStep);

    const targetBank = Math.max(-0.78, Math.min(0.78, -(yawDiff * 0.95)));
    u.bankAngle += (targetBank - u.bankAngle) * Math.min(1, dt * 4.5);

    const cruiseSpeed = 15.8;
    u.vx = Math.cos(u.facing) * cruiseSpeed;
    u.vz = -Math.sin(u.facing) * cruiseSpeed;
    u.x += u.vx * dt;
    u.z += u.vz * dt;

    const targetY = this.getHeightAt(u.x, u.z) + desiredAltOffset;
    const dy = targetY - u.y;
    u.vy = dy * 2.2;
    u.y += u.vy * dt;
    const targetPitch = Math.max(-0.28, Math.min(0.28, u.vy * 0.045));
    u.pitchAngle += (targetPitch - u.pitchAngle) * Math.min(1, dt * 5);

    // Fire twin synced nose MGs when target is in front cone
    if (activeTarget && u.action !== 'reloading' && u.fireCooldown <= 0 && u.ammoInMag > 0) {
      const targetYaw = Math.atan2(-(activeTarget.z - u.z), activeTarget.x - u.x);
      const coneDiff = Math.abs(normalizeAngle(targetYaw - u.facing));
      const d3d = Math.hypot(activeTarget.x - u.x, activeTarget.z - u.z);
      if (coneDiff < 0.48 && d3d <= u.stats.range) {
        this.fireUnitWeapon(u, activeTarget);
      }
    }

    // Drop light aerial bomb when passing near ground enemies
    if (bestGround && bestGroundDist < 9.5 && u.bombCooldown <= 0) {
      u.bombCooldown = 4.8 + this.rand() * 1.4;
      this.projectiles.push({
        id: this.genId('bomb'),
        ownerId: u.id,
        faction: u.faction,
        kind: 'mortar_shell',
        x: u.x,
        y: u.y - 0.7,
        z: u.z,
        vx: u.vx * 0.55 + (bestGround.x - u.x) * 0.45,
        vy: -2.0,
        vz: u.vz * 0.55 + (bestGround.z - u.z) * 0.45,
        damage: 115,
        penetration: 2.2,
        blastRadius: 4.2,
        bleedMultiplier: 1.9,
        incendiary: true,
        ricochetCount: 0,
        age: 0,
        maxAge: 4.5,
        alive: true,
      });
    }
  }

  private fireUnitWeapon(u: Unit, target: Unit) {
    if (u.kind !== 'biplane') {
      u.facing = Math.atan2(-(target.z - u.z), target.x - u.x);
    }
    u.ammoInMag = Math.max(0, u.ammoInMag - 1);
    u.recoilOffset = u.kind === 'artillery' ? 0.55 : 0.22;
    u.fireCooldown = u.stats.fireInterval;
    u.firingTimer = 0.14;
    u.muzzleFlashTimer = u.kind === 'artillery' || u.kind === 'mortar' ? 0.28 : 0.16;

    const dirX = Math.cos(u.facing);
    const dirZ = -Math.sin(u.facing);
    const muzzleX =
      u.x + dirX * (u.kind === 'artillery' ? 2.1 : u.kind === 'biplane' ? 1.55 : 0.85);
    const muzzleZ =
      u.z + dirZ * (u.kind === 'artillery' ? 2.1 : u.kind === 'biplane' ? 1.55 : 0.85);
    const muzzleY =
      u.y + (u.kind === 'artillery' ? 1.15 : u.kind === 'biplane' ? 0.08 : 1.28);

    this.events.push({
      type: 'muzzle_flash',
      x: muzzleX,
      y: muzzleY,
      z: muzzleZ,
      vx: dirX,
      vz: dirZ,
      radius: u.kind === 'artillery' ? 1.8 : 0.55,
    });

    if (u.kind === 'artillery' || u.kind === 'mortar') {
      const dx = target.x - muzzleX;
      const dz = target.z - muzzleZ;
      const dist = Math.hypot(dx, dz);
      const gravity = 16.0;
      const flightTime = Math.max(1.1, dist / u.stats.muzzleVelocity);
      const spreadX = (this.rand() - 0.5) * dist * u.stats.spreadRad * 2.2;
      const spreadZ = (this.rand() - 0.5) * dist * u.stats.spreadRad * 2.2;

      const vx = (dx + spreadX) / flightTime;
      const vz = (dz + spreadZ) / flightTime;
      const targetY = this.getHeightAt(target.x, target.z);
      const vy = (targetY - muzzleY + 0.5 * gravity * flightTime * flightTime) / flightTime;

      this.projectiles.push({
        id: this.genId('p'),
        ownerId: u.id,
        faction: u.faction,
        kind: u.kind === 'mortar' ? 'mortar_shell' : 'shell',
        x: muzzleX,
        y: muzzleY,
        z: muzzleZ,
        vx,
        vy,
        vz,
        damage: u.stats.damage,
        penetration: u.stats.penetration,
        blastRadius: u.stats.blastRadius,
        bleedMultiplier: u.stats.bleedMultiplier,
        incendiary: u.stats.incendiary,
        ricochetCount: 0,
        age: 0,
        maxAge: flightTime + 2.0,
        alive: true,
      });

      soundEngine.playArtilleryBlast(u.kind === 'mortar');
      u.action = 'reloading';
      u.actionTimer = u.stats.reloadTime;
      return;
    }

    // Firearms & biplane MGs
    soundEngine.playRifleShot(
      u.kind === 'biplane'
        ? 1.15
        : u.loadout.receiver === 'smg'
          ? 1.25
          : 0.92 + this.rand() * 0.16,
    );

    const isGrenade = u.kind !== 'biplane' && u.loadout.muzzle === 'rifle_grenade';
    const armInjurySpread = (1 - u.health.arms / 100) * 0.045;
    const shockSpread = (u.health.shock / 100) * 0.04;
    const totalSpread = u.stats.spreadRad + armInjurySpread + shockSpread;

    const targetAimY = target.kind === 'biplane' ? target.y : target.y + 1.05;
    const dx = target.x - muzzleX;
    const dy = targetAimY - muzzleY;
    const dz = target.z - muzzleZ;
    const dist = Math.hypot(dx, dy, dz) || 1;

    for (let p = 0; p < u.stats.pellets; p++) {
      const yawJitter = (this.rand() - 0.5) * totalSpread * 2;
      const pitchJitter = (this.rand() - 0.5) * totalSpread * 1.4;
      const baseYaw = Math.atan2(dz, dx) + yawJitter;
      const basePitch = Math.asin(Math.max(-0.95, Math.min(0.95, dy / dist))) + pitchJitter;

      const speed = u.stats.muzzleVelocity;
      const vx = Math.cos(basePitch) * Math.cos(baseYaw) * speed;
      const vz = Math.cos(basePitch) * Math.sin(baseYaw) * speed;
      const vy = Math.sin(basePitch) * speed + (isGrenade ? 6.5 : u.kind === 'biplane' ? 0 : 0.65);

      this.projectiles.push({
        id: this.genId('b'),
        ownerId: u.id,
        faction: u.faction,
        kind: isGrenade ? 'rifle_grenade' : 'bullet',
        x: muzzleX,
        y: muzzleY,
        z: muzzleZ,
        vx,
        vy,
        vz,
        damage: u.stats.damage,
        penetration: u.stats.penetration,
        blastRadius: u.stats.blastRadius,
        bleedMultiplier: u.stats.bleedMultiplier,
        incendiary: u.stats.incendiary,
        ricochetCount: 0,
        age: 0,
        maxAge: 2.8,
        alive: true,
      });
    }

    if (u.kind === 'biplane') {
      return;
    }

    if (u.stats.isBoltAction) {
      u.action = 'bolt_cycling';
      u.actionTimer = u.stats.boltCycleTime;
      u.boltPhase = 0;
      soundEngine.playBoltCycle();
      this.events.push({
        type: 'brass_casing',
        x: u.x,
        y: u.y + 1.35,
        z: u.z,
        vx: -Math.sin(u.facing) * 2.2,
        vy: 2.8,
        vz: Math.cos(u.facing) * 2.2,
      });
    } else {
      u.action = 'firing';
    }
  }

  private updateProjectiles(dt: number) {
    const windX = Math.cos(this.weather.windAngle) * this.weather.windSpeed;
    const windZ = Math.sin(this.weather.windAngle) * this.weather.windSpeed;

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.alive) continue;

      p.age += dt;
      if (p.age > p.maxAge) {
        p.alive = false;
        continue;
      }

      const isExplosive = p.kind === 'shell' || p.kind === 'mortar_shell' || p.kind === 'rifle_grenade';
      const gravity = isExplosive ? 16.0 : 4.2;

      // Interactive wind deflects projectiles in flight!
      p.vx += windX * (isExplosive ? 0.14 : 0.08) * dt;
      p.vz += windZ * (isExplosive ? 0.14 : 0.08) * dt;
      p.vy -= gravity * dt;

      const prevX = p.x;
      const prevY = p.y;
      const prevZ = p.z;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // 1. Check Terrain Ground Impact
      const groundY = this.getHeightAt(p.x, p.z);
      if (p.y <= groundY) {
        p.y = groundY;
        if (isExplosive) {
          this.detonateExplosive(p);
          p.alive = false;
          continue;
        }
        const outcome = resolveBulletMaterialImpact(
          'dirt',
          p.vx,
          p.vy,
          p.vz,
          p.damage,
          p.penetration,
          0,
          this.rand(),
        );
        this.events.push({
          type: 'impact',
          x: p.x,
          y: groundY + 0.05,
          z: p.z,
          material: 'dirt',
          count: outcome.debrisCount,
          incendiary: p.incendiary,
        });
        if (outcome.ricochet && p.ricochetCount < 1) {
          p.vx = outcome.newVx;
          p.vy = outcome.newVy;
          p.vz = outcome.newVz;
          p.damage = outcome.newDamage;
          p.penetration = outcome.newPenetration;
          p.ricochetCount++;
          soundEngine.playRicochet();
        } else {
          p.alive = false;
        }
        continue;
      }

      // 2. Check Fortification / Prop Collisions (for bullets & rifle grenades)
      if (!isExplosive || p.kind === 'rifle_grenade') {
        let blocked = false;
        for (const f of this.fortifications) {
          if (f.hp <= 0 || f.kind === 'trench' || f.kind === 'barbed_wire') continue;
          const d = Math.hypot(p.x - f.x, p.z - f.z);
          if (d < f.radius * 0.72 && p.y < f.y + (f.kind === 'pillbox' ? 2.1 : 1.15)) {
            if (isExplosive) {
              this.detonateExplosive(p);
              p.alive = false;
              blocked = true;
              break;
            }
            const mat: ImpactMaterial =
              f.materialType === 'concrete'
                ? 'stone'
                : f.materialType === 'sandbag'
                  ? 'sandbag'
                  : 'wood';
            f.hp = Math.max(0, f.hp - p.damage * (p.incendiary ? 1.5 : 0.8));
            const out = resolveBulletMaterialImpact(
              mat,
              p.vx,
              p.vy,
              p.vz,
              p.damage,
              p.penetration,
              0.08,
              this.rand(),
            );
            this.events.push({
              type: 'impact',
              x: p.x,
              y: p.y,
              z: p.z,
              material: mat,
              count: out.sparkCount + out.debrisCount,
              incendiary: p.incendiary,
            });
            if (out.ricochet && p.ricochetCount < 2) {
              p.vx = out.newVx;
              p.vy = out.newVy;
              p.vz = out.newVz;
              p.damage = out.newDamage;
              p.ricochetCount++;
              soundEngine.playRicochet();
            } else if (out.penetrated) {
              p.vx = out.newVx;
              p.vy = out.newVy;
              p.vz = out.newVz;
              p.damage = out.newDamage;
              p.penetration = out.newPenetration;
            } else {
              p.alive = false;
            }
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        for (const prop of this.props) {
          if (prop.destroyed) continue;
          const hitR = prop.kind === 'ruin_wall' ? 1.5 : 0.75 * prop.scale;
          const hitH = prop.kind === 'tree' ? 4.5 * prop.scale : 2.1;
          if (Math.hypot(p.x - prop.x, p.z - prop.z) < hitR && p.y < prop.y + hitH) {
            prop.hp = Math.max(0, prop.hp - p.damage * (p.incendiary ? 1.8 : 1.0));
            if (prop.hp <= 0) {
              prop.destroyed = true;
            }
            const mat: ImpactMaterial = prop.materialType === 'stone' ? 'stone' : 'wood';
            const out = resolveBulletMaterialImpact(
              mat,
              p.vx,
              p.vy,
              p.vz,
              p.damage,
              p.penetration,
              0,
              this.rand(),
            );
            this.events.push({
              type: 'impact',
              x: p.x,
              y: p.y,
              z: p.z,
              material: mat,
              count: out.debrisCount + out.sparkCount,
              incendiary: p.incendiary,
            });
            if (out.ricochet && p.ricochetCount < 2) {
              p.vx = out.newVx;
              p.vy = out.newVy;
              p.vz = out.newVz;
              p.damage = out.newDamage;
              p.ricochetCount++;
              soundEngine.playRicochet();
            } else if (!out.penetrated) {
              p.alive = false;
            }
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
      }

      // 3. Check Unit Hits (segment-to-unit capsule check)
      if (!isExplosive) {
        const segDx = p.x - prevX;
        const segDz = p.z - prevZ;
        const segLenSq = segDx * segDx + segDz * segDz || 0.0001;

        for (let uIdx = 0; uIdx < this.units.length; uIdx++) {
          const u = this.units[uIdx];
          if (
            u.faction === p.faction ||
            u.action === 'dead' ||
            u.action === 'dying' ||
            u.action === 'crashing' ||
            u.action === 'ragdoll'
          ) {
            continue;
          }
          const t = Math.max(
            0,
            Math.min(1, ((u.x - prevX) * segDx + (u.z - prevZ) * segDz) / segLenSq),
          );
          const closestX = prevX + segDx * t;
          const closestZ = prevZ + segDz * t;
          const closestY = prevY + (p.y - prevY) * t;
          const dist = Math.hypot(u.x - closestX, u.z - closestZ);
          const isPlane = u.kind === 'biplane';
          const hitRadius = isPlane ? 1.55 : u.kind === 'artillery' ? 1.15 : 0.55;
          const minY = isPlane ? u.y - 1.1 : u.y - 0.1;
          const maxY = isPlane ? u.y + 1.4 : u.y + 1.85;

          if (dist <= hitRadius && closestY >= minY && closestY <= maxY) {
            const heightRatio = isPlane
              ? 0.55
              : Math.max(0, Math.min(1, (closestY - u.y) / 1.75));
            const result = applyBulletHit(
              u.health,
              p.damage,
              p.penetration,
              p.bleedMultiplier,
              heightRatio,
              u.inTrench,
              this.rand(),
            );

            u.hitFlashTimer = 0.08;

            if (result.helmetKnockedOff && !isPlane) {
              this.events.push({
                type: 'helmet_fly',
                x: u.x,
                y: u.y + 1.65,
                z: u.z,
                vx: (this.rand() - 0.5) * 4,
                vy: 5.5,
                vz: (this.rand() - 0.5) * 4,
              });
            }

            if (result.ricocheted || isPlane) {
              if (result.ricocheted) soundEngine.playRicochet();
              this.events.push({
                type: 'impact',
                x: closestX,
                y: closestY,
                z: closestZ,
                material: isPlane ? 'wood' : 'steel',
                count: 7,
              });
            } else if (result.damageDealt > 0) {
              this.events.push({
                type: 'blood_spray',
                x: closestX,
                y: closestY,
                z: closestZ,
                vx: p.vx * 0.08,
                vy: 1.5,
                vz: p.vz * 0.08,
                count: 10,
              });
            }

            if (result.killed) {
              if (isPlane) {
                u.action = 'crashing';
                u.vy = -2.5;
              } else {
                u.action = 'dying';
              }
              u.deathTimer = 0;
              const attacker = this.units.find((a) => a.id === p.ownerId);
              if (attacker) attacker.kills++;
            }

            const pass = resolveBulletMaterialImpact(
              isPlane ? 'wood' : 'flesh',
              p.vx,
              p.vy,
              p.vz,
              p.damage,
              p.penetration,
              0,
              this.rand(),
            );
            if (pass.penetrated) {
              p.vx = pass.newVx;
              p.vy = pass.newVy;
              p.vz = pass.newVz;
              p.damage = pass.newDamage;
              p.penetration = pass.newPenetration;
            } else {
              p.alive = false;
            }
            break;
          }
        }
      }
    }

    // Prune dead projectiles
    if (this.projectiles.length > 60) {
      this.projectiles = this.projectiles.filter((p) => p.alive);
    }
  }

  private detonateExplosive(p: Projectile) {
    const isArtillery = p.kind === 'shell' || p.kind === 'mortar_shell';
    soundEngine.playArtilleryBlast(p.kind === 'mortar_shell');

    if (this.settings.cameraShake) {
      this.cameraTrauma = Math.min(0.42, this.cameraTrauma + (isArtillery ? 0.22 : 0.09));
    }

    this.events.push({
      type: 'explosion',
      x: p.x,
      y: p.y,
      z: p.z,
      radius: p.blastRadius,
      incendiary: p.incendiary,
    });

    // Deform 3D Terrain with Crater!
    if (isArtillery) {
      this.craters.push({
        x: p.x,
        z: p.z,
        radius: p.kind === 'shell' ? 2.75 : 1.9,
        depth: p.kind === 'shell' ? 1.05 : 0.65,
      });
      if (this.craters.length > 90) {
        this.craters.shift();
      }
      this.terrainNeedsRebuild = true;
    }

    // Damage & Fling Units with Ragdoll Physics!
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.action === 'dead' || u.action === 'crashing') continue;
      if (u.kind === 'biplane' && u.y - p.y > p.blastRadius) continue;

      const impulse = computeArtilleryBlastImpulse(
        p.x,
        p.y,
        p.z,
        u.x,
        u.y,
        u.z,
        p.blastRadius,
        p.damage,
        u.inTrench,
        this.rand(),
      );
      if (!impulse) continue;

      u.health.torso = Math.max(0, u.health.torso - impulse.damage);
      u.health.legs = Math.max(0, u.health.legs - impulse.damage * 0.65);
      u.health.blood = Math.max(0, u.health.blood - impulse.damage * 0.55);
      u.health.bleedRate = Math.min(18, u.health.bleedRate + 4.5);
      u.health.wounds.push({
        zone: impulse.damage > 90 ? 'torso' : 'legs',
        severity: 'shrapnel',
        bleeding: true,
      });
      if (u.health.wounds.length > 6) u.health.wounds.shift();
      if (u.health.missingLimb === 'none' && impulse.damage >= 135) {
        const r = this.rand();
        u.health.missingLimb =
          r < 0.3 ? 'leg' : r < 0.65 ? 'left_arm' : 'right_arm';
      }
      u.hitFlashTimer = 0.1;

      if (impulse.shouldFlingRagdoll || u.health.torso <= 0 || u.health.blood <= 0) {
        // Fling unit into the air with full 3D ragdoll physics!
        u.action = 'ragdoll';
        u.deathTimer = 0;
        u.ragdoll = {
          active: true,
          vx: impulse.vx,
          vy: impulse.vy,
          vz: impulse.vz,
          angVelX: impulse.angVelX,
          angVelY: impulse.angVelY,
          angVelZ: impulse.angVelZ,
          rotX: 0,
          rotY: u.facing,
          rotZ: 0,
          bounces: 0,
          settled: false,
          flingSource: isArtillery ? 'artillery' : 'explosion',
        };
        this.events.push({
          type: 'blood_spray',
          x: u.x,
          y: u.y + 1.0,
          z: u.z,
          count: 16,
        });
        this.events.push({
          type: 'gore_chunk',
          x: u.x,
          y: u.y + 1.0,
          z: u.z,
          vx: impulse.vx * 0.4,
          vy: impulse.vy * 0.5,
          vz: impulse.vz * 0.4,
          count: 9,
        });
        const attacker = this.units.find((a) => a.id === p.ownerId);
        if (attacker) attacker.kills++;
      }
    }

    // Destroy/Damage Fortifications & Terrain Props
    for (const f of this.fortifications) {
      if (f.hp <= 0) continue;
      const d = Math.hypot(f.x - p.x, f.z - p.z);
      if (d < p.blastRadius + 1.2) {
        const dmg = p.damage * (1 - d / (p.blastRadius + 1.5));
        f.hp = Math.max(0, f.hp - dmg * 1.4);
      }
    }

    for (const prop of this.props) {
      if (prop.destroyed) continue;
      const d = Math.hypot(prop.x - p.x, prop.z - p.z);
      if (d < p.blastRadius + 0.8) {
        const dmg = p.damage * (1 - d / (p.blastRadius + 1.0));
        prop.hp = Math.max(0, prop.hp - dmg * 1.8);
        if (prop.hp <= 0) {
          prop.destroyed = true;
          prop.fallDir = Math.atan2(prop.z - p.z, prop.x - p.x);
        }
      }
    }
  }

  public getSnapshot(): BattleSnapshot {
    let ententeAlive = 0;
    let centralAlive = 0;
    let ententeKia = 0;
    let centralKia = 0;

    for (const u of this.units) {
      const alive =
        u.action !== 'dead' &&
        u.action !== 'dying' &&
        u.action !== 'crashing' &&
        u.action !== 'ragdoll';
      if (u.faction === 'entente') {
        if (alive) ententeAlive++;
        else ententeKia++;
      } else {
        if (alive) centralAlive++;
        else centralKia++;
      }
    }

    return {
      ententeAlive,
      centralAlive,
      ententeKia,
      centralKia,
      activeProjectiles: this.projectiles.filter((p) => p.alive).length,
      cratersCount: this.craters.length,
      fortificationsCount: this.fortifications.filter((f) => f.hp > 0).length,
      paused: this.paused,
      simSpeed: this.simSpeed,
      elapsedTime: this.elapsedTime,
    };
  }
}
