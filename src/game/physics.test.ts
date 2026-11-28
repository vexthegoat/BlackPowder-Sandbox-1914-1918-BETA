import test from 'node:test';
import assert from 'node:assert/strict';
import { baseTerrainHeightAt } from './maps';
import {
  applyBulletHit,
  applyFieldMedicHeal,
  computeArtilleryBlastImpulse,
  computeUnitAISteering,
  createInitialHealth,
  detectArtilleryThreat,
  extractSolidObstacles,
  getUnitStandHeight,
  groundHeightWithCratersAndTrenches,
  resolveBulletMaterialImpact,
  resolveObstacleCollisions,
  rollWoundedRescueChance,
  stepRagdollBody,
  WOUNDED_RESCUE_CHANCE,
} from './physics';
import { BattlefieldSimulation } from './simulation';
import { computeWeaponStats, getDefaultLoadoutForUnit } from './weapons';

test('modular weapon customization modifies damage, range, and bolt-action flags', () => {
  const base = computeWeaponStats(getDefaultLoadoutForUnit('rifleman'), 'rifleman');
  assert.equal(base.isBoltAction, true);

  const scopedAP = computeWeaponStats(
    {
      receiver: 'bolt_rifle',
      muzzle: 'compensator',
      optic: 'sniper_scope',
      ammo: 'armor_piercing',
      stock: 'reinforced_trench',
    },
    'rifleman',
  );

  assert.ok(scopedAP.range > base.range);
  assert.ok(scopedAP.penetration > base.penetration);
  assert.ok(scopedAP.spreadRad < base.spreadRad);
});

test('realistic health system handles helmet deflection, bleeding, and zone damage', () => {
  const health = createInitialHealth('rifleman');
  const deflected = applyBulletHit(health, 50, 0.8, 1.0, 0.9, false, 0.05);
  assert.equal(deflected.zone, 'head');
  assert.equal(deflected.ricocheted, true);
  assert.equal(deflected.helmetKnockedOff, true);
  assert.equal(deflected.killed, false);

  const torsoHit = applyBulletHit(health, 60, 1.2, 1.5, 0.55, false, 0.5);
  assert.equal(torsoHit.zone, 'torso');
  assert.ok(torsoHit.bleedAdded > 0);
  assert.ok(health.blood < 100);
});

test('bullet impact physics ricochets off steel and penetrates wood with high AP', () => {
  const steelRicochet = resolveBulletMaterialImpact('steel', 60, -5, 0, 50, 1.0, 0.1, 0.1);
  assert.equal(steelRicochet.ricochet, true);
  assert.ok(steelRicochet.newVy > 0);
  assert.ok(steelRicochet.sparkCount > 0);

  const woodPen = resolveBulletMaterialImpact('wood', 60, 0, 0, 50, 1.8, 0, 0.5);
  assert.equal(woodPen.penetrated, true);
  assert.ok(woodPen.newDamage < 50);
});

test('artillery blast flings unit into the air with ragdoll physics and bounces on terrain', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme', false);
  const victim = sim.spawnUnit('central', 'rifleman', 5, 0);
  const initialY = victim.y;

  const impulse = computeArtilleryBlastImpulse(4.5, initialY, 0, victim.x, victim.y, victim.z, 6.5, 185, false, 0.5);
  assert.ok(impulse !== null);
  assert.equal(impulse.shouldFlingRagdoll, true);
  assert.ok(impulse.vy > 10);

  victim.action = 'ragdoll';
  victim.ragdoll = {
    active: true,
    vx: impulse.vx,
    vy: impulse.vy,
    vz: impulse.vz,
    angVelX: impulse.angVelX,
    angVelY: impulse.angVelY,
    angVelZ: impulse.angVelZ,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    bounces: 0,
    settled: false,
    flingSource: 'artillery',
  };

  stepRagdollBody(victim, initialY, 0.1);
  assert.ok(victim.y > initialY + 1.0, 'Unit must be flung high into the air');
});

