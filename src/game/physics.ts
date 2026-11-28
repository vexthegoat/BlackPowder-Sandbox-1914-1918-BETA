import { baseTerrainHeightAt } from './maps';
import type {
  BodyZone,
  Crater,
  Faction,
  Fortification,
  GoreLevel,
  HealthState,
  ImpactMaterial,
  MapId,
  Projectile,
  TeamStance,
  TerrainProp,
  Unit,
  WeatherState,
} from './types';

export function createInitialHealth(kind: Unit['kind']): HealthState {
  const isCrew = kind === 'artillery' || kind === 'mortar';
  const base = kind === 'biplane' ? 150 : isCrew ? 120 : 100;
  return {
    head: base,
    torso: base,
    arms: base,
    legs: base,
    blood: 100,
    bleedRate: 0,
    shock: 0,
    helmetIntact: true,
    wounds: [],
    missingLimb: 'none',
  };
}

export function groundHeightWithCratersAndTrenches(
  mapId: MapId,
  x: number,
  z: number,
  craters: readonly Crater[],
  fortifications: readonly Fortification[],
): number {
  let h = baseTerrainHeightAt(mapId, x, z);

  // Apply crater depressions and raised crater rims
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const dx = x - c.x;
    const dz = z - c.z;
    const distSq = dx * dx + dz * dz;
    const maxR = c.radius * 1.45;
    if (distSq < maxR * maxR) {
      const dist = Math.sqrt(distSq);
      const norm = dist / c.radius;
      if (norm < 1.0) {
        const bowl = Math.cos(norm * Math.PI * 0.5);
        h -= c.depth * bowl * bowl;
      } else {
        const rimT = 1.0 - (norm - 1.0) / 0.45;
        h += c.depth * 0.22 * Math.sin(rimT * Math.PI);
      }
    }
  }

  // Apply carved trenches
  for (let i = 0; i < fortifications.length; i++) {
    const f = fortifications[i];
    if (f.kind !== 'trench' || f.hp <= 0) continue;
    const cos = Math.cos(-f.rotation);
    const sin = Math.sin(-f.rotation);
    const lx = (x - f.x) * cos - (z - f.z) * sin;
    const lz = (x - f.x) * sin + (z - f.z) * cos;
    const halfLen = f.length * 0.5;
    const halfW = 1.45;
    if (Math.abs(lx) < halfLen + 0.8 && Math.abs(lz) < halfW + 0.9) {
      const along = Math.max(0, Math.abs(lx) - halfLen);
      const across = Math.abs(lz);
      if (along < 0.5 && across < halfW) {
        const edge = 1 - Math.pow(across / halfW, 2);
        h -= 1.05 * edge;
      } else if (along < 0.7 && across >= halfW && across < halfW + 0.85) {
        // Front parapet (lz > 0) rises higher than rear parados (lz < 0)
        const berm = Math.sin(((across - halfW) / 0.85) * Math.PI);
        const sideBoost = lz > 0 ? 0.36 : 0.16;
        h += sideBoost * berm;
      }
    }
  }

  return h;
}

