import * as THREE from 'three';
import type { Fortification, TerrainProp, Unit } from '../types';
import type { SharedMaterials } from './materials';

export interface SoldierRig {
  root: THREE.Group;
  billboard: THREE.Group;
  flipGroup: THREE.Group;
  facingFlip: 1 | -1;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  helmetMesh: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponGroup: THREE.Group;
  barrelMesh: THREE.Group;
  boltHandle: THREE.Group;
  magazineMesh: THREE.Group;
  bayonetMesh: THREE.Group;
  scopeMesh: THREE.Group;
  grenadeCupMesh: THREE.Group;
  muzzleFlashGroup: THREE.Group;
  officerAuraRing: THREE.Mesh;
  woundHead: THREE.Group;
  woundTorso: THREE.Group;
  woundLeftArm: THREE.Group;
  woundRightArm: THREE.Group;
  woundLeftLeg: THREE.Group;
  woundRightLeg: THREE.Group;
  tunicMat: THREE.MeshBasicMaterial;
  tunicDarkMat: THREE.MeshBasicMaterial;
  helmetMat: THREE.MeshBasicMaterial;
  skinMat: THREE.MeshBasicMaterial;
  baseClothHex: number;
  baseClothDarkHex: number;
  baseHelmetHex: number;
  baseSkinHex: number;
  shadowDisc: THREE.Mesh;
  selectionRing: THREE.Mesh;
}

export interface BiplaneRig {
  root: THREE.Group;
  airframeGroup: THREE.Group;
  propGroup: THREE.Group;
  muzzleFlashGroup: THREE.Group;
  shadowDisc: THREE.Mesh;
  selectionRing: THREE.Mesh;
  wingMat: THREE.MeshStandardMaterial;
  fuselageMat: THREE.MeshStandardMaterial;
}

export interface ArtilleryRig {
  root: THREE.Group;
  carriageGroup: THREE.Group;
  barrelPivot: THREE.Group;
  barrelMesh: THREE.Mesh;
  muzzleFlashGroup: THREE.Group;
  leftWheel: THREE.Group;
  rightWheel: THREE.Group;
  shadowDisc: THREE.Mesh;
  selectionRing: THREE.Mesh;
}

// Shared reusable primitives to minimize GPU allocations
const _unitBox = new THREE.BoxGeometry(1, 1, 1);
const _unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10);
const _unitPlane = new THREE.PlaneGeometry(1, 1);
const _unitCircle = new THREE.CircleGeometry(0.5, 16);
const _ringGeo = new THREE.RingGeometry(0.65, 0.82, 24);
const _discGeo = new THREE.CircleGeometry(0.58, 16);

const _shadowMat = new THREE.MeshBasicMaterial({
  color: 0x050608,
  transparent: true,
  opacity: 0.36,
  depthWrite: false,
});

const _outline2DMat = new THREE.MeshBasicMaterial({
  color: 0x111316,
  side: THREE.DoubleSide,
});

const _flatMatCache = new Map<number, THREE.MeshBasicMaterial>();
function getFlat2DMat(hex: number): THREE.MeshBasicMaterial {
  let mat = _flatMatCache.get(hex);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide });
    _flatMatCache.set(hex, mat);
  }
  return mat;
}

const _woundDarkMat = new THREE.MeshBasicMaterial({
  color: 0x6b0b0b,
  side: THREE.DoubleSide,
});
const _woundBrightMat = new THREE.MeshBasicMaterial({
  color: 0xb51818,
  side: THREE.DoubleSide,
});
const _flashOuterMat = new THREE.MeshBasicMaterial({
  color: 0xff8c1a,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.92,
  depthWrite: false,
});
const _flashCoreMat = new THREE.MeshBasicMaterial({
  color: 0xfff4c2,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.98,
  depthWrite: false,
});

function makeOutlinedRect2D(
  w: number,
  h: number,
  hexColor: number,
  outlinePad = 0.045,
  overrideMat?: THREE.MeshBasicMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(_unitPlane, _outline2DMat);
  bg.scale.set(w + outlinePad, h + outlinePad, 1);
  bg.position.z = -0.008;
  g.add(bg);

  const fg = new THREE.Mesh(_unitPlane, overrideMat ?? getFlat2DMat(hexColor));
  fg.scale.set(w, h, 1);
  fg.position.z = 0.008;
  g.add(fg);
  return g;
}

function makeOutlinedCircle2D(
  diameter: number,
  hexColor: number,
  outlinePad = 0.045,
  overrideMat?: THREE.MeshBasicMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(_unitCircle, _outline2DMat);
  bg.scale.set(diameter + outlinePad, diameter + outlinePad, 1);
  bg.position.z = -0.008;
  g.add(bg);

  const fg = new THREE.Mesh(_unitCircle, overrideMat ?? getFlat2DMat(hexColor));
  fg.scale.set(diameter, diameter, 1);
  fg.position.z = 0.008;
  g.add(fg);
  return g;
}

function makeWoundPatch2D(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(_unitCircle, _woundDarkMat);
  outer.scale.set(0.16 * scale, 0.14 * scale, 1);
  g.add(outer);

  const streak = new THREE.Mesh(_unitPlane, _woundBrightMat);
  streak.scale.set(0.065 * scale, 0.19 * scale, 1);
  streak.position.set(0.015 * scale, -0.05 * scale, 0.003);
  streak.rotation.z = 0.2;
  g.add(streak);
  g.visible = false;
  return g;
}

function createMuzzleFlash2D(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const rayMain = new THREE.Mesh(_unitPlane, _flashOuterMat);
  rayMain.scale.set(0.55 * scale, 0.14 * scale, 1);
  rayMain.position.x = 0.24 * scale;
  g.add(rayMain);

  const rayUp = new THREE.Mesh(_unitPlane, _flashOuterMat);
  rayUp.scale.set(0.36 * scale, 0.09 * scale, 1);
  rayUp.position.set(0.14 * scale, 0.09 * scale, 0.002);
  rayUp.rotation.z = 0.58;
  g.add(rayUp);

  const rayDown = new THREE.Mesh(_unitPlane, _flashOuterMat);
  rayDown.scale.set(0.36 * scale, 0.09 * scale, 1);
  rayDown.position.set(0.14 * scale, -0.09 * scale, 0.002);
  rayDown.rotation.z = -0.58;
  g.add(rayDown);

  const core = new THREE.Mesh(_unitCircle, _flashCoreMat);
  core.scale.set(0.24 * scale, 0.18 * scale, 1);
  core.position.set(0.1 * scale, 0, 0.005);
  g.add(core);

  g.visible = false;
  return g;
}