test('AI infantry units split up when enemy artillery is present or shell is incoming', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme', false);
  const s1 = sim.spawnUnit('entente', 'rifleman', 0, 0);
  const s2 = sim.spawnUnit('entente', 'rifleman', 0.8, 0.2);
  sim.spawnUnit('central', 'artillery', 35, 0);

  const threat = detectArtilleryThreat(s1, sim.units, sim.projectiles);
  assert.equal(threat.underThreat, true);

  const steer1 = computeUnitAISteering(s1, null, sim.units, sim.projectiles, true);
  const steer2 = computeUnitAISteering(s2, null, sim.units, sim.projectiles, true);

  assert.equal(steer1.splitting, true);
  assert.equal(steer2.splitting, true);
  // They should push away from each other
  const dot = steer1.dirX * steer2.dirX + steer1.dirZ * steer2.dirZ;
  assert.ok(dot < 0.3, 'Units splitting from artillery should diverge');
});

test('destructible terrain craters and trenches deform 3D heightmap', () => {
  const base = groundHeightWithCratersAndTrenches('somme', 0, 0, [], []);
  const cratered = groundHeightWithCratersAndTrenches(
    'somme',
    0,
    0,
    [{ x: 0, z: 0, radius: 3, depth: 1.2 }],
    [],
  );
  assert.ok(cratered < base - 0.9);
});

test('maps start empty and support deleting single units or clearing all units', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  assert.equal(sim.units.length, 0);

  const a = sim.spawnUnit('entente', 'rifleman', -10, 0);
  const b = sim.spawnUnit('central', 'rifleman', 10, 0);
  assert.equal(sim.units.length, 2);

  const deleted = sim.deleteUnit(a.id);
  assert.equal(deleted, true);
  assert.equal(sim.units.length, 1);
  assert.equal(sim.units[0].id, b.id);

  assert.equal(sim.deleteUnit('non-existent'), false);

  sim.spawnUnit('entente', 'artillery', -20, 4);
  sim.callArtilleryStrike(0, 0, 'entente');
  assert.ok(sim.projectiles.length > 0);

  sim.clearAllUnits();
  assert.equal(sim.units.length, 0);
  assert.equal(sim.projectiles.length, 0);
});

test('starter trenches face opposing sides across No Mans Land', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  const ententeTrenches = sim.fortifications.filter((f) => f.id.startsWith('init-trench-e-'));
  const centralTrenches = sim.fortifications.filter((f) => f.id.startsWith('init-trench-c-'));

  assert.ok(ententeTrenches.length >= 4);
  assert.ok(centralTrenches.length >= 4);

  for (const t of ententeTrenches) {
    assert.ok(t.x < 0);
    assert.equal(t.rotation, -Math.PI / 2, 'Allies trench must face East toward Central Powers');
    const frontDelta =
      groundHeightWithCratersAndTrenches('somme', t.x + 1.85, t.z, [], [t]) -
      baseTerrainHeightAt('somme', t.x + 1.85, t.z);
    const rearDelta =
      groundHeightWithCratersAndTrenches('somme', t.x - 1.85, t.z, [], [t]) -
      baseTerrainHeightAt('somme', t.x - 1.85, t.z);
    assert.ok(frontDelta > rearDelta, 'Allies front berm must face Central Powers');
  }

  for (const t of centralTrenches) {
    assert.ok(t.x > 0);
    assert.equal(t.rotation, Math.PI / 2, 'Central trench must face West toward Allies');
    const frontDelta =
      groundHeightWithCratersAndTrenches('somme', t.x - 1.85, t.z, [], [t]) -
      baseTerrainHeightAt('somme', t.x - 1.85, t.z);
    const rearDelta =
      groundHeightWithCratersAndTrenches('somme', t.x + 1.85, t.z, [], [t]) -
      baseTerrainHeightAt('somme', t.x + 1.85, t.z);
    assert.ok(frontDelta > rearDelta, 'Central front berm must face Allies');
  }
});

test('soldiers placed inside a trench stand cleanly on the duckboard floor without clipping', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  const t = sim.fortifications.find((f) => f.kind === 'trench')!;
  assert.ok(t);

  const soldier = sim.spawnUnit('entente', 'rifleman', t.x, t.z);
  const standY = getUnitStandHeight('somme', t.x, t.z, sim.craters, sim.fortifications);
  assert.equal(soldier.inTrench, true);
  assert.ok(
    soldier.y >= t.y - 0.56 - 0.001,
    `Soldier stand Y (${soldier.y}) must rest on trench duckboard (${t.y - 0.56})`,
  );
  assert.equal(soldier.y, standY);
});