export function isPointInTrench(
  x: number,
  z: number,
  fortifications: readonly Fortification[],
): boolean {
  for (let i = 0; i < fortifications.length; i++) {
    const f = fortifications[i];
    if (f.kind !== 'trench' || f.hp <= 0) continue;
    const cos = Math.cos(-f.rotation);
    const sin = Math.sin(-f.rotation);
    const lx = (x - f.x) * cos - (z - f.z) * sin;
    const lz = (x - f.x) * sin + (z - f.z) * cos;
    if (Math.abs(lx) <= f.length * 0.5 && Math.abs(lz) <= 1.25) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the physical standing height for units, ensuring soldiers inside a trench
 * stand cleanly on top of the wooden duckboards / fire step rather than sinking below them.
 */
export function getUnitStandHeight(
  mapId: MapId,
  x: number,
  z: number,
  craters: readonly Crater[],
  fortifications: readonly Fortification[],
): number {
  let h = groundHeightWithCratersAndTrenches(mapId, x, z, craters, fortifications);
  for (let i = 0; i < fortifications.length; i++) {
    const f = fortifications[i];
    if (f.kind !== 'trench' || f.hp <= 0) continue;
    const cos = Math.cos(-f.rotation);
    const sin = Math.sin(-f.rotation);
    const lx = (x - f.x) * cos - (z - f.z) * sin;
    const lz = (x - f.x) * sin + (z - f.z) * cos;
    const halfLen = f.length * 0.5;
    const absLz = Math.abs(lz);
    if (Math.abs(lx) <= halfLen + 0.35 && absLz <= 1.85) {
      const duckboardTop = f.y - 0.56;
      // Lower parapet berm slightly at ladder pass-through slots for smooth climbing
      const onFrontLadder =
        lz > 0 &&
        (Math.abs(lx + Math.min(2.1, halfLen * 0.5)) < 0.65 ||
          Math.abs(lx - Math.min(2.1, halfLen * 0.5)) < 0.65);
      const onRearLadder = lz < 0 && Math.abs(lx) < 0.65;
      if ((onFrontLadder || onRearLadder) && absLz > 1.25) {
        h = Math.min(h, f.y + 0.14);
      }

      if (absLz <= 0.95) {
        if (h < duckboardTop) h = duckboardTop;
      } else {
        // Smooth ladder / firestep climb transition between duckboard (-0.56) and rim height
        const t = Math.min(1, Math.max(0, (absLz - 0.95) / 0.9));
        const smooth = t * t * (3 - 2 * t);
        const targetOuter = Math.max(duckboardTop, h);
        const blended = duckboardTop + (targetOuter - duckboardTop) * smooth;
        if (absLz <= 1.32) {
          h = Math.max(blended, duckboardTop);
        } else {
          h = blended;
        }
      }
    }
  }
  return h;
}

export function calculateMovementSpeed(
  unit: Pick<Unit, 'kind' | 'health' | 'inTrench' | 'isSplittingFromArtillery'>,
  weather: Pick<WeatherState, 'type' | 'intensity'>,
  mudFactor: number,
): number {
  if (unit.kind === 'biplane') return 15.5;
  if (unit.kind === 'artillery') return 0.95;
  if (unit.kind === 'mortar') return 1.5;

  let base =
    unit.kind === 'assault'
      ? 4.4
      : unit.kind === 'machinegunner'
        ? 2.5
        : unit.kind === 'officer'
          ? 3.7
          : 3.4;

  // Leg injury slows walking significantly
  const legIntegrity = Math.max(0.25, unit.health.legs / 100);
  base *= 0.4 + 0.6 * legIntegrity;

  // Blood loss fatigue
  if (unit.health.blood < 65) {
    base *= Math.max(0.55, unit.health.blood / 65);
  }

  // Mud / rain penalty
  if (weather.type === 'rain') {
    base *= 1 - 0.18 * mudFactor * weather.intensity;
  } else if (weather.type === 'snow') {
    base *= 1 - 0.14 * weather.intensity;
  }

  // Urgent sprint when splitting from artillery!
  if (unit.isSplittingFromArtillery) {
    base *= 1.38;
  }

  return base;
}

export interface BulletHitResult {
  zone: BodyZone;
  damageDealt: number;
  ricocheted: boolean;
  helmetKnockedOff: boolean;
  killed: boolean;
  bleedAdded: number;
}

export function applyBulletHit(
  health: HealthState,
  damage: number,
  penetration: number,
  bleedMultiplier: number,
  hitHeightRatio: number, // 0 = feet, 1 = top of head
  inTrench: boolean,
  rngValue: number,
): BulletHitResult {
  // Trench cover protects lower body & torso
  if (inTrench && hitHeightRatio < 0.68 && rngValue < 0.55) {
    return {
      zone: 'torso',
      damageDealt: 0,
      ricocheted: false,
      helmetKnockedOff: false,
      killed: false,
      bleedAdded: 0,
    };
  }

  let zone: BodyZone = 'torso';
  if (hitHeightRatio > 0.78) zone = 'head';
  else if (hitHeightRatio < 0.36) zone = 'legs';
  else if (rngValue < 0.25) zone = 'arms';

  // Helmet deflection physics on headshots
  if (zone === 'head' && health.helmetIntact) {
    const deflectChance = Math.max(0.05, 0.52 - penetration * 0.22);
    if (rngValue < deflectChance) {
      health.helmetIntact = false;
      health.shock = Math.min(100, health.shock + 45);
      const grazingDmg = Math.round(damage * 0.22);
      health.head = Math.max(0, health.head - grazingDmg);
      health.wounds.push({ zone: 'head', severity: 'graze', bleeding: true });
      if (health.wounds.length > 6) health.wounds.shift();
      return {
        zone: 'head',
        damageDealt: grazingDmg,
        ricocheted: true,
        helmetKnockedOff: true,
        killed: health.head <= 0,
        bleedAdded: 0.4,
      };
    }
    // Penetrated helmet
    health.helmetIntact = false;
  }

  const zoneMult = zone === 'head' ? 2.4 : zone === 'torso' ? 1.05 : 0.72;
  const effectiveDamage = Math.round(damage * zoneMult);
  health[zone] = Math.max(0, health[zone] - effectiveDamage);

  const bleedAdded =
    (zone === 'torso' ? 3.2 : zone === 'head' ? 4.0 : 1.4) * bleedMultiplier;
  health.bleedRate = Math.min(18, health.bleedRate + bleedAdded);
  health.shock = Math.min(100, health.shock + effectiveDamage * 0.65);

  const severity: 'graze' | 'deep' | 'arterial' =
    bleedAdded >= 3.0 ? 'arterial' : effectiveDamage >= 26 ? 'deep' : 'graze';
  health.wounds.push({ zone, severity, bleeding: bleedAdded > 0.3 });
  if (health.wounds.length > 6) health.wounds.shift();

  // Gore dismemberment on catastrophic zone trauma
  if (health.missingLimb === 'none') {
    if (zone === 'head' && health.head <= 0 && effectiveDamage >= 85) {
      health.missingLimb = 'head';
    } else if (zone === 'arms' && health.arms <= 0 && effectiveDamage >= 52) {
      health.missingLimb = rngValue < 0.5 ? 'left_arm' : 'right_arm';
    } else if (zone === 'legs' && health.legs <= 0 && effectiveDamage >= 55) {
      health.missingLimb = 'leg';
    }
  }

  // Instant blood splash loss
  health.blood = Math.max(0, health.blood - effectiveDamage * 0.22 * bleedMultiplier);

  const killed =
    health.head <= 0 || health.torso <= 0 || health.blood <= 0;

  return {
    zone,
    damageDealt: effectiveDamage,
    ricocheted: false,
    helmetKnockedOff: zone === 'head' && !health.helmetIntact,
    killed,
    bleedAdded,
  };
}

export function tickBleedAndShock(health: HealthState, dt: number): boolean {
  if (health.bleedRate > 0) {
    health.blood = Math.max(0, health.blood - health.bleedRate * dt);
    // Natural clotting slowly reduces light bleeding
    health.bleedRate = Math.max(0, health.bleedRate - 0.14 * dt);
    if (health.bleedRate <= 0.15) {
      for (let i = 0; i < health.wounds.length; i++) {
        health.wounds[i].bleeding = false;
      }
    }
  }
  if (health.shock > 0) {
    health.shock = Math.max(0, health.shock - 14 * dt);
  }
  return health.blood <= 0 || health.head <= 0 || health.torso <= 0;
}

export interface MaterialImpactOutcome {
  ricochet: boolean;
  penetrated: boolean;
  newVx: number;
  newVy: number;
  newVz: number;
  newDamage: number;
  newPenetration: number;
  sparkCount: number;
  debrisCount: number;
}

export function resolveBulletMaterialImpact(
  material: ImpactMaterial,
  vx: number,
  vy: number,
  vz: number,
  damage: number,
  penetration: number,
  ricochetBonus: number,
  rngValue: number,
): MaterialImpactOutcome {
  const speed = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
  const nx = vx / speed;
  const ny = vy / speed;
  const nz = vz / speed;

  if (material === 'steel' || material === 'stone') {
    const ricochetChance =
      (material === 'steel' ? 0.62 : 0.35) + ricochetBonus - penetration * 0.12;
    if (rngValue < ricochetChance) {
      // Reflect upward and sideways with reduced speed
      const rx = -nx * 0.45 + (rngValue - 0.5) * 0.6;
      const ry = Math.abs(ny) * 0.55 + 0.35;
      const rz = -nz * 0.45 + (0.5 - rngValue) * 0.6;
      const rLen = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
      const outSpeed = speed * 0.58;
      return {
        ricochet: true,
        penetrated: false,
        newVx: (rx / rLen) * outSpeed,
        newVy: (ry / rLen) * outSpeed,
        newVz: (rz / rLen) * outSpeed,
        newDamage: Math.round(damage * 0.55),
        newPenetration: penetration * 0.5,
        sparkCount: material === 'steel' ? 12 : 5,
        debrisCount: material === 'stone' ? 8 : 2,
      };
    }
    return {
      ricochet: false,
      penetrated: false,
      newVx: 0,
      newVy: 0,
      newVz: 0,
      newDamage: 0,
      newPenetration: 0,
      sparkCount: material === 'steel' ? 10 : 3,
      debrisCount: material === 'stone' ? 10 : 0,
    };
  }

  if (material === 'wood' || material === 'sandbag') {
    const threshold = material === 'sandbag' ? 1.55 : 0.95;
    if (penetration >= threshold) {
      return {
        ricochet: false,
        penetrated: true,
        newVx: vx * 0.72,
        newVy: vy * 0.72,
        newVz: vz * 0.72,
        newDamage: Math.round(damage * 0.62),
        newPenetration: penetration - threshold * 0.65,
        sparkCount: 0,
        debrisCount: 7,
      };
    }
    return {
      ricochet: false,
      penetrated: false,
      newVx: 0,
      newVy: 0,
      newVz: 0,
      newDamage: 0,
      newPenetration: 0,
      sparkCount: 0,
      debrisCount: 8,
    };
  }

  // Dirt / mud
  if (material === 'dirt') {
    // Grazing shots on mud can skip slightly
    if (Math.abs(ny) < 0.22 && rngValue < 0.25) {
      return {
        ricochet: true,
        penetrated: false,
        newVx: vx * 0.6,
        newVy: Math.abs(vy) + speed * 0.22,
        newVz: vz * 0.6,
        newDamage: Math.round(damage * 0.45),
        newPenetration: penetration * 0.5,
        sparkCount: 0,
        debrisCount: 9,
      };
    }
    return {
      ricochet: false,
      penetrated: false,
      newVx: 0,
      newVy: 0,
      newVz: 0,
      newDamage: 0,
      newPenetration: 0,
      sparkCount: 0,
      debrisCount: 10,
    };
  }

  // Flesh pass-through for high-penetration AP rounds
  const canPass = penetration > 1.45;
  return {
    ricochet: false,
    penetrated: canPass,
    newVx: canPass ? vx * 0.78 : 0,
    newVy: canPass ? vy * 0.78 : 0,
    newVz: canPass ? vz * 0.78 : 0,
    newDamage: canPass ? Math.round(damage * 0.6) : 0,
    newPenetration: canPass ? penetration - 1.1 : 0,
    sparkCount: 0,
    debrisCount: 8,
  };
}

export interface BlastImpulse {
  damage: number;
  shouldFlingRagdoll: boolean;
  vx: number;
  vy: number;
  vz: number;
  angVelX: number;
  angVelY: number;
  angVelZ: number;
}

/**
 * Computes artillery/explosion blast damage and airborne ragdoll fling velocity.
 * Units within the blast radius are launched upward and radially outward!
 */
export function computeArtilleryBlastImpulse(
  blastX: number,
  blastY: number,
  blastZ: number,
  unitX: number,
  unitY: number,
  unitZ: number,
  blastRadius: number,
  baseDamage: number,
  inTrench: boolean,
  rngSeed = 0.5,
): BlastImpulse | null {
  const dx = unitX - blastX;
  const dy = unitY - blastY;
  const dz = unitZ - blastZ;
  const dist = Math.sqrt(dx * dx + dy * dy * 0.4 + dz * dz);
  if (dist > blastRadius) return null;

  const falloff = Math.max(0.08, 1 - dist / blastRadius);
  const trenchMitigation = inTrench && dist > 1.6 ? 0.52 : 1.0;
  const damage = Math.round(baseDamage * falloff * trenchMitigation);

  const horizDist = Math.sqrt(dx * dx + dz * dz);
  const dirX = horizDist > 0.05 ? dx / horizDist : Math.cos(rngSeed * Math.PI * 2);
  const dirZ = horizDist > 0.05 ? dz / horizDist : Math.sin(rngSeed * Math.PI * 2);

  // Any unit caught in an artillery blast inside 90% radius or killed gets flung into the air!
  const shouldFlingRagdoll = dist < blastRadius * 0.92 || damage >= 45;
  const launchPower = 11.5 + 17.5 * falloff;

  return {
    damage,
    shouldFlingRagdoll,
    vx: dirX * launchPower * (0.65 + rngSeed * 0.4),
    vy: (10.5 + 14.0 * falloff) * (inTrench ? 0.85 : 1.0),
    vz: dirZ * launchPower * (0.65 + (1 - rngSeed) * 0.4),
    angVelX: (rngSeed - 0.5) * 16 + 7,
    angVelY: (0.5 - rngSeed) * 14,
    angVelZ: (rngSeed - 0.3) * 16 - 5,
  };
}

export function stepRagdollBody(
  unit: Unit,
  groundY: number,
  dt: number,
): { bounced: boolean; impactSpeed: number } {
  const r = unit.ragdoll;
  if (!r.active || r.settled) {
    return { bounced: false, impactSpeed: 0 };
  }

  const gravity = 24.0;
  r.vy -= gravity * dt;

  unit.x += r.vx * dt;
  unit.y += r.vy * dt;
  unit.z += r.vz * dt;

  r.rotX += r.angVelX * dt;
  r.rotY += r.angVelY * dt;
  r.rotZ += r.angVelZ * dt;

  // Air drag
  r.vx *= Math.max(0, 1 - 0.35 * dt);
  r.vz *= Math.max(0, 1 - 0.35 * dt);

  let bounced = false;
  let impactSpeed = 0;

  if (unit.y <= groundY + 0.18) {
    impactSpeed = Math.abs(r.vy);
    unit.y = groundY + 0.18;

    if (impactSpeed > 3.2 && r.bounces < 3) {
      r.vy = impactSpeed * 0.36;
      r.vx *= 0.62;
      r.vz *= 0.62;
      r.angVelX *= 0.55;
      r.angVelY *= 0.55;
      r.angVelZ *= 0.55;
      r.bounces += 1;
      bounced = true;
    } else {
      r.vy = 0;
      r.vx *= Math.max(0, 1 - 6.5 * dt);
      r.vz *= Math.max(0, 1 - 6.5 * dt);
      r.angVelX *= Math.max(0, 1 - 8 * dt);
      r.angVelY *= Math.max(0, 1 - 8 * dt);
      r.angVelZ *= Math.max(0, 1 - 8 * dt);

      // Lay flat on ground
      r.rotX = r.rotX + (Math.PI * 0.5 - r.rotX) * Math.min(1, 10 * dt);
      if (Math.abs(r.vx) < 0.25 && Math.abs(r.vz) < 0.25) {
        r.vx = 0;
        r.vz = 0;
        r.angVelX = 0;
        r.angVelY = 0;
        r.angVelZ = 0;
        r.settled = true;
      }
    }
  }

  return { bounced, impactSpeed };
}

export interface ArtilleryThreatInfo {
  underThreat: boolean;
  threatX: number;
  threatZ: number;
  severity: number;
}

/**
 * Detects whether an infantry unit is threatened by enemy artillery units or incoming artillery shells.
 */
export function detectArtilleryThreat(
  unit: Pick<Unit, 'id' | 'faction' | 'kind' | 'x' | 'z'>,
  allUnits: readonly Pick<Unit, 'id' | 'faction' | 'kind' | 'x' | 'z' | 'action'>[],
  projectiles: readonly Pick<Projectile, 'kind' | 'faction' | 'x' | 'z' | 'vx' | 'vz' | 'alive'>[],
): ArtilleryThreatInfo {
  if (unit.kind === 'artillery' || unit.kind === 'mortar' || unit.kind === 'biplane') {
    return { underThreat: false, threatX: 0, threatZ: 0, severity: 0 };
  }

  // 1. Check incoming airborne artillery / mortar shells nearby!
  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (!p.alive || (p.kind !== 'shell' && p.kind !== 'mortar_shell')) continue;
    const dx = unit.x - p.x;
    const dz = unit.z - p.z;
    // Also project ahead along shell velocity
    const predX = p.x + p.vx * 0.85;
    const predZ = p.z + p.vz * 0.85;
    const pdx = unit.x - predX;
    const pdz = unit.z - predZ;
    const dist = Math.min(Math.hypot(dx, dz), Math.hypot(pdx, pdz));
    if (dist < 18) {
      return {
        underThreat: true,
        threatX: predX,
        threatZ: predZ,
        severity: 1.0,
      };
    }
  }

  // 2. Check if enemy artillery / mortar exists on the battlefield; infantry splits up if bunched
  let enemyArtilleryCount = 0;
  for (let i = 0; i < allUnits.length; i++) {
    const u = allUnits[i];
    if (
      u.faction !== unit.faction &&
      u.action !== 'dead' &&
      u.action !== 'dying' &&
      u.action !== 'ragdoll' &&
      (u.kind === 'artillery' || u.kind === 'mortar')
    ) {
      enemyArtilleryCount++;
    }
  }

  if (enemyArtilleryCount > 0) {
    // Only split when friendly ground units are bunched tightly within 5.2m
    let closeAllies = 0;
    let centerX = 0;
    let centerZ = 0;
    for (let i = 0; i < allUnits.length; i++) {
      const a = allUnits[i];
      if (
        a.id !== unit.id &&
        a.faction === unit.faction &&
        a.kind !== 'biplane' &&
        a.action !== 'dead' &&
        a.action !== 'dying' &&
        a.action !== 'ragdoll'
      ) {
        const d = Math.hypot(a.x - unit.x, a.z - unit.z);
        if (d < 5.2) {
          closeAllies++;
          centerX += a.x;
          centerZ += a.z;
        }
      }
    }
    if (closeAllies >= 1) {
      return {
        underThreat: true,
        threatX: centerX / closeAllies,
        threatZ: centerZ / closeAllies,
        severity: 0.72,
      };
    }
  }

  return { underThreat: false, threatX: 0, threatZ: 0, severity: 0 };
}

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
  ownerId?: string;
}

