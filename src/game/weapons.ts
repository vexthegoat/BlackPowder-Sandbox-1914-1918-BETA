import type {
  AmmoTypeId,
  ComputedWeaponStats,
  MuzzleAttachmentId,
  OpticAttachmentId,
  StockAttachmentId,
  UnitKind,
  WeaponLoadout,
  WeaponReceiverId,
} from './types';

export interface WeaponPartOption<T extends string> {
  id: T;
  label: string;
  summary: string;
}

export const RECEIVER_OPTIONS: WeaponPartOption<WeaponReceiverId>[] = [
  { id: 'bolt_rifle', label: 'Service Bolt Rifle', summary: 'High power · Bolt-action cycle' },
  { id: 'carbine', label: 'Cavalry Carbine', summary: 'Compact · Faster cycling' },
  { id: 'trench_shotgun', label: 'Trench Shotgun', summary: '6-pellet spread · Close shock' },
  { id: 'smg', label: 'Trench SMG', summary: 'Rapid automatic · Close range' },
  { id: 'heavy_mg', label: 'Maxim Heavy MG', summary: 'Sustained belt · High suppression' },
];

export const MUZZLE_OPTIONS: WeaponPartOption<MuzzleAttachmentId>[] = [
  { id: 'none', label: 'Standard Crown', summary: 'Balanced handling' },
  { id: 'bayonet', label: 'Fixed Bayonet', summary: '+Melee charge · Slight sway' },
  { id: 'compensator', label: 'Muzzle Brake', summary: 'Tighter dispersion' },
  { id: 'rifle_grenade', label: 'Grenade Cup', summary: 'Launches mini-HE grenades' },
];

export const OPTIC_OPTIONS: WeaponPartOption<OpticAttachmentId>[] = [
  { id: 'iron_sights', label: 'Iron Sights', summary: 'Fast target acquisition' },
  { id: 'trench_periscope', label: 'Periscope Rig', summary: 'Better trench firing' },
  { id: 'sniper_scope', label: 'Telescopic Scope', summary: '+45% Range & accuracy' },
];

export const AMMO_OPTIONS: WeaponPartOption<AmmoTypeId>[] = [
  { id: 'fmj', label: 'Standard Ball', summary: 'Balanced ballistics' },
  { id: 'armor_piercing', label: 'K-Bullet AP', summary: 'Pierces sandbags & helmets' },
  { id: 'incendiary', label: 'Tracer / Incendiary', summary: 'Ignites crates & wood' },
  { id: 'hollow_point', label: 'Heavy Impact', summary: 'Severe bleed & stagger' },
];

export const STOCK_OPTIONS: WeaponPartOption<StockAttachmentId>[] = [
  { id: 'standard_wood', label: 'Walnut Stock', summary: 'Standard recoil control' },
  { id: 'light_carbine', label: 'Skeleton Stock', summary: 'Faster reload & walk' },
  { id: 'reinforced_trench', label: 'Brass-Bound Stock', summary: 'Reduced recoil spread' },
];

export function getDefaultLoadoutForUnit(kind: UnitKind): WeaponLoadout {
  switch (kind) {
    case 'assault':
      return {
        receiver: 'smg',
        muzzle: 'bayonet',
        optic: 'iron_sights',
        ammo: 'hollow_point',
        stock: 'light_carbine',
      };
    case 'machinegunner':
      return {
        receiver: 'heavy_mg',
        muzzle: 'compensator',
        optic: 'iron_sights',
        ammo: 'armor_piercing',
        stock: 'reinforced_trench',
      };
    case 'officer':
      return {
        receiver: 'carbine',
        muzzle: 'none',
        optic: 'iron_sights',
        ammo: 'fmj',
        stock: 'light_carbine',
      };
    case 'biplane':
      return {
        receiver: 'heavy_mg',
        muzzle: 'compensator',
        optic: 'iron_sights',
        ammo: 'incendiary',
        stock: 'reinforced_trench',
      };
    case 'artillery':
    case 'mortar':
      return {
        receiver: 'bolt_rifle',
        muzzle: 'none',
        optic: 'iron_sights',
        ammo: 'fmj',
        stock: 'standard_wood',
      };
    case 'rifleman':
    default:
      return {
        receiver: 'bolt_rifle',
        muzzle: 'bayonet',
        optic: 'iron_sights',
        ammo: 'fmj',
        stock: 'standard_wood',
      };
  }
}