test('obstacle collision prevents units from getting stuck inside walls or pillboxes', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  sim.placeFortification('pillbox', 0, 0, 0);
  const obstacles = extractSolidObstacles(sim.fortifications, sim.props, sim.units);
  assert.ok(obstacles.length > 0);

  const resolved = resolveObstacleCollisions(0.2, 0.2, 0.52, obstacles, 55, 36);
  const distFromCenter = Math.hypot(resolved.x, resolved.z);
  assert.ok(distFromCenter >= 2.2, 'Soldier must be pushed outside solid pillbox collider');
});

test('dead bodies track wounds and progressively rot over time', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  const s = sim.spawnUnit('entente', 'rifleman', 0, 0);
  const hit = applyBulletHit(s.health, 140, 1.5, 1.5, 0.55, false, 0.5);
  assert.equal(hit.killed, true);
  assert.ok(s.health.wounds.length >= 1, 'Hit should record structured wound entry');

  s.action = 'dead';
  s.deathTimer = 0;
  for (let i = 0; i < 280; i++) {
    sim.step(0.05);
  }
  assert.ok(s.rotProgress > 0.45 && s.rotProgress <= 1, `Dead body rotProgress (${s.rotProgress}) must advance over time`);
});

test('officer boosts nearby soldiers reload speed and explosion shake stays restrained', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  sim.spawnUnit('entente', 'officer', -12, 0);
  const boostedSoldier = sim.spawnUnit('entente', 'rifleman', -8, 0);
  const unboostedSoldier = sim.spawnUnit('central', 'rifleman', 24, 0);

  boostedSoldier.ammoInMag = 0;
  boostedSoldier.action = 'reloading';
  boostedSoldier.actionTimer = boostedSoldier.stats.reloadTime;

  unboostedSoldier.ammoInMag = 0;
  unboostedSoldier.action = 'reloading';
  unboostedSoldier.actionTimer = unboostedSoldier.stats.reloadTime;

  for (let i = 0; i < 12; i++) {
    sim.step(0.1);
  }

  assert.ok(boostedSoldier.reloadBoostTimer > 0, 'Soldier near officer must have reload boost aura');
  assert.equal(unboostedSoldier.reloadBoostTimer, 0, 'Enemy soldier far from officer must not be boosted');
  assert.ok(
    boostedSoldier.actionTimer < unboostedSoldier.actionTimer,
    'Officer must make nearby soldiers reload faster',
  );

  sim.callArtilleryStrike(0, 0, 'entente');
  for (let i = 0; i < 20; i++) {
    sim.step(0.1);
  }
  assert.ok(sim.cameraTrauma <= 0.42, 'Explosion camera shake trauma must stay restrained');
});

test('biplanes fly airborne patrols, bank smoothly, dogfight, and crash on destruction', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  const entPlane = sim.spawnUnit('entente', 'biplane', -20, 0);

  const startY = entPlane.y;
  assert.ok(startY > 10, 'Biplane must spawn airborne');

  for (let i = 0; i < 25; i++) {
    sim.step(0.05);
  }

  assert.equal(entPlane.action, 'flying');
  assert.ok(Math.hypot(entPlane.vx, entPlane.vz) > 10, 'Biplane must cruise through the air');
  assert.ok(entPlane.propPhase > 10, 'Propeller phase must spin rapidly');

  // Spawn enemy biplane, verify target acquisition, then shoot down to test spiral crash
  const cenPlane = sim.spawnUnit('central', 'biplane', 20, 0);
  sim.step(0.05);
  assert.ok(entPlane.targetUnitId === cenPlane.id || cenPlane.targetUnitId === entPlane.id);

  cenPlane.health.torso = 0;
  sim.step(0.05);
  assert.equal(cenPlane.action, 'crashing');

  for (let i = 0; i < 120; i++) {
    sim.step(0.05);
    if ((cenPlane.action as string) === 'dead') break;
  }
  assert.equal(cenPlane.action, 'dead', 'Crashing biplane must impact terrain and terminate');
  assert.equal(cenPlane.crashExploded, true, 'Biplane crash must trigger explosion');
});