/**
 * Builds solid collision circles for walls, sandbags, pillboxes, trees, crates, and artillery models
 * so NPCs walk cleanly around them instead of getting stuck.
 */
export function extractSolidObstacles(
  fortifications: readonly Fortification[],
  props: readonly TerrainProp[],
  units: readonly Pick<Unit, 'id' | 'kind' | 'x' | 'z' | 'action'>[],
): ObstacleCircle[] {
  const obs: ObstacleCircle[] = [];

  for (let i = 0; i < fortifications.length; i++) {
    const f = fortifications[i];
    if (f.hp <= 0 || f.kind === 'trench' || f.kind === 'barbed_wire') continue;
    if (f.kind === 'pillbox') {
      obs.push({ x: f.x, z: f.z, radius: 2.65 });
    } else if (f.kind === 'sandbags') {
      const cos = Math.cos(f.rotation);
      const sin = Math.sin(f.rotation);
      for (const off of [-1.55, 0, 1.55]) {
        obs.push({ x: f.x + cos * off, z: f.z + sin * off, radius: 0.78 });
      }
    } else if (f.kind === 'supply_crate') {
      obs.push({ x: f.x, z: f.z, radius: 1.05 });
    }
  }

  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.destroyed) continue;
    if (p.kind === 'ruin_wall') {
      const cos = Math.cos(p.rotation);
      const sin = -Math.sin(p.rotation);
      for (const off of [-1.05 * p.scale, 0, 1.05 * p.scale]) {
        obs.push({ x: p.x + cos * off, z: p.z + sin * off, radius: 0.72 * p.scale });
      }
    } else if (p.kind === 'tree') {
      obs.push({ x: p.x, z: p.z, radius: 0.55 * p.scale });
    } else if (p.kind === 'crate') {
      obs.push({ x: p.x, z: p.z, radius: 0.85 * p.scale });
    } else if (p.kind === 'telegraph_pole') {
      obs.push({ x: p.x, z: p.z, radius: 0.45 * p.scale });
    }
  }

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.action === 'dead' || u.action === 'ragdoll') continue;
    if (u.kind === 'artillery' || u.kind === 'mortar') {
      obs.push({
        x: u.x,
        z: u.z,
        radius: u.kind === 'artillery' ? 1.55 : 0.95,
        ownerId: u.id,
      });
    }
  }

  return obs;
}