export function createSoldierRig(
  unit: Unit,
  _mats: SharedMaterials,
): SoldierRig {
  const root = new THREE.Group();
  const isEntente = unit.faction === 'entente';

  const clothHex = isEntente ? 0x7c764b : 0x5d676b;
  const clothDarkHex = isEntente ? 0x5c5837 : 0x454d51;
  const helmetHex = isEntente ? 0x565c3e : 0x3e464b;
  const skinHex = 0xd9ae8e;
  const leatherHex = 0x422c1d;
  const woodHex = 0x6b472b;
  const steelHex = 0x444b52;
  const brassHex = 0xc9a054;

  // Per-soldier cloned materials so individual corpses rot & discolor cleanly
  const tunicMat = new THREE.MeshBasicMaterial({ color: clothHex, side: THREE.DoubleSide });
  const tunicDarkMat = new THREE.MeshBasicMaterial({ color: clothDarkHex, side: THREE.DoubleSide });
  const helmetMat = new THREE.MeshBasicMaterial({ color: helmetHex, side: THREE.DoubleSide });
  const skinMat = new THREE.MeshBasicMaterial({ color: skinHex, side: THREE.DoubleSide });

  // Contact shadow disc flat on 3D terrain
  const shadowDisc = new THREE.Mesh(_discGeo, _shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Selection ring flat on 3D terrain
  const selectionRing = new THREE.Mesh(
    _ringGeo,
    new THREE.MeshBasicMaterial({
      color: isEntente ? 0x6ba86b : 0xd46a55,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.03;
  selectionRing.visible = false;
  root.add(selectionRing);

  const officerAuraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 0.98, 24),
    new THREE.MeshBasicMaterial({
      color: 0xd9b25f,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  officerAuraRing.rotation.x = -Math.PI / 2;
  officerAuraRing.position.y = 0.032;
  officerAuraRing.visible = unit.kind === 'officer';
  root.add(officerAuraRing);

  // Camera-facing 2D sprite container
  const billboard = new THREE.Group();
  root.add(billboard);

  // Offset toward camera (+Z in billboard space) so tilted 2D planes never clip into trench duckboards/walls
  const flipGroup = new THREE.Group();
  flipGroup.position.z = 0.3;
  billboard.add(flipGroup);

  // Body pivot at hip height
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.78;
  flipGroup.add(bodyPivot);

  // Back/front legs (widely spaced in Z to prevent Z-fighting)
  const make2DLeg = (zLayer: number, hex: number, mat: THREE.MeshBasicMaterial) => {
    const leg = new THREE.Group();
    leg.position.set(0, 0, zLayer);
    const trouser = makeOutlinedRect2D(0.16, 0.44, hex, 0.045, mat);
    trouser.position.y = -0.22;
    leg.add(trouser);

    const boot = makeOutlinedRect2D(0.2, 0.34, leatherHex);
    boot.position.set(0.03, -0.58, 0.012);
    leg.add(boot);

    const wound = makeWoundPatch2D(0.9);
    wound.position.set(0.02, -0.24, 0.026);
    leg.add(wound);
    return { leg, wound };
  };
  const leftLegData = make2DLeg(-0.09, clothDarkHex, tunicDarkMat);
  const rightLegData = make2DLeg(0.04, clothHex, tunicMat);
  const leftLeg = leftLegData.leg;
  const rightLeg = rightLegData.leg;
  const woundLeftLeg = leftLegData.wound;
  const woundRightLeg = rightLegData.wound;
  bodyPivot.add(leftLeg, rightLeg);

  // Arms
  const make2DArm = (zLayer: number, hex: number, mat: THREE.MeshBasicMaterial) => {
    const arm = new THREE.Group();
    arm.position.set(0.02, 0.48, zLayer);
    const sleeve = makeOutlinedRect2D(0.14, 0.4, hex, 0.045, mat);
    sleeve.position.set(0.09, -0.14, 0);
    sleeve.rotation.z = 0.52;
    arm.add(sleeve);

    const hand = makeOutlinedCircle2D(0.12, skinHex, 0.03, skinMat);
    hand.position.set(0.21, -0.28, 0.012);
    arm.add(hand);

    const wound = makeWoundPatch2D(0.8);
    wound.position.set(0.1, -0.15, 0.026);
    arm.add(wound);
    return { arm, wound };
  };
  const leftArmData = make2DArm(-0.09, clothDarkHex, tunicDarkMat);
  const leftArm = leftArmData.arm;
  const woundLeftArm = leftArmData.wound;
  bodyPivot.add(leftArm);

  // 2D Backpack
  const backpack = makeOutlinedRect2D(0.18, 0.36, 0x8e7c5b);
  backpack.position.set(-0.18, 0.3, -0.055);
  bodyPivot.add(backpack);

  // 2D Torso Tunic + Belt + Wound Patch
  const torsoMesh = makeOutlinedRect2D(0.36, 0.56, clothHex, 0.045, tunicMat);
  torsoMesh.position.set(0, 0.28, 0);
  bodyPivot.add(torsoMesh);

  const woundTorso = makeWoundPatch2D(1.35);
  woundTorso.position.set(0.03, 0.31, 0.045);
  bodyPivot.add(woundTorso);

  const belt = makeOutlinedRect2D(0.39, 0.11, leatherHex, 0.03);
  belt.position.set(0, 0.08, 0.028);
  bodyPivot.add(belt);

  if (unit.kind === 'officer') {
    // Sam Browne officer shoulder sash
    const sash = makeOutlinedRect2D(0.08, 0.56, leatherHex, 0.025);
    sash.position.set(0, 0.3, 0.034);
    sash.rotation.z = -0.54;
    bodyPivot.add(sash);
  }

  // 2D Head + Helmet / Officer Peaked Cap + Wound Patch
  const headGroup = new THREE.Group();
  headGroup.position.set(0.02, 0.68, 0.03);
  bodyPivot.add(headGroup);

  const head2D = makeOutlinedCircle2D(0.27, skinHex, 0.045, skinMat);
  headGroup.add(head2D);

  const woundHead = makeWoundPatch2D(0.85);
  woundHead.position.set(0.04, -0.01, 0.026);
  headGroup.add(woundHead);

  const helmetMesh = new THREE.Group();
  helmetMesh.position.set(0, 0.08, 0.028);
  if (unit.kind === 'officer') {
    // Officer peaked service cap + gold emblem
    const capCrown = makeOutlinedRect2D(0.34, 0.14, clothDarkHex, 0.04, tunicDarkMat);
    capCrown.position.y = 0.05;
    helmetMesh.add(capCrown);
    const capBand = makeOutlinedRect2D(0.3, 0.06, isEntente ? 0x5c2e24 : 0x8a2828, 0.02);
    capBand.position.set(0, -0.01, 0.012);
    helmetMesh.add(capBand);
    const visor = makeOutlinedRect2D(0.18, 0.05, 0x1e1916, 0.02);
    visor.position.set(0.14, -0.03, 0.016);
    helmetMesh.add(visor);
    const badge = makeOutlinedCircle2D(0.06, brassHex, 0.015);
    badge.position.set(0.08, 0.05, 0.022);
    helmetMesh.add(badge);
  } else if (isEntente) {
    // 2D Brodie helmet silhouette (wide brim + dome)
    const dome = makeOutlinedCircle2D(0.31, helmetHex, 0.045, helmetMat);
    dome.position.y = 0.02;
    helmetMesh.add(dome);
    const brim = makeOutlinedRect2D(0.46, 0.08, helmetHex, 0.045, helmetMat);
    brim.position.set(0, -0.02, 0.012);
    helmetMesh.add(brim);
  } else {
    // 2D Stahlhelm silhouette (deep neck guard + visor)
    const shell = makeOutlinedCircle2D(0.31, helmetHex, 0.045, helmetMat);
    shell.position.y = 0.03;
    helmetMesh.add(shell);
    const skirt = makeOutlinedRect2D(0.34, 0.14, helmetHex, 0.045, helmetMat);
    skirt.position.set(-0.03, -0.04, 0.012);
    helmetMesh.add(skirt);
  }
  headGroup.add(helmetMesh);

  // 2D Modular Weapon Group (in front of torso)
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0.18, 0.34, 0.085);
  bodyPivot.add(weaponGroup);

  const stockMesh = makeOutlinedRect2D(0.52, 0.1, woodHex, 0.03);
  stockMesh.position.set(0.08, -0.02, 0);
  weaponGroup.add(stockMesh);

  const barrelMesh = makeOutlinedRect2D(0.68, 0.06, steelHex, 0.025);
  barrelMesh.position.set(0.42, 0.03, 0.014);
  weaponGroup.add(barrelMesh);

  const boltHandle = makeOutlinedRect2D(0.09, 0.06, brassHex, 0.02);
  boltHandle.position.set(0.16, 0.06, 0.028);
  weaponGroup.add(boltHandle);

  const magazineMesh = makeOutlinedRect2D(0.09, 0.15, steelHex, 0.02);
  magazineMesh.position.set(0.2, -0.08, 0.018);
  weaponGroup.add(magazineMesh);

  const bayonetMesh = makeOutlinedRect2D(0.28, 0.04, 0xbec6ce, 0.02);
  bayonetMesh.position.set(0.84, 0.01, 0.018);
  weaponGroup.add(bayonetMesh);

  const scopeMesh = makeOutlinedRect2D(0.26, 0.06, brassHex, 0.02);
  scopeMesh.position.set(0.22, 0.09, 0.022);
  weaponGroup.add(scopeMesh);

  const grenadeCupMesh = makeOutlinedRect2D(0.12, 0.09, steelHex, 0.02);
  grenadeCupMesh.position.set(0.75, 0.03, 0.022);
  weaponGroup.add(grenadeCupMesh);

  const muzzleFlashGroup = createMuzzleFlash2D(1.1);
  muzzleFlashGroup.position.set(0.76, 0.03, 0.04);
  weaponGroup.add(muzzleFlashGroup);

  // Front arm (right arm) in foreground
  const rightArmData = make2DArm(0.145, clothHex, tunicMat);
  const rightArm = rightArmData.arm;
  const woundRightArm = rightArmData.wound;
  bodyPivot.add(rightArm);

  const rig: SoldierRig = {
    root,
    billboard,
    flipGroup,
    facingFlip: isEntente ? 1 : -1,
    bodyPivot,
    headGroup,
    helmetMesh,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weaponGroup,
    barrelMesh,
    boltHandle,
    magazineMesh,
    bayonetMesh,
    scopeMesh,
    grenadeCupMesh,
    muzzleFlashGroup,
    officerAuraRing,
    woundHead,
    woundTorso,
    woundLeftArm,
    woundRightArm,
    woundLeftLeg,
    woundRightLeg,
    tunicMat,
    tunicDarkMat,
    helmetMat,
    skinMat,
    baseClothHex: clothHex,
    baseClothDarkHex: clothDarkHex,
    baseHelmetHex: helmetHex,
    baseSkinHex: skinHex,
    shadowDisc,
    selectionRing,
  };

  syncSoldierLoadoutVisuals(rig, unit);
  return rig;
}

export function disposeSoldierRig(rig: SoldierRig) {
  rig.tunicMat.dispose();
  rig.tunicDarkMat.dispose();
  rig.helmetMat.dispose();
  rig.skinMat.dispose();
  (rig.selectionRing.material as THREE.Material).dispose();
  (rig.officerAuraRing.material as THREE.Material).dispose();
}

export function syncSoldierLoadoutVisuals(rig: SoldierRig, unit: Unit) {
  const { receiver, muzzle, optic } = unit.loadout;
  if (receiver === 'carbine' || receiver === 'smg') {
    rig.barrelMesh.scale.set(0.68, 1.05, 1);
    rig.barrelMesh.position.set(0.31, 0.03, 0.005);
  } else if (receiver === 'heavy_mg') {
    rig.barrelMesh.scale.set(1.08, 1.45, 1);
    rig.barrelMesh.position.set(0.45, 0.03, 0.005);
  } else if (receiver === 'trench_shotgun') {
    rig.barrelMesh.scale.set(0.84, 1.25, 1);
    rig.barrelMesh.position.set(0.38, 0.03, 0.005);
  } else {
    rig.barrelMesh.scale.set(1, 1, 1);
    rig.barrelMesh.position.set(0.42, 0.03, 0.005);
  }

  const tipX = rig.barrelMesh.position.x + 0.34 * rig.barrelMesh.scale.x;
  rig.muzzleFlashGroup.position.set(tipX, 0.03, 0.018);

  rig.bayonetMesh.visible = muzzle === 'bayonet';
  rig.grenadeCupMesh.visible = muzzle === 'rifle_grenade';
  rig.scopeMesh.visible = optic === 'sniper_scope' || optic === 'trench_periscope';
  rig.magazineMesh.scale.set(
    receiver === 'smg' ? 0.75 : 1,
    receiver === 'smg' || receiver === 'heavy_mg' ? 1.55 : 0.9,
    1,
  );
}

const _unitForward = new THREE.Vector3();
const _rotColA = new THREE.Color();
const _rotColB = new THREE.Color();
const _rotSkinPale = new THREE.Color(0xa6ac99);
const _rotSkinGreen = new THREE.Color(0x636e50);
const _rotSkinMud = new THREE.Color(0x373329);
const _rotClothDecay = new THREE.Color(0x2f2b22);

export function updateSoldierRigAnimation(
  rig: SoldierRig,
  unit: Unit,
  cameraQuaternion?: THREE.Quaternion,
  cameraRight?: THREE.Vector3,
  dt = 1 / 60,
) {
  const isAlive =
    unit.action !== 'dead' && unit.action !== 'dying' && unit.action !== 'ragdoll';
  if (!rig.root.userData.posInit || !isAlive || unit.action === 'being_carried') {
    rig.root.position.set(unit.x, unit.y, unit.z);
    rig.root.userData.posInit = true;
  } else {
    rig.root.position.x = unit.x;
    rig.root.position.z = unit.z;
    const yBlend = 1 - Math.exp(-Math.min(0.08, dt) * 16);
    rig.root.position.y += (unit.y - rig.root.position.y) * yBlend;
  }
  rig.helmetMesh.visible = unit.health.helmetIntact && unit.health.missingLimb !== 'head';

  rig.officerAuraRing.visible = unit.kind === 'officer' && isAlive;

  // Dismemberment visibility
  rig.headGroup.visible = unit.health.missingLimb !== 'head';
  rig.leftArm.visible = unit.health.missingLimb !== 'left_arm';
  rig.rightArm.visible = unit.health.missingLimb !== 'right_arm';
  rig.rightLeg.visible = unit.health.missingLimb !== 'leg';

  // Wound blood patch visibility
  const hasWound = (zone: 'head' | 'torso' | 'arms' | 'legs') =>
    unit.health.wounds.some((w) => w.zone === zone);
  rig.woundHead.visible = unit.health.head < 82 || hasWound('head');
  rig.woundTorso.visible = unit.health.torso < 86 || hasWound('torso');
  const armHurt = unit.health.arms < 84 || hasWound('arms');
  rig.woundLeftArm.visible = armHurt;
  rig.woundRightArm.visible = armHurt;
  const legHurt = unit.health.legs < 84 || hasWound('legs');
  rig.woundLeftLeg.visible = legHurt;
  rig.woundRightLeg.visible = legHurt;

  // Prominent 2D weapon muzzle flash
  const isFiringFlash =
    unit.muzzleFlashTimer > 0 &&
    unit.action !== 'dead' &&
    unit.action !== 'dying' &&
    unit.action !== 'ragdoll';
  rig.muzzleFlashGroup.visible = isFiringFlash;
  if (isFiringFlash) {
    const pulse = 0.85 + Math.min(1, unit.muzzleFlashTimer * 6) * 0.75;
    rig.muzzleFlashGroup.scale.set(pulse, pulse * (0.9 + Math.sin(unit.muzzleFlashTimer * 85) * 0.2), 1);
    rig.muzzleFlashGroup.rotation.z = (unit.muzzleFlashTimer * 40) % 0.32 - 0.16;
  }

  // Corpse rotting discoloration (pale -> greenish-grey bloat -> dark necrotic mud)
  const rot = Math.max(0, Math.min(1, unit.rotProgress));
  if (rot > 0.001) {
    _rotColA.setHex(rig.baseSkinHex);
    if (rot < 0.35) {
      _rotColA.lerp(_rotSkinPale, rot / 0.35);
    } else if (rot < 0.75) {
      _rotColA.copy(_rotSkinPale).lerp(_rotSkinGreen, (rot - 0.35) / 0.4);
    } else {
      _rotColA.copy(_rotSkinGreen).lerp(_rotSkinMud, (rot - 0.75) / 0.25);
    }
    rig.skinMat.color.copy(_rotColA);

    _rotColB.setHex(rig.baseClothHex).lerp(_rotClothDecay, rot * 0.85);
    rig.tunicMat.color.copy(_rotColB);

    _rotColB.setHex(rig.baseClothDarkHex).lerp(_rotClothDecay, rot * 0.88);
    rig.tunicDarkMat.color.copy(_rotColB);

    _rotColB.setHex(rig.baseHelmetHex).lerp(_rotClothDecay, rot * 0.55);
    rig.helmetMat.color.copy(_rotColB);
  } else {
    rig.skinMat.color.setHex(rig.baseSkinHex);
    rig.tunicMat.color.setHex(rig.baseClothHex);
    rig.tunicDarkMat.color.setHex(rig.baseClothDarkHex);
    rig.helmetMat.color.setHex(rig.baseHelmetHex);
  }

  if (cameraQuaternion) {
    rig.billboard.quaternion.copy(cameraQuaternion);
  }

  // Flip 2D soldier left/right with hysteresis so walking toward/away from camera never flickers!
  if (cameraRight) {
    _unitForward.set(Math.cos(unit.facing), 0, -Math.sin(unit.facing));
    const dot = _unitForward.dot(cameraRight);
    if (dot > 0.22) rig.facingFlip = 1;
    else if (dot < -0.22) rig.facingFlip = -1;
  } else {
    const cx = Math.cos(unit.facing);
    if (cx > 0.22) rig.facingFlip = 1;
    else if (cx < -0.22) rig.facingFlip = -1;
  }
  rig.flipGroup.scale.x = rig.facingFlip;

  rig.bodyPivot.scale.setScalar(1);

  // Offset carried soldier slightly forward in camera-Z so they layer cleanly over the carrier's back
  rig.flipGroup.position.z = unit.action === 'being_carried' ? 0.48 : 0.3;

  const rotSink = rot * 0.14;

  if (unit.action === 'ragdoll' || (unit.action === 'dead' && unit.ragdoll.active)) {
    rig.bodyPivot.position.y = Math.max(0.08, 0.25 - rotSink);
    rig.bodyPivot.rotation.set(0, 0, unit.ragdoll.rotZ + unit.ragdoll.rotX * 0.5);
    const flail = Math.sin(unit.deathTimer * 14) * (unit.ragdoll.settled ? 0.15 : 0.95);
    rig.leftLeg.rotation.z = flail;
    rig.rightLeg.rotation.z = -flail;
    rig.leftArm.rotation.z = 1.2 + flail * 0.7;
    rig.rightArm.rotation.z = -1.2 - flail * 0.7;
    rig.shadowDisc.visible = unit.ragdoll.settled;
    return;
  }

  rig.shadowDisc.visible = unit.action !== 'being_carried';

  if (unit.action === 'dying' || unit.action === 'dead') {
    const t = Math.min(1, unit.deathTimer / 0.55);
    rig.bodyPivot.position.y = Math.max(0.06, 0.78 * (1 - t * 0.78) - rotSink);
    rig.bodyPivot.rotation.set(0, 0, (Math.PI * 0.48) * t * unit.deathTiltDir);
    rig.leftLeg.rotation.z = -0.25 * t;
    rig.rightLeg.rotation.z = 0.22 * t;
    return;
  }

  if (unit.action === 'being_carried') {
    rig.bodyPivot.position.y = 0.56;
    rig.bodyPivot.rotation.set(0, 0, Math.PI * 0.44 * unit.deathTiltDir);
    rig.leftLeg.rotation.z = -0.35;
    rig.rightLeg.rotation.z = 0.25;
    rig.leftArm.rotation.z = 0.45;
    rig.rightArm.rotation.z = -0.55;
    rig.weaponGroup.position.set(0.12, 0.22, 0.085);
    rig.weaponGroup.rotation.set(0, 0, -0.95);
    return;
  }

  if (unit.action === 'being_healed') {
    rig.bodyPivot.position.y = 0.44;
    rig.bodyPivot.rotation.set(0, 0, 0.26 * unit.deathTiltDir);
    rig.leftLeg.rotation.z = 0.55;
    rig.rightLeg.rotation.z = 0.4;
    rig.leftArm.rotation.z = -0.25;
    rig.rightArm.rotation.z = -0.15;
    rig.weaponGroup.position.set(0.14, 0.22, 0.085);
    rig.weaponGroup.rotation.set(0, 0, -0.8);
    return;
  }

  const poseAlpha = 1 - Math.exp(-Math.min(0.08, dt) * 18);
  const smoothLeg = (targetL: number, targetR: number) => {
    rig.leftLeg.rotation.z += (targetL - rig.leftLeg.rotation.z) * poseAlpha;
    rig.rightLeg.rotation.z += (targetR - rig.rightLeg.rotation.z) * poseAlpha;
  };
  const smoothBody = (targetY: number, targetTilt: number) => {
    rig.bodyPivot.position.y += (targetY - rig.bodyPivot.position.y) * poseAlpha;
    rig.bodyPivot.rotation.set(
      0,
      0,
      rig.bodyPivot.rotation.z + (targetTilt - rig.bodyPivot.rotation.z) * poseAlpha,
    );
  };
  const crouchDrop = 0;
  const isMovingGround = Math.hypot(unit.vx, unit.vz) > 0.35;

  if (unit.action === 'carrying') {
    const swing = Math.sin(unit.walkPhase) * 0.58;
    const bob = Math.abs(Math.cos(unit.walkPhase)) * 0.04;
    smoothBody(0.75 + bob, -0.14);
    smoothLeg(swing, -swing);
    // Arms braced to support comrade over shoulder
    rig.leftArm.rotation.z = 0.92;
    rig.rightArm.rotation.z = 0.78;
    rig.weaponGroup.position.set(0.12, 0.2, 0.085);
    rig.weaponGroup.rotation.set(0, 0, -0.85);
    rig.boltHandle.position.set(0.16, 0.06, 0.028);
    rig.magazineMesh.position.set(0.2, -0.08, 0.018);
  } else if (unit.action === 'healing') {
    const wrap = Math.sin(unit.actionTimer * 12) * 0.32;
    smoothBody(0.52, -0.22);
    smoothLeg(0.42, -0.45);
    rig.leftArm.rotation.z = 0.65 + wrap;
    rig.rightArm.rotation.z = 0.85 - wrap;
    rig.weaponGroup.position.set(0.1, 0.18, 0.085);
    rig.weaponGroup.rotation.set(0, 0, -0.95);
    rig.boltHandle.position.set(0.16, 0.06, 0.028);
    rig.magazineMesh.position.set(0.2, -0.08, 0.018);
  } else if (
    unit.action === 'walking' ||
    unit.action === 'scattering' ||
    unit.action === 'rescuing'
  ) {
    const swing = Math.sin(unit.walkPhase) * 0.65;
    const bob = Math.abs(Math.cos(unit.walkPhase)) * 0.05;
    smoothBody(
      0.78 + crouchDrop + bob,
      unit.action === 'scattering' || unit.action === 'rescuing' ? -0.14 : -0.06,
    );

    smoothLeg(swing, -swing);
    rig.leftArm.rotation.z = -swing * 0.42;
    rig.rightArm.rotation.z = swing * 0.32;
    rig.weaponGroup.position.set(0.18, 0.3, 0.085);
    rig.weaponGroup.rotation.set(0, 0, unit.action === 'rescuing' ? -0.55 : -0.2);
    rig.boltHandle.position.set(0.16, 0.06, 0.028);
    rig.magazineMesh.position.set(0.2, -0.08, 0.018);
  } else if (unit.action === 'bolt_cycling') {
    const p = unit.boltPhase;
    const pull = p < 0.5 ? p * 2 : (1 - p) * 2;
    const legSwing = isMovingGround ? Math.sin(unit.walkPhase) * 0.58 : 0.14;
    smoothBody(0.78 + crouchDrop, isMovingGround ? -0.06 : 0);
    smoothLeg(legSwing, -legSwing);

    rig.rightArm.rotation.z = 0.4 + pull * 0.85;
    rig.leftArm.rotation.z = 0.1;

    rig.weaponGroup.position.set(0.18, 0.36, 0.085);
    rig.weaponGroup.rotation.set(0, 0, 0.1 * pull);
    rig.boltHandle.position.set(0.16 - pull * 0.15, 0.06 + pull * 0.05, 0.028);
    rig.magazineMesh.position.set(0.2, -0.08, 0.018);
  } else if (unit.action === 'reloading') {
    const p = unit.reloadPhase;
    const dip = Math.sin(p * Math.PI);
    smoothBody(0.78 + crouchDrop - 0.05 * dip, 0);
    smoothLeg(0.1, -0.1);

    rig.weaponGroup.position.set(0.16, 0.24 - 0.08 * dip, 0.085);
    rig.weaponGroup.rotation.set(0, 0, -0.45 * dip);
    rig.leftArm.rotation.z = -0.5 + dip * 1.1;
    rig.rightArm.rotation.z = 0.25;
    rig.magazineMesh.position.set(0.2, -0.08 - 0.2 * dip, 0.018);
    rig.boltHandle.position.set(0.16, 0.06, 0.028);
  } else {
    const swing = isMovingGround ? Math.sin(unit.walkPhase) * 0.62 : 0.12;
    const bob = isMovingGround ? Math.abs(Math.cos(unit.walkPhase)) * 0.04 : 0;
    smoothBody(0.78 + crouchDrop + bob, isMovingGround ? -0.06 : 0);
    smoothLeg(swing, isMovingGround ? -swing : -0.14);
    rig.leftArm.rotation.z = 0.15;
    rig.rightArm.rotation.z = 0.2;

    const kick = unit.recoilOffset;
    rig.weaponGroup.position.set(0.2 - kick * 0.24, 0.36, 0.085);
    rig.weaponGroup.rotation.set(0, 0, kick * 0.32);
    rig.boltHandle.position.set(0.16, 0.06, 0.028);
    rig.magazineMesh.position.set(0.2, -0.08, 0.018);
  }
}

export function createBiplaneRig(
  unit: Unit,
  mats: SharedMaterials,
): BiplaneRig {
  const root = new THREE.Group();
  const isEntente = unit.faction === 'entente';

  const wingMat = new THREE.MeshStandardMaterial({
    color: isEntente ? 0x6c6e46 : 0x9b2d26,
    roughness: 0.72,
    metalness: 0.08,
  });
  const fuselageMat = new THREE.MeshStandardMaterial({
    color: isEntente ? 0x5c5f3b : 0xb3362c,
    roughness: 0.68,
    metalness: 0.12,
  });

  const shadowDisc = new THREE.Mesh(_discGeo, _shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.scale.set(3.2, 3.8, 1);
  root.add(shadowDisc);

  const selectionRing = new THREE.Mesh(
    _ringGeo,
    new THREE.MeshBasicMaterial({
      color: isEntente ? 0x6ba86b : 0xd46a55,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.scale.setScalar(2.6);
  selectionRing.visible = false;
  root.add(selectionRing);

  const airframeGroup = new THREE.Group();
  root.add(airframeGroup);

  // Fuselage nose + cockpit hull + tapered tail
  const nose = new THREE.Mesh(_unitCyl, mats.steel);
  nose.rotation.z = Math.PI / 2;
  nose.scale.set(0.36, 0.72, 0.36);
  nose.position.set(1.05, 0, 0);
  nose.castShadow = true;
  airframeGroup.add(nose);

  const fuselage = new THREE.Mesh(_unitBox, fuselageMat);
  fuselage.scale.set(2.45, 0.62, 0.64);
  fuselage.position.set(-0.25, 0, 0);
  fuselage.castShadow = true;
  airframeGroup.add(fuselage);

  const tailBoom = new THREE.Mesh(_unitBox, fuselageMat);
  tailBoom.scale.set(1.35, 0.34, 0.34);
  tailBoom.position.set(-1.95, 0.06, 0);
  tailBoom.castShadow = true;
  airframeGroup.add(tailBoom);

  // Open cockpit & pilot bust
  const pilotHead = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), mats.darkWood);
  pilotHead.position.set(-0.18, 0.42, 0);
  airframeGroup.add(pilotHead);

  // Upper & lower wings (+X forward, wingspan along Z)
  const upperWing = new THREE.Mesh(_unitBox, wingMat);
  upperWing.scale.set(1.12, 0.08, 4.9);
  upperWing.position.set(0.35, 0.72, 0);
  upperWing.castShadow = true;
  airframeGroup.add(upperWing);

  const lowerWing = new THREE.Mesh(_unitBox, wingMat);
  lowerWing.scale.set(0.98, 0.08, 4.35);
  lowerWing.position.set(0.25, -0.22, 0);
  lowerWing.castShadow = true;
  airframeGroup.add(lowerWing);

  // Wing faction insignia (roundels for Entente, Iron Crosses for Central Powers)
  [-1.75, 1.75].forEach((wz) => {
    if (isEntente) {
      const outer = new THREE.Mesh(_unitCircle, getFlat2DMat(0x23478c));
      outer.rotation.x = -Math.PI / 2;
      outer.scale.setScalar(0.68);
      outer.position.set(0.35, 0.77, wz);
      airframeGroup.add(outer);
      const inner = new THREE.Mesh(_unitCircle, getFlat2DMat(0xc9352b));
      inner.rotation.x = -Math.PI / 2;
      inner.scale.setScalar(0.3);
      inner.position.set(0.35, 0.78, wz);
      airframeGroup.add(inner);
    } else {
      const barA = new THREE.Mesh(_unitBox, _outline2DMat);
      barA.scale.set(0.55, 0.02, 0.18);
      barA.position.set(0.35, 0.77, wz);
      airframeGroup.add(barA);
      const barB = new THREE.Mesh(_unitBox, _outline2DMat);
      barB.scale.set(0.18, 0.02, 0.55);
      barB.position.set(0.35, 0.77, wz);
      airframeGroup.add(barB);
    }
  });

  // Interplane struts
  [-1.55, -0.55, 0.55, 1.55].forEach((sz) => {
    const strut = new THREE.Mesh(_unitBox, mats.wood);
    strut.scale.set(0.06, 0.94, 0.06);
    strut.position.set(0.32, 0.25, sz);
    airframeGroup.add(strut);
  });

  // Tailplane & vertical rudder
  const hStab = new THREE.Mesh(_unitBox, wingMat);
  hStab.scale.set(0.68, 0.06, 1.75);
  hStab.position.set(-2.35, 0.14, 0);
  airframeGroup.add(hStab);

  const rudder = new THREE.Mesh(_unitBox, isEntente ? mats.brass : fuselageMat);
  rudder.scale.set(0.68, 0.72, 0.07);
  rudder.position.set(-2.4, 0.45, 0);
  airframeGroup.add(rudder);

  // Fixed landing gear
  [-0.36, 0.36].forEach((gz) => {
    const gearStrut = new THREE.Mesh(_unitBox, mats.darkWood);
    gearStrut.scale.set(0.06, 0.62, 0.06);
    gearStrut.position.set(0.55, -0.52, gz);
    airframeGroup.add(gearStrut);

    const wheel = new THREE.Mesh(_unitCyl, mats.steel);
    wheel.rotation.x = Math.PI / 2;
    wheel.scale.set(0.24, 0.08, 0.24);
    wheel.position.set(0.55, -0.82, gz);
    airframeGroup.add(wheel);
  });

  // Twin synced nose machine guns
  [-0.14, 0.14].forEach((mz) => {
    const gun = new THREE.Mesh(_unitCyl, mats.steel);
    gun.rotation.z = -Math.PI / 2;
    gun.scale.set(0.045, 0.8, 0.045);
    gun.position.set(0.82, 0.34, mz);
    airframeGroup.add(gun);
  });

  const muzzleFlashGroup = createMuzzleFlash2D(1.55);
  const crossFlash = createMuzzleFlash2D(1.45);
  crossFlash.rotation.x = Math.PI / 2;
  muzzleFlashGroup.add(crossFlash);
  muzzleFlashGroup.position.set(1.48, 0.25, 0);
  airframeGroup.add(muzzleFlashGroup);

  // Spinning nose propeller
  const propGroup = new THREE.Group();
  propGroup.position.set(1.46, 0, 0);
  const hub = new THREE.Mesh(_unitCyl, mats.brass);
  hub.rotation.z = Math.PI / 2;
  hub.scale.set(0.11, 0.14, 0.11);
  propGroup.add(hub);
  const blade = new THREE.Mesh(_unitBox, mats.wood);
  blade.scale.set(0.04, 1.45, 0.14);
  propGroup.add(blade);
  airframeGroup.add(propGroup);

  return {
    root,
    airframeGroup,
    propGroup,
    muzzleFlashGroup,
    shadowDisc,
    selectionRing,
    wingMat,
    fuselageMat,
  };
}

export function disposeBiplaneRig(rig: BiplaneRig) {
  rig.wingMat.dispose();
  rig.fuselageMat.dispose();
  (rig.selectionRing.material as THREE.Material).dispose();
}

export function updateBiplaneRigAnimation(
  rig: BiplaneRig,
  unit: Unit,
  groundY: number,
) {
  rig.root.position.set(unit.x, unit.y, unit.z);

  const relGround = groundY - unit.y;
  rig.shadowDisc.position.set(0, relGround + 0.05, 0);
  rig.selectionRing.position.set(0, relGround + 0.06, 0);

  const showFlash =
    unit.muzzleFlashTimer > 0 &&
    unit.action !== 'dead' &&
    unit.action !== 'crashing';
  rig.muzzleFlashGroup.visible = showFlash;
  if (showFlash) {
    const pulse = 0.85 + Math.min(1, unit.muzzleFlashTimer * 6) * 0.7;
    rig.muzzleFlashGroup.scale.setScalar(pulse);
  }

  rig.propGroup.rotation.x = unit.propPhase;

  rig.airframeGroup.rotation.order = 'YXZ';
  rig.airframeGroup.rotation.set(
    unit.action === 'dead' ? 0.12 : unit.bankAngle,
    unit.facing,
    unit.action === 'dead' ? -0.18 : unit.pitchAngle,
  );
}

export function createArtilleryRig(
  unit: Unit,
  mats: SharedMaterials,
): ArtilleryRig {
  const root = new THREE.Group();
  const isEntente = unit.faction === 'entente';
  const isMortar = unit.kind === 'mortar';

  const shadowDisc = new THREE.Mesh(_discGeo, _shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.scale.setScalar(isMortar ? 1.4 : 2.3);
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  const selectionRing = new THREE.Mesh(
    _ringGeo,
    new THREE.MeshBasicMaterial({
      color: isEntente ? 0x6ba86b : 0xd46a55,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.scale.setScalar(isMortar ? 1.5 : 2.5);
  selectionRing.position.y = 0.03;
  selectionRing.visible = false;
  root.add(selectionRing);

  const carriageGroup = new THREE.Group();
  root.add(carriageGroup);

  const leftWheel = new THREE.Group();
  const rightWheel = new THREE.Group();
  const barrelPivot = new THREE.Group();

  if (isMortar) {
    const baseplate = new THREE.Mesh(_unitBox, mats.steel);
    baseplate.scale.set(0.85, 0.1, 0.85);
    baseplate.position.y = 0.05;
    carriageGroup.add(baseplate);

    const bipodL = new THREE.Mesh(_unitCyl, mats.steel);
    bipodL.scale.set(0.035, 0.95, 0.035);
    bipodL.position.set(0.3, 0.45, -0.28);
    bipodL.rotation.x = -0.3;
    carriageGroup.add(bipodL);

    const bipodR = new THREE.Mesh(_unitCyl, mats.steel);
    bipodR.scale.set(0.035, 0.95, 0.035);
    bipodR.position.set(0.3, 0.45, 0.28);
    bipodR.rotation.x = 0.3;
    carriageGroup.add(bipodR);

    barrelPivot.position.set(0, 0.15, 0);
    barrelPivot.rotation.z = 0.72;
    carriageGroup.add(barrelPivot);

    const barrelMesh = new THREE.Mesh(_unitCyl, mats.steel);
    barrelMesh.rotation.z = -Math.PI / 2;
    barrelMesh.scale.set(0.11, 1.35, 0.11);
    barrelMesh.position.set(0.65, 0, 0);
    barrelMesh.castShadow = true;
    barrelPivot.add(barrelMesh);

    const muzzleFlashGroup = createMuzzleFlash2D(2.0);
    muzzleFlashGroup.position.set(1.36, 0, 0);
    barrelPivot.add(muzzleFlashGroup);

    return {
      root,
      carriageGroup,
      barrelPivot,
      barrelMesh,
      muzzleFlashGroup,
      leftWheel,
      rightWheel,
      shadowDisc,
      selectionRing,
    };
  }

  // Field Howitzer (8+ distinct composite parts)
  const paintMat = isEntente ? mats.ententeCloth : mats.centralCloth;

  const axle = new THREE.Mesh(_unitCyl, mats.steel);
  axle.rotation.x = Math.PI / 2;
  axle.scale.set(0.08, 1.85, 0.08);
  axle.position.y = 0.58;
  carriageGroup.add(axle);

  const buildWheel = (zPos: number, wg: THREE.Group) => {
    wg.position.set(0, 0.58, zPos);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.065, 8, 18),
      mats.darkWood,
    );
    wg.add(rim);
    const hub = new THREE.Mesh(_unitCyl, mats.brass);
    hub.rotation.x = Math.PI / 2;
    hub.scale.set(0.12, 0.18, 0.12);
    wg.add(hub);
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(_unitBox, mats.wood);
      spoke.scale.set(1.06, 0.06, 0.05);
      spoke.rotation.z = (s * Math.PI) / 4;
      wg.add(spoke);
    }
    carriageGroup.add(wg);
  };
  buildWheel(-0.92, leftWheel);
  buildWheel(0.92, rightWheel);

  // Trail beam + spade
  const trail = new THREE.Mesh(_unitBox, paintMat);
  trail.scale.set(2.3, 0.16, 0.24);
  trail.position.set(-1.05, 0.34, 0);
  trail.rotation.z = 0.22;
  trail.castShadow = true;
  carriageGroup.add(trail);

  const spade = new THREE.Mesh(_unitBox, mats.steel);
  spade.scale.set(0.28, 0.36, 0.45);
  spade.position.set(-2.1, 0.16, 0);
  carriageGroup.add(spade);

  // Armored Gun Shield
  const shield = new THREE.Mesh(_unitBox, paintMat);
  shield.scale.set(0.08, 1.18, 1.55);
  shield.position.set(0.22, 0.92, 0);
  shield.rotation.z = -0.18;
  shield.castShadow = true;
  carriageGroup.add(shield);

  // Elevating Barrel Cradle
  barrelPivot.position.set(0.12, 0.85, 0);
  barrelPivot.rotation.z = 0.32;
  carriageGroup.add(barrelPivot);

  const recoilSled = new THREE.Mesh(_unitBox, mats.steel);
  recoilSled.scale.set(1.15, 0.2, 0.24);
  recoilSled.position.set(0.45, -0.1, 0);
  barrelPivot.add(recoilSled);

  const barrelMesh = new THREE.Mesh(_unitCyl, mats.steel);
  barrelMesh.rotation.z = -Math.PI / 2;
  barrelMesh.scale.set(0.12, 2.35, 0.12);
  barrelMesh.position.set(0.95, 0.06, 0);
  barrelMesh.castShadow = true;
  barrelPivot.add(barrelMesh);

  const muzzleRing = new THREE.Mesh(_unitCyl, mats.brass);
  muzzleRing.rotation.z = -Math.PI / 2;
  muzzleRing.scale.set(0.145, 0.14, 0.145);
  muzzleRing.position.set(1.15, 0, 0);
  barrelMesh.add(muzzleRing);

  const muzzleFlashGroup = createMuzzleFlash2D(2.8);
  const crossFlash = createMuzzleFlash2D(2.6);
  crossFlash.rotation.x = Math.PI / 2;
  muzzleFlashGroup.add(crossFlash);
  muzzleFlashGroup.position.set(2.15, 0.06, 0);
  barrelPivot.add(muzzleFlashGroup);

  return {
    root,
    carriageGroup,
    barrelPivot,
    barrelMesh,
    muzzleFlashGroup,
    leftWheel,
    rightWheel,
    shadowDisc,
    selectionRing,
  };
}

export function updateArtilleryRigAnimation(rig: ArtilleryRig, unit: Unit) {
  rig.root.position.set(unit.x, unit.y, unit.z);

  const showFlash =
    unit.muzzleFlashTimer > 0 &&
    unit.action !== 'dead' &&
    unit.action !== 'dying' &&
    unit.action !== 'ragdoll';
  rig.muzzleFlashGroup.visible = showFlash;
  if (showFlash) {
    const pulse = 0.9 + Math.min(1, unit.muzzleFlashTimer * 4) * 0.85;
    rig.muzzleFlashGroup.scale.setScalar(pulse);
    rig.muzzleFlashGroup.rotation.x += 0.35;
  }

  if (unit.action === 'ragdoll' || (unit.action === 'dead' && unit.ragdoll.active)) {
    rig.root.rotation.set(0, 0, 0);
    rig.carriageGroup.rotation.set(
      unit.ragdoll.rotX * 0.6,
      unit.ragdoll.rotY,
      unit.ragdoll.rotZ * 0.6,
    );
    return;
  }

  rig.root.rotation.set(0, unit.facing, 0);
  rig.carriageGroup.rotation.set(0, 0, unit.action === 'dead' || unit.action === 'dying' ? 0.38 : 0);

  // Recoil kickback along barrel
  const recoil = unit.recoilOffset;
  if (unit.kind === 'artillery') {
    rig.barrelMesh.position.x = 0.95 - recoil * 0.75;
    rig.barrelPivot.rotation.z = unit.action === 'reloading' ? 0.12 : 0.34;
    rig.leftWheel.rotation.z = -unit.walkPhase * 0.4;
    rig.rightWheel.rotation.z = -unit.walkPhase * 0.4;
  } else {
    rig.barrelMesh.position.x = 0.65 - recoil * 0.25;
  }
}

export function createFortificationMesh(
  fort: Fortification,
  mats: SharedMaterials,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(fort.x, fort.y, fort.z);
  group.rotation.y = -fort.rotation;

  if (fort.kind === 'trench') {
    const halfLen = fort.length * 0.5;
    // Slatted wooden duckboard planks on trench floor (flush with getUnitStandHeight -0.56)
    const railL = new THREE.Mesh(_unitBox, mats.darkWood);
    railL.scale.set(fort.length * 0.94, 0.06, 0.12);
    railL.position.set(0, -0.64, -0.35);
    group.add(railL);
    const railR = new THREE.Mesh(_unitBox, mats.darkWood);
    railR.scale.set(fort.length * 0.94, 0.06, 0.12);
    railR.position.set(0, -0.64, 0.35);
    group.add(railR);

    for (let dx = -halfLen + 0.45; dx <= halfLen - 0.45; dx += 0.48) {
      const slat = new THREE.Mesh(_unitBox, mats.wood);
      slat.scale.set(0.32, 0.07, 1.32);
      slat.position.set(dx, -0.58, 0);
      slat.receiveShadow = true;
      group.add(slat);
    }

    // Raised wooden fire step on the front (+Z) inner wall
    const fireStep = new THREE.Mesh(_unitBox, mats.wood);
    fireStep.scale.set(fort.length * 0.92, 0.18, 0.44);
    fireStep.position.set(0, -0.52, 0.86);
    fireStep.receiveShadow = true;
    group.add(fireStep);

    // Front (+Z) & rear (-Z) timber revetment walls kept flush with lip so infantry remain visible
    [-1.22, 1.22].forEach((zOff) => {
      const wall = new THREE.Mesh(_unitBox, mats.darkWood);
      wall.scale.set(fort.length * 0.96, 0.84, 0.12);
      wall.position.set(0, -0.45, zOff);
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);
    });

    // Vertical timber posts
    for (let px = -halfLen + 0.6; px <= halfLen - 0.6; px += 1.6) {
      [-1.18, 1.18].forEach((pz) => {
        const post = new THREE.Mesh(_unitBox, mats.darkWood);
        post.scale.set(0.13, 0.96, 0.13);
        post.position.set(px, -0.4, pz);
        group.add(post);
      });
    }

    const frontLadderOffset = Math.min(2.1, halfLen * 0.5);
    const frontLadderXs = [-frontLadderOffset, frontLadderOffset];
    const isNearFrontLadder = (xPos: number) =>
      frontLadderXs.some((lx) => Math.abs(xPos - lx) < 0.58);

    // Double-tiered staggered sandbag parapet on the enemy-facing front (+Z) edge, leaving clean gaps at scaling ladders
    for (let sx = -halfLen + 0.7; sx <= halfLen - 0.7; sx += 1.08) {
      if (!isNearFrontLadder(sx)) {
        const bagLow = new THREE.Mesh(_unitBox, mats.sandbag);
        bagLow.scale.set(0.98, 0.24, 0.52);
        bagLow.position.set(sx, 0.14, 1.46);
        bagLow.castShadow = true;
        bagLow.receiveShadow = true;
        group.add(bagLow);
      }

      if (Math.abs(sx) < halfLen - 1.1 && !isNearFrontLadder(sx + 0.24)) {
        const bagTop = new THREE.Mesh(_unitBox, mats.sandbag);
        bagTop.scale.set(0.84, 0.22, 0.44);
        bagTop.position.set(sx + 0.24, 0.34, 1.48);
        bagTop.castShadow = true;
        group.add(bagTop);
      }
    }

    // Low rear parados sandbags (-Z) with central gap for rear entry ladder
    for (let sx = -halfLen + 0.9; sx <= halfLen - 0.9; sx += 1.45) {
      if (Math.abs(sx) < 0.58) continue;
      const parados = new THREE.Mesh(_unitBox, mats.sandbag);
      parados.scale.set(1.05, 0.16, 0.4);
      parados.position.set(sx, 0.08, -1.42);
      parados.receiveShadow = true;
      group.add(parados);
    }

    // Wooden trench scaling ladders (2 on front parapet +Z, 1 on rear parados -Z)
    const addTrenchLadder = (lx: number, facingFront: boolean) => {
      const ladderGroup = new THREE.Group();
      const dir = facingFront ? 1 : -1;
      ladderGroup.position.set(lx, -0.18, dir * 1.04);
      ladderGroup.rotation.x = dir * 0.52;

      [-0.24, 0.24].forEach((rx) => {
        const rail = new THREE.Mesh(_unitBox, mats.wood);
        rail.scale.set(0.07, 1.18, 0.07);
        rail.position.set(rx, 0, 0);
        rail.castShadow = true;
        rail.receiveShadow = true;
        ladderGroup.add(rail);
      });

      for (let r = 0; r < 5; r++) {
        const rung = new THREE.Mesh(_unitBox, mats.darkWood);
        rung.scale.set(0.56, 0.055, 0.08);
        rung.position.set(0, -0.44 + r * 0.22, 0.02 * dir);
        rung.castShadow = true;
        ladderGroup.add(rung);
      }
      group.add(ladderGroup);
    };

    frontLadderXs.forEach((lx) => addTrenchLadder(lx, true));
    addTrenchLadder(0, false);

    return group;
  }

  if (fort.kind === 'sandbags') {
    for (let row = 0; row < 3; row++) {
      const count = 4 - (row % 2);
      for (let i = 0; i < count; i++) {
        const bag = new THREE.Mesh(_unitBox, mats.sandbag);
        bag.scale.set(1.12, 0.34, 0.62);
        const xOff = (i - (count - 1) * 0.5) * 1.18;
        bag.position.set(xOff, 0.17 + row * 0.32, (row % 2) * 0.04);
        bag.castShadow = true;
        bag.receiveShadow = true;
        group.add(bag);
      }
    }
    return group;
  }

  if (fort.kind === 'barbed_wire') {
    for (let i = -2; i <= 2; i++) {
      const x = i * 1.25;
      const stakeA = new THREE.Mesh(_unitBox, mats.darkWood);
      stakeA.scale.set(0.08, 1.15, 0.08);
      stakeA.position.set(x, 0.45, 0);
      stakeA.rotation.x = 0.55;
      group.add(stakeA);

      const stakeB = new THREE.Mesh(_unitBox, mats.darkWood);
      stakeB.scale.set(0.08, 1.15, 0.08);
      stakeB.position.set(x, 0.45, 0);
      stakeB.rotation.x = -0.55;
      group.add(stakeB);
    }
    for (let c = -2; c <= 2; c++) {
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.03, 6, 14),
        mats.steel,
      );
      coil.position.set(c * 1.05, 0.45, 0);
      coil.rotation.y = Math.PI / 2 + 0.3;
      group.add(coil);
    }
    return group;
  }

  if (fort.kind === 'pillbox') {
    const base = new THREE.Mesh(_unitBox, mats.concrete);
    base.scale.set(3.8, 1.25, 3.6);
    base.position.y = 0.62;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const roof = new THREE.Mesh(_unitBox, mats.concrete);
    roof.scale.set(4.15, 0.42, 3.95);
    roof.position.y = 1.75;
    roof.castShadow = true;
    group.add(roof);

    // Corner pillars leaving firing slit open
    [
      [-1.55, -1.45],
      [1.55, -1.45],
      [-1.55, 1.45],
      [1.55, 1.45],
    ].forEach(([px, pz]) => {
      const pillar = new THREE.Mesh(_unitBox, mats.concrete);
      pillar.scale.set(0.68, 0.48, 0.68);
      pillar.position.set(px, 1.38, pz);
      group.add(pillar);
    });
    return group;
  }

  // Supply crate
  const crate = new THREE.Mesh(_unitBox, mats.wood);
  crate.scale.set(1.4, 0.9, 1.1);
  crate.position.y = 0.45;
  crate.castShadow = true;
  group.add(crate);

  const strap = new THREE.Mesh(_unitBox, mats.brass);
  strap.scale.set(1.44, 0.1, 1.14);
  strap.position.y = 0.45;
  group.add(strap);

  const crossMat = new THREE.MeshStandardMaterial({ color: 0xb83b2b, roughness: 0.7 });
  const c1 = new THREE.Mesh(_unitBox, crossMat);
  c1.scale.set(0.45, 0.04, 0.14);
  c1.position.y = 0.92;
  group.add(c1);
  const c2 = new THREE.Mesh(_unitBox, crossMat);
  c2.scale.set(0.14, 0.04, 0.45);
  c2.position.y = 0.92;
  group.add(c2);

  return group;
}

export function createPropMesh(prop: TerrainProp, mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  group.position.set(prop.x, prop.y, prop.z);
  group.rotation.y = prop.rotation;
  group.scale.setScalar(prop.scale);

  if (prop.kind === 'tree') {
    const trunk = new THREE.Mesh(_unitCyl, mats.darkWood);
    trunk.scale.set(0.24, 3.2, 0.24);
    trunk.position.y = 1.6;
    trunk.castShadow = true;
    group.add(trunk);

    const canopy1 = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.5, 7), mats.foliage);
    canopy1.position.y = 3.2;
    canopy1.castShadow = true;
    group.add(canopy1);

    const canopy2 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.9, 7), mats.foliage);
    canopy2.position.y = 4.4;
    canopy2.castShadow = true;
    group.add(canopy2);
    return group;
  }

  if (prop.kind === 'ruin_wall') {
    const wallA = new THREE.Mesh(_unitBox, mats.concrete);
    wallA.scale.set(3.2, 1.6, 0.55);
    wallA.position.y = 0.8;
    wallA.castShadow = true;
    wallA.receiveShadow = true;
    group.add(wallA);

    const wallB = new THREE.Mesh(_unitBox, mats.concrete);
    wallB.scale.set(1.5, 0.9, 0.52);
    wallB.position.set(-0.6, 1.95, 0);
    wallB.castShadow = true;
    group.add(wallB);
    return group;
  }

  if (prop.kind === 'telegraph_pole') {
    const pole = new THREE.Mesh(_unitCyl, mats.darkWood);
    pole.scale.set(0.11, 4.4, 0.11);
    pole.position.y = 2.2;
    pole.castShadow = true;
    group.add(pole);

    const arm = new THREE.Mesh(_unitBox, mats.wood);
    arm.scale.set(1.25, 0.1, 0.1);
    arm.position.y = 4.0;
    group.add(arm);
    return group;
  }

  // Wooden crate
  const crate = new THREE.Mesh(_unitBox, mats.wood);
  crate.scale.set(1.1, 0.95, 1.1);
  crate.position.y = 0.47;
  crate.castShadow = true;
  group.add(crate);
  return group;
}