export function computeWeaponStats(
  loadout: WeaponLoadout,
  unitKind: UnitKind = 'rifleman',
): ComputedWeaponStats {
  if (unitKind === 'artillery') {
    return {
      name: '77mm / 18-Pdr Field Gun',
      damage: 185,
      penetration: 3.5,
      muzzleVelocity: 42,
      range: 140,
      fireInterval: 4.8,
      boltCycleTime: 0,
      isBoltAction: false,
      magazineSize: 1,
      reloadTime: 3.4,
      spreadRad: 0.045,
      pellets: 1,
      blastRadius: 6.2,
      bleedMultiplier: 2.2,
      incendiary: loadout.ammo === 'incendiary',
      meleeBonus: 0,
      ricochetBonus: 0,
    };
  }

  if (unitKind === 'mortar') {
    return {
      name: 'Stokes 3-Inch Mortar',
      damage: 130,
      penetration: 2.2,
      muzzleVelocity: 30,
      range: 95,
      fireInterval: 3.6,
      boltCycleTime: 0,
      isBoltAction: false,
      magazineSize: 1,
      reloadTime: 2.4,
      spreadRad: 0.075,
      pellets: 1,
      blastRadius: 4.5,
      bleedMultiplier: 1.8,
      incendiary: loadout.ammo === 'incendiary',
      meleeBonus: 0,
      ricochetBonus: 0,
    };
  }

  if (unitKind === 'biplane') {
    return {
      name: 'Twin Vickers / Spandau MGs',
      damage: 24,
      penetration: 1.25,
      muzzleVelocity: 84,
      range: 72,
      fireInterval: 0.13,
      boltCycleTime: 0,
      isBoltAction: false,
      magazineSize: 60,
      reloadTime: 2.8,
      spreadRad: 0.038,
      pellets: 2,
      blastRadius: 0,
      bleedMultiplier: 1.3,
      incendiary: loadout.ammo === 'incendiary',
      meleeBonus: 0,
      ricochetBonus: 0.08,
    };
  }

  if (unitKind === 'officer') {
    return {
      name: 'Officer Service Pistol',
      damage: 34,
      penetration: 0.9,
      muzzleVelocity: 58,
      range: 30,
      fireInterval: 0.34,
      boltCycleTime: 0,
      isBoltAction: false,
      magazineSize: 8,
      reloadTime: 1.6,
      spreadRad: 0.036,
      pellets: 1,
      blastRadius: 0,
      bleedMultiplier: 1.15,
      incendiary: loadout.ammo === 'incendiary',
      meleeBonus: 22,
      ricochetBonus: 0.05,
    };
  }

  let name = 'Bolt Rifle';
  let damage = 48;
  let penetration = 1.1;
  let muzzleVelocity = 68;
  let range = 48;
  let fireInterval = 0.55;
  let boltCycleTime = 0.95;
  let isBoltAction = true;
  let magazineSize = 5;
  let reloadTime = 2.4;
  let spreadRad = 0.022;
  let pellets = 1;
  let blastRadius = 0;

  switch (loadout.receiver) {
    case 'bolt_rifle':
      name = 'Service Bolt Rifle';
      damage = 54;
      penetration = 1.25;
      muzzleVelocity = 74;
      range = 52;
      fireInterval = 0.4;
      boltCycleTime = 0.95;
      isBoltAction = true;
      magazineSize = 5;
      reloadTime = 2.4;
      spreadRad = 0.018;
      break;
    case 'carbine':
      name = 'Cavalry Carbine';
      damage = 44;
      penetration = 1.0;
      muzzleVelocity = 62;
      range = 40;
      fireInterval = 0.35;
      boltCycleTime = 0.65;
      isBoltAction = true;
      magazineSize = 6;
      reloadTime = 2.0;
      spreadRad = 0.028;
      break;
    case 'trench_shotgun':
      name = 'M1897 Trench Gun';
      damage = 19;
      penetration = 0.6;
      muzzleVelocity = 48;
      range = 20;
      fireInterval = 0.4;
      boltCycleTime = 0.58;
      isBoltAction = true;
      magazineSize = 6;
      reloadTime = 2.6;
      spreadRad = 0.11;
      pellets = 6;
      break;
    case 'smg':
      name = 'MP18 Trench SMG';
      damage = 22;
      penetration = 0.7;
      muzzleVelocity = 52;
      range = 28;
      fireInterval = 0.13;
      boltCycleTime = 0;
      isBoltAction = false;
      magazineSize = 24;
      reloadTime = 2.3;
      spreadRad = 0.065;
      break;
    case 'heavy_mg':
      name = 'MG08 / Lewis Heavy MG';
      damage = 31;
      penetration = 1.3;
      muzzleVelocity = 70;
      range = 56;
      fireInterval = 0.11;
      boltCycleTime = 0;
      isBoltAction = false;
      magazineSize = 48;
      reloadTime = 3.6;
      spreadRad = 0.042;
      break;
  }

  let meleeBonus = 0;
  if (loadout.muzzle === 'bayonet') {
    meleeBonus = 34;
    spreadRad *= 1.08;
  } else if (loadout.muzzle === 'compensator') {
    spreadRad *= 0.72;
  } else if (loadout.muzzle === 'rifle_grenade') {
    blastRadius = 2.6;
    muzzleVelocity *= 0.48;
    range = Math.min(range, 38);
    damage = Math.max(damage, 65);
    fireInterval += 0.9;
  }

  if (loadout.optic === 'sniper_scope') {
    range *= 1.45;
    spreadRad *= 0.45;
    fireInterval += 0.25;
  } else if (loadout.optic === 'trench_periscope') {
    range *= 1.15;
    spreadRad *= 0.85;
  }

  let bleedMultiplier = 1.0;
  let incendiary = false;
  let ricochetBonus = 0;

  if (loadout.ammo === 'armor_piercing') {
    penetration *= 1.65;
    damage *= 1.05;
    ricochetBonus = 0.12;
  } else if (loadout.ammo === 'incendiary') {
    incendiary = true;
    damage *= 1.1;
    bleedMultiplier = 1.25;
  } else if (loadout.ammo === 'hollow_point') {
    damage *= 1.24;
    penetration *= 0.7;
    bleedMultiplier = 1.85;
  }

  if (loadout.stock === 'light_carbine') {
    reloadTime *= 0.82;
    spreadRad *= 1.06;
  } else if (loadout.stock === 'reinforced_trench') {
    spreadRad *= 0.82;
  }

  return {
    name,
    damage: Math.round(damage),
    penetration,
    muzzleVelocity,
    range,
    fireInterval,
    boltCycleTime,
    isBoltAction,
    magazineSize,
    reloadTime,
    spreadRad,
    pellets,
    blastRadius,
    bleedMultiplier,
    incendiary,
    meleeBonus,
    ricochetBonus,
  };
}