/**
 * Resolves circle-vs-circle penetrations against solid walls, models, and map borders.
 */
export function resolveObstacleCollisions(
  x: number,
  z: number,
  unitRadius: number,
  obstacles: readonly ObstacleCircle[],
  halfW: number,
  halfD: number,
  excludeOwnerId?: string,
): { x: number; z: number; collided: boolean } {
  let nx = x;
  let nz = z;
  let collided = false;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (excludeOwnerId && o.ownerId === excludeOwnerId) continue;
      const minDist = unitRadius + o.radius;
      const dx = nx - o.x;
      const dz = nz - o.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        collided = true;
        const dist = Math.sqrt(distSq);
        if (dist > 0.001) {
          const push = minDist - dist;
          nx += (dx / dist) * push;
          nz += (dz / dist) * push;
        } else {
          nx += minDist;
        }
      }
    }
  }

  nx = Math.max(-halfW, Math.min(halfW, nx));
  nz = Math.max(-halfD, Math.min(halfD, nz));
  return { x: nx, z: nz, collided };
}

/**
 * Computes unit AI steering vector (vx, vz), incorporating anti-artillery split-up dispersion,
 * autonomous mind-their-own goals, and unified wall/model tangent avoidance!
 */
export function computeUnitAISteering(
  unit: Unit,
  target: Unit | null,
  allUnits: readonly Unit[],
  projectiles: readonly Projectile[],
  aiArtillerySplit: boolean,
  obstacles: readonly ObstacleCircle[] = [],
  flankDir = 1,
  autonomousVec: { x: number; z: number } | null = null,
  stance: TeamStance = 'attack',
): { dirX: number; dirZ: number; splitting: boolean } {
  let dirX = 0;
  let dirZ = 0;
  let splitting = false;

  // Base separation from close allies (stronger when artillery threat exists!)
  const threat = aiArtillerySplit
    ? detectArtilleryThreat(unit, allUnits, projectiles)
    : { underThreat: false, threatX: 0, threatZ: 0, severity: 0 };

  // Check whether enemy artillery exists on map so spaced squads maintain gentle ~6m separation without bouncing back
  let enemyArtilleryPresent = false;
  if (aiArtillerySplit && unit.kind !== 'artillery' && unit.kind !== 'mortar') {
    for (let i = 0; i < allUnits.length; i++) {
      const a = allUnits[i];
      if (
        a.faction !== unit.faction &&
        a.action !== 'dead' &&
        a.action !== 'dying' &&
        a.action !== 'ragdoll' &&
        (a.kind === 'artillery' || a.kind === 'mortar')
      ) {
        enemyArtilleryPresent = true;
        break;
      }
    }
  }

  const desiredSpacing = threat.underThreat
    ? 6.2
    : enemyArtilleryPresent || unit.artillerySplitTimer > 0
      ? 6.0
      : 1.75;
  const repulseStrength = threat.underThreat
    ? 1.45
    : enemyArtilleryPresent || unit.artillerySplitTimer > 0
      ? 0.9
      : 0.75;

  let repX = 0;
  let repZ = 0;
  for (let i = 0; i < allUnits.length; i++) {
    const other = allUnits[i];
    if (other.id === unit.id || other.faction !== unit.faction) continue;
    if (other.kind === 'biplane') continue;
    if (other.action === 'dead' || other.action === 'dying' || other.action === 'ragdoll') continue;
    const dx = unit.x - other.x;
    const dz = unit.z - other.z;
    const d = Math.hypot(dx, dz);
    if (d < desiredSpacing) {
      if (d > 0.05) {
        const weight = ((desiredSpacing - d) / desiredSpacing) * repulseStrength;
        repX += (dx / d) * weight;
        repZ += (dz / d) * weight;
      } else {
        const angle = (unit.id.charCodeAt(unit.id.length - 1) % 8) * (Math.PI / 4);
        repX += Math.cos(angle) * repulseStrength;
        repZ += Math.sin(angle) * repulseStrength;
      }
    }
  }

  if (threat.underThreat && threat.severity >= 0.9) {
    // Urgent scatter away from incoming airborne shell
    splitting = true;
    const fdx = unit.x - threat.threatX;
    const fdz = unit.z - threat.threatZ;
    const fd = Math.hypot(fdx, fdz);
    if (fd > 0.05) {
      dirX += (fdx / fd) * 1.65;
      dirZ += (fdz / fd) * 1.65;
    } else {
      const angle = (unit.id.charCodeAt(0) % 6) * (Math.PI / 3);
      dirX += Math.cos(angle) * 1.65;
      dirZ += Math.sin(angle) * 1.65;
    }
  } else if (threat.underThreat && threat.severity >= 0.7) {
    // Radial separation away from bunched teammate without reversing forward assault
    splitting = true;
    const fdx = unit.x - threat.threatX;
    const fdz = unit.z - threat.threatZ;
    const fd = Math.hypot(fdx, fdz);
    if (fd > 0.05) {
      dirX += (fdx / fd) * 0.75;
      dirZ += (fdz / fd) * 0.75;
    } else {
      const angle = (unit.id.charCodeAt(0) % 6) * (Math.PI / 3);
      dirX += Math.cos(angle) * 0.75;
      dirZ += Math.sin(angle) * 0.75;
    }
  } else if (threat.underThreat) {
    splitting = Math.hypot(repX, repZ) > 0.25;
  }

  dirX += repX;
  dirZ += repZ;

  // Combat advance or autonomous mind-their-own steering
  if (autonomousVec && (!splitting || threat.severity < 0.9)) {
    dirX += autonomousVec.x;
    dirZ += autonomousVec.z;
  } else if (target && stance === 'attack' && (!splitting || threat.severity < 0.9)) {
    const tx = target.x - unit.x;
    const tz = target.z - unit.z;
    const dist = Math.hypot(tx, tz) || 1;
    const closeCombatDist =
      unit.kind === 'artillery' || unit.kind === 'mortar'
        ? unit.stats.range * 0.78
        : unit.kind === 'assault'
          ? 3.8
          : unit.kind === 'machinegunner'
            ? 9.5
            : 5.5;
    const inForwardOrEnemyTrench =
      unit.inTrench &&
      (dist <= 18.0 || (unit.faction === 'entente' ? unit.x > -4 : unit.x < 4));
    if (!inForwardOrEnemyTrench && dist > closeCombatDist) {
      dirX += (tx / dist) * 1.1;
      dirZ += (tz / dist) * 1.1;
    }
  }

  // Unified wall & model avoidance: compute one clean surface normal across nearby blocking obstacles
  // and commit tangentially around the obstacle instead of fighting multi-circle walls head-on.
  const preLen = Math.hypot(dirX, dirZ);
  if (obstacles.length > 0 && preLen > 0.14) {
    const fwdX = dirX / preLen;
    const fwdZ = dirZ / preLen;
    let avgAwayX = 0;
    let avgAwayZ = 0;
    let maxProximity = 0;
    let hitCount = 0;

    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.ownerId === unit.id) continue;
      const toObsX = o.x - unit.x;
      const toObsZ = o.z - unit.z;
      const dist = Math.hypot(toObsX, toObsZ);
      const avoidRange = o.radius + 1.45;
      if (dist < avoidRange && dist > 0.01) {
        const nx = toObsX / dist;
        const nz = toObsZ / dist;
        const ahead = nx * fwdX + nz * fwdZ;
        if (ahead > -0.25 || unit.wallDetourTimer > 0) {
          const proximity = (avoidRange - dist) / avoidRange;
          avgAwayX += -nx * proximity;
          avgAwayZ += -nz * proximity;
          if (proximity > maxProximity) maxProximity = proximity;
          hitCount++;
        }
      }
    }

    if (hitCount > 0) {
      const normLen = Math.hypot(avgAwayX, avgAwayZ) || 1;
      const awayX = avgAwayX / normLen;
      const awayZ = avgAwayZ / normLen;
      const tangX = -awayZ * flankDir;
      const tangZ = awayX * flankDir;

      // Attenuate straight-into-wall forward pull proportional to wall proximity or active detour
      const detourBoost = unit.wallDetourTimer > 0 ? 1.0 : maxProximity;
      const keepGoal = Math.max(0.18, 1 - detourBoost * 0.78);
      dirX = dirX * keepGoal + (awayX * 1.15 + tangX * 2.35) * Math.max(maxProximity, detourBoost * 0.65) * 1.35;
      dirZ = dirZ * keepGoal + (awayZ * 1.15 + tangZ * 2.35) * Math.max(maxProximity, detourBoost * 0.65) * 1.35;
    }
  }

  const len = Math.hypot(dirX, dirZ);
  if (len < 0.14) {
    return { dirX: 0, dirZ: 0, splitting };
  }
  dirX /= len;
  dirZ /= len;

  return { dirX, dirZ, splitting };
}