test('team stance toggles attacking advance vs defending hold', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  sim.setTeamStance('entente', 'attack');
  sim.setTeamStance('central', 'defend');

  const attacker = sim.spawnUnit('entente', 'rifleman', -30, 0);
  const defender = sim.spawnUnit('central', 'rifleman', 24, 0); // inside central trench area
  const startAttackerX = attacker.x;
  const startDefenderX = defender.x;

  for (let i = 0; i < 25; i++) {
    sim.step(0.1);
  }

  assert.ok(attacker.x > startAttackerX + 2, 'Attacking unit must advance toward enemy');
  assert.ok(
    Math.abs(defender.x - startDefenderX) < 3.5,
    'Defending unit must hold defensive ground/trench rather than charging out',
  );
});

test('well-spaced soldiers do not jitter when enemy artillery is distant', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  const s1 = sim.spawnUnit('entente', 'rifleman', -20, -10);
  sim.spawnUnit('entente', 'rifleman', -20, 10);
  sim.spawnUnit('central', 'artillery', 35, 0);

  const steer = computeUnitAISteering(s1, null, sim.units, sim.projectiles, true);
  assert.equal(steer.splitting, false);
  assert.equal(steer.dirX, 0);
  assert.equal(steer.dirZ, 0);
});

test('wounded rescue triggers strictly at 45% chance', () => {
  assert.equal(WOUNDED_RESCUE_CHANCE, 0.45);
  assert.equal(rollWoundedRescueChance(0.0), true);
  assert.equal(rollWoundedRescueChance(0.449), true);
  assert.equal(rollWoundedRescueChance(0.45), false);
  assert.equal(rollWoundedRescueChance(0.85), false);

  // Statistical verification over 100 wounded pairs in independent simulations
  let triggered = 0;
  for (let trial = 0; trial < 100; trial++) {
    const sim = new BattlefieldSimulation();
    sim.loadMap('somme');
    // Seed RNG differently each trial
    (sim as unknown as { rngState: number }).rngState = 1000 + trial * 97;
    const wounded = sim.spawnUnit('entente', 'rifleman', -5, 0);
    wounded.health.blood = 42;
    wounded.health.bleedRate = 2.0;
    const ally = sim.spawnUnit('entente', 'rifleman', -8, 0);
    sim.step(0.05);
    if (ally.carryingUnitId === wounded.id) triggered++;
  }
  assert.ok(
    triggered >= 30 && triggered <= 60,
    `Expected ~45% rescue rate across 100 trials, got ${triggered}%`,
  );
});

test('rescuer carries wounded soldier to safety and heals them, or releases if killed', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');

  // Force deterministic rescue roll < 0.45 on first call
  (sim as unknown as { rand: () => number }).rand = () => 0.1;

  const wounded = sim.spawnUnit('entente', 'rifleman', -4, 0);
  wounded.health.blood = 45;
  wounded.health.torso = 48;
  wounded.health.bleedRate = 2.2;
  const rescuer = sim.spawnUnit('entente', 'rifleman', -6.5, 0);

  sim.step(0.05);
  assert.equal(rescuer.carryingUnitId, wounded.id);
  assert.equal(rescuer.action, 'rescuing');

  // Step until rescuer picks up wounded soldier and begins carrying to safety
  let sawCarry = false;
  let sawHeal = false;
  for (let i = 0; i < 240; i++) {
    sim.step(0.05);
    if ((rescuer.action as string) === 'carrying' && (wounded.action as string) === 'being_carried') {
      sawCarry = true;
    }
    if ((rescuer.action as string) === 'healing' && (wounded.action as string) === 'being_healed') {
      sawHeal = true;
    }
    if (sawHeal && (wounded.action as string) === 'idle') break;
  }

  assert.equal(sawCarry, true, 'Rescuer must pick up and carry wounded comrade');
  assert.equal(sawHeal, true, 'Rescuer must reach safety and bandage wounded comrade');
  assert.equal(wounded.health.bleedRate, 0, 'Healing must stop bleeding');
  assert.ok(wounded.health.blood >= 80, 'Healing must restore blood volume');
  assert.ok(wounded.health.torso >= 80, 'Healing must restore torso health');

  // Verify mid-carry death releases carried soldier cleanly
  const wounded2 = sim.spawnUnit('central', 'rifleman', 5, 4);
  wounded2.health.blood = 45;
  wounded2.health.bleedRate = 2.0;
  const rescuer2 = sim.spawnUnit('central', 'rifleman', 5.8, 4);
  for (let i = 0; i < 30; i++) {
    sim.step(0.05);
    if (wounded2.action === 'being_carried') break;
  }
  assert.equal(wounded2.action, 'being_carried');
  rescuer2.action = 'dying';
  sim.step(0.05);
  assert.equal(wounded2.carriedByUnitId, null);
  assert.notEqual(wounded2.action, 'being_carried');

  // Sanity check standalone heal helper
  const h = createInitialHealth('rifleman');
  h.blood = 40;
  h.bleedRate = 3;
  applyFieldMedicHeal(h);
  assert.equal(h.bleedRate, 0);
  assert.equal(h.blood, 85);
});