export function getBloodParticleCountForGore(gore: GoreLevel, baseCount: number): number {
  if (gore === 'minimal') return Math.max(1, Math.round(baseCount * 0.25));
  if (gore === 'heavy') return Math.round(baseCount * 1.8);
  return baseCount;
}

export const WOUNDED_RESCUE_CHANCE = 0.45;

function isInfantryKind(kind: Unit['kind']): boolean {
  return (
    kind === 'rifleman' ||
    kind === 'assault' ||
    kind === 'machinegunner' ||
    kind === 'officer'
  );
}

export function isUnitSeriouslyWounded(
  unit: Pick<Unit, 'kind' | 'action' | 'health' | 'carriedByUnitId' | 'carryingUnitId'>,
): boolean {
  if (!isInfantryKind(unit.kind)) return false;
  if (
    unit.action === 'dead' ||
    unit.action === 'dying' ||
    unit.action === 'ragdoll' ||
    unit.action === 'crashing' ||
    unit.action === 'being_carried' ||
    unit.action === 'being_healed' ||
    unit.action === 'rescuing' ||
    unit.action === 'carrying' ||
    unit.action === 'healing'
  ) {
    return false;
  }
  if (unit.carriedByUnitId !== null || unit.carryingUnitId !== null) {
    return false;
  }
  return (
    unit.health.blood < 68 ||
    unit.health.bleedRate >= 1.4 ||
    unit.health.legs < 48 ||
    unit.health.torso < 55
  );
}

export function rollWoundedRescueChance(rngValue: number): boolean {
  return rngValue < WOUNDED_RESCUE_CHANCE;
}

export function isUnitEligibleRescuer(
  unit: Pick<
    Unit,
    'kind' | 'action' | 'health' | 'carryingUnitId' | 'carriedByUnitId' | 'rescueCooldown'
  >,
): boolean {
  if (!isInfantryKind(unit.kind)) return false;
  if (
    unit.action === 'dead' ||
    unit.action === 'dying' ||
    unit.action === 'ragdoll' ||
    unit.action === 'crashing' ||
    unit.action === 'rescuing' ||
    unit.action === 'carrying' ||
    unit.action === 'healing' ||
    unit.action === 'being_carried' ||
    unit.action === 'being_healed'
  ) {
    return false;
  }
  if (
    unit.carryingUnitId !== null ||
    unit.carriedByUnitId !== null ||
    unit.rescueCooldown > 0
  ) {
    return false;
  }
  return (
    unit.health.blood >= 65 &&
    unit.health.legs >= 55 &&
    unit.health.torso >= 55 &&
    unit.health.bleedRate < 1.2
  );
}

export function findRescueSafetyPoint(
  faction: Faction,
  woundedX: number,
  woundedZ: number,
  fortifications: readonly Fortification[],
  enemies: readonly Pick<Unit, 'x' | 'z' | 'action' | 'kind'>[],
): { x: number; z: number } {
  let bestScore = Infinity;
  let bestX: number | null = null;
  let bestZ: number | null = null;

  for (let i = 0; i < fortifications.length; i++) {
    const f = fortifications[i];
    if (f.hp <= 0) continue;
    if (f.kind !== 'trench' && f.kind !== 'supply_crate' && f.kind !== 'pillbox') {
      continue;
    }

    // Prefer friendly-side cover behind No Man's Land
    const friendlySide = faction === 'entente' ? f.x <= 2 : f.x >= -2;
    if (!friendlySide) continue;

    let minEnemyDist = 60;
    for (let j = 0; j < enemies.length; j++) {
      const e = enemies[j];
      if (
        e.kind === 'biplane' ||
        e.action === 'dead' ||
        e.action === 'dying' ||
        e.action === 'ragdoll'
      ) {
        continue;
      }
      const ed = Math.hypot(e.x - f.x, e.z - f.z);
      if (ed < minEnemyDist) minEnemyDist = ed;
    }

    // Skip cover directly overrun by enemies
    if (minEnemyDist < 8) continue;

    const travelDist = Math.hypot(f.x - woundedX, f.z - woundedZ);
    const kindBonus = f.kind === 'supply_crate' ? -10 : f.kind === 'trench' ? -6 : -3;
    const rearBias = faction === 'entente' ? f.x * 0.25 : -f.x * 0.25;
    const score = travelDist + kindBonus + rearBias - Math.min(20, minEnemyDist) * 0.35;

    if (score < bestScore) {
      bestScore = score;
      bestX = f.x;
      bestZ = f.z;
    }
  }

  if (bestX !== null && bestZ !== null) {
    return { x: bestX, z: bestZ };
  }

  const retreatX =
    faction === 'entente'
      ? Math.max(-44, woundedX - 18)
      : Math.min(44, woundedX + 18);
  const clampedZ = Math.max(-30, Math.min(30, woundedZ));
  return { x: retreatX, z: clampedZ };
}

export function applyFieldMedicHeal(health: HealthState): void {
  health.bleedRate = 0;
  health.shock = 0;
  for (let i = 0; i < health.wounds.length; i++) {
    health.wounds[i].bleeding = false;
  }
  health.blood = Math.min(100, Math.max(health.blood, 40) + 45);
  health.torso = Math.min(100, health.torso + 40);
  health.arms = Math.min(100, health.arms + 40);
  health.legs = Math.min(100, health.legs + 40);
  health.head = Math.min(100, health.head + 25);
}