test('attacking soldiers climb out of own trench via smooth ladder ramp and run until very close to enemy or enemy trench', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  sim.setTeamStance('entente', 'attack');
  sim.setTeamStance('central', 'defend');

  const entTrench = sim.fortifications.find((f) => f.id.startsWith('init-trench-e-'))!;
  assert.ok(entTrench);
  // Spawn attacker inside own trench and enemy far across open field (28m away, inside rifle range 36m!)
  const attacker = sim.spawnUnit('entente', 'rifleman', entTrench.x, entTrench.z);
  const defender = sim.spawnUnit('central', 'rifleman', 24, entTrench.z);
  // Keep both test units alive under rifle fire while verifying continuous advance
  attacker.health.torso = 900;
  attacker.health.head = 900;
  defender.health.torso = 900;
  defender.health.head = 900;

  assert.equal(attacker.inTrench, true);

  for (let i = 0; i < 300; i++) {
    sim.step(0.05);
  }

  assert.ok(
    attacker.x > entTrench.x + 8,
    `Attacking soldier (${attacker.x.toFixed(2)}) must climb out of own trench (${entTrench.x}) and keep charging`,
  );
  const distToEnemy = Math.hypot(defender.x - attacker.x, defender.z - attacker.z);
  assert.ok(
    distToEnemy < 16 || attacker.inTrench,
    `Attacking rifleman must keep running past rifle range until reaching enemy trench or close to enemy (dist=${distToEnemy.toFixed(1)})`,
  );
});

test('attacking soldiers advance smoothly without backwards jitter when enemy artillery is present', () => {
  const sim = new BattlefieldSimulation();
  sim.loadMap('somme');
  sim.setTeamStance('entente', 'attack');
  sim.setTeamStance('central', 'defend');

  const s1 = sim.spawnUnit('entente', 'rifleman', -18, -1.5);
  const s2 = sim.spawnUnit('entente', 'rifleman', -18, 1.5);
  const enemyTarget = sim.spawnUnit('central', 'rifleman', 18, 0);
  enemyTarget.health.torso = 900;
  enemyTarget.fireCooldown = 20;
  const art = sim.spawnUnit('central', 'artillery', 32, 8);
  art.fireCooldown = 20;

  let prevX1 = s1.x;
  let reversals = 0;
  let prevDxSign = 1;
  for (let i = 0; i < 70; i++) {
    sim.step(0.05);
    const dx = s1.x - prevX1;
    if (Math.abs(dx) > 0.02) {
      const sign = dx > 0 ? 1 : -1;
      if (sign !== prevDxSign && sign < 0) reversals++;
      prevDxSign = sign;
    }
    prevX1 = s1.x;
  }

  assert.ok(s1.x > -10 && s2.x > -10, 'Both soldiers must advance steadily despite enemy artillery');
  assert.equal(reversals, 0, `Expected smooth forward movement without jitter reversals, got ${reversals}`);
});

