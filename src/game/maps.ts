import type { Crater, Fortification, MapConfig, MapId, TerrainProp } from './types';

export const MAP_CONFIGS: Record<MapId, MapConfig> = {
  somme: {
    id: 'somme',
    name: 'Somme Mudlands',
    year: '1916',
    sector: 'Picardy Sector · Western Front',
    description:
      'Churned chalk and clay scarred by preliminary bombardments. Opposing forward trenches face each other across shell-pocked No Man’s Land.',
    tacticalNote: 'Pre-dug trenches and shell craters provide vital cover against machine gun crossfire.',
    defaultWeather: 'rain',
    skyColor: '#4c5661',
    fogColor: '#56606b',
    fogDensity: 0.011,
    groundBaseColor: '#4a4134',
    groundAccentColor: '#373026',
    mudFactor: 0.85,
    elevationScale: 1.6,
    width: 110,
    depth: 74,
  },
  verdun: {
    id: 'verdun',
    name: 'Verdun Ridge',
    year: '1916',
    sector: 'Meuse Heights · Fort Douaumont',
    description:
      'Steep limestone ridges, shattered stone redoubts, and entrenched high-ground batteries overlooking a deadly valley.',
    tacticalNote: 'Control the central ridge for superior artillery sightlines and plunging rifle fire.',
    defaultWeather: 'clear',
    skyColor: '#7a756b',
    fogColor: '#827b6f',
    fogDensity: 0.0085,
    groundBaseColor: '#695f52',
    groundAccentColor: '#4d463c',
    mudFactor: 0.35,
    elevationScale: 3.1,
    width: 110,
    depth: 74,
  },
  passchendaele: {
    id: 'passchendaele',
    name: 'Passchendaele Marsh',
    year: '1917',
    sector: 'Ypres Salient · Flanders',
    description:
      'Waterlogged lowlands, splintered tree stumps, and low mist where every artillery crater turns into a treacherous mire.',
    tacticalNote: 'Dense fog reduces engagement range; build duckboard trenches and watch for flanking raids.',
    defaultWeather: 'fog',
    skyColor: '#465056',
    fogColor: '#5a6468',
    fogDensity: 0.022,
    groundBaseColor: '#3d392e',
    groundAccentColor: '#2a2820',
    mudFactor: 1.0,
    elevationScale: 1.1,
    width: 110,
    depth: 74,
  },
  belleau: {
    id: 'belleau',
    name: 'Belleau Wood',
    year: '1918',
    sector: 'Marne River · Bois de Belleau',
    description:
      'Wooded hills, stone farm walls, and winter-to-spring skirmish clearings where infantry can maneuver between tree cover.',
    tacticalNote: 'Trees and stone walls block rifle fire—until heavy artillery brings the timber down.',
    defaultWeather: 'snow',
    skyColor: '#636d78',
    fogColor: '#737d87',
    fogDensity: 0.012,
    groundBaseColor: '#4e5540',
    groundAccentColor: '#3f4234',
    mudFactor: 0.45,
    elevationScale: 2.2,
    width: 110,
    depth: 74,
  },
};

export const MAP_LIST: MapConfig[] = [
  MAP_CONFIGS.somme,
  MAP_CONFIGS.verdun,
  MAP_CONFIGS.passchendaele,
  MAP_CONFIGS.belleau,
];

export function baseTerrainHeightAt(mapId: MapId, x: number, z: number): number {
  const cfg = MAP_CONFIGS[mapId];
  const s = cfg.elevationScale;

  if (mapId === 'verdun') {
    const ridge = Math.exp(-(x * x) / 360) * 2.1 * s;
    const undulation = Math.sin(x * 0.09) * Math.cos(z * 0.11) * 0.65 * s;
    const flankHill = Math.sin((z + 12) * 0.08) * 0.75 * s;
    return ridge + undulation + flankHill;
  }

  if (mapId === 'belleau') {
    const hills =
      Math.sin(x * 0.07 + 0.5) * Math.cos(z * 0.08) * 1.15 * s +
      Math.cos(x * 0.14 - z * 0.1) * 0.4 * s;
    return hills;
  }

  if (mapId === 'passchendaele') {
    const gentle = Math.sin(x * 0.06) * Math.sin(z * 0.09) * 0.45 * s;
    const sink = -Math.exp(-(x * x + z * z) / 500) * 0.55;
    return gentle + sink;
  }

  // Somme
  const ridge = Math.sin(x * 0.065) * 0.85 * s + Math.cos(z * 0.09) * 0.55 * s;
  const micro = Math.sin(x * 0.23 + z * 0.17) * 0.18 * s;
  return ridge + micro;
}

export function createInitialMapLayout(mapId: MapId): {
  craters: Crater[];
  fortifications: Fortification[];
  props: TerrainProp[];
} {
  const craters: Crater[] = [];
  const fortifications: Fortification[] = [];
  const props: TerrainProp[] = [];

  // Deterministic pseudo-random helper
  let seed = mapId === 'somme' ? 101 : mapId === 'verdun' ? 202 : mapId === 'passchendaele' ? 303 : 404;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // Build fortifications first so craters & props stay clear of trenches/walls/wire

  // Opposing starter trenches (Allies on -X face +X toward Central; Central on +X face -X toward Allies)
  const trenchZOffsets = [-16, -5, 6, 17];
  trenchZOffsets.forEach((zOff, idx) => {
    fortifications.push({
      id: `init-trench-e-${idx}`,
      kind: 'trench',
      x: -24 + (idx % 2) * 2.5,
      y: 0,
      z: zOff,
      rotation: -Math.PI / 2,
      hp: 600,
      maxHp: 600,
      radius: 3.4,
      length: 8.5,
      materialType: 'dirt',
    });
    fortifications.push({
      id: `init-trench-c-${idx}`,
      kind: 'trench',
      x: 24 - (idx % 2) * 2.5,
      y: 0,
      z: zOff,
      rotation: Math.PI / 2,
      hp: 600,
      maxHp: 600,
      radius: 3.4,
      length: 8.5,
      materialType: 'dirt',
    });
  });

  // Wire & Sandbags
  for (let i = 0; i < 4; i++) {
    const z = -18 + i * 12;
    fortifications.push({
      id: `init-wire-e-${i}`,
      kind: 'barbed_wire',
      x: -16,
      y: 0,
      z,
      rotation: -Math.PI / 2,
      hp: 160,
      maxHp: 160,
      radius: 2.2,
      length: 5.5,
      materialType: 'metal',
    });
    fortifications.push({
      id: `init-wire-c-${i}`,
      kind: 'barbed_wire',
      x: 16,
      y: 0,
      z,
      rotation: Math.PI / 2,
      hp: 160,
      maxHp: 160,
      radius: 2.2,
      length: 5.5,
      materialType: 'metal',
    });
  }

  if (mapId === 'verdun') {
    fortifications.push(
      {
        id: 'init-pillbox-e',
        kind: 'pillbox',
        x: -18,
        y: 0,
        z: 0,
        rotation: 0,
        hp: 750,
        maxHp: 750,
        radius: 2.8,
        length: 4.2,
        materialType: 'concrete',
      },
      {
        id: 'init-pillbox-c',
        kind: 'pillbox',
        x: 18,
        y: 0,
        z: 0,
        rotation: Math.PI,
        hp: 750,
        maxHp: 750,
        radius: 2.8,
        length: 4.2,
        materialType: 'concrete',
      },
    );
  } else {
    fortifications.push(
      {
        id: 'init-sandbag-e',
        kind: 'sandbags',
        x: -20,
        y: 0,
        z: 0,
        rotation: -Math.PI / 2,
        hp: 260,
        maxHp: 260,
        radius: 2.0,
        length: 5.0,
        materialType: 'sandbag',
      },
      {
        id: 'init-sandbag-c',
        kind: 'sandbags',
        x: 20,
        y: 0,
        z: 0,
        rotation: Math.PI / 2,
        hp: 260,
        maxHp: 260,
        radius: 2.0,
        length: 5.0,
        materialType: 'sandbag',
      },
    );
  }

  const isClearOfFortifications = (x: number, z: number, pad: number) =>
    fortifications.every((f) => {
      const dist = Math.hypot(x - f.x, z - f.z);
      const minClear = (f.kind === 'trench' ? 4.4 : 3.2) + pad;
      return dist >= minClear;
    });

  // Initial craters in No Man's Land (kept clear of starter trenches & fortifications)
  const craterCount = mapId === 'somme' ? 18 : mapId === 'passchendaele' ? 22 : mapId === 'verdun' ? 14 : 7;
  for (let i = 0; i < craterCount * 3 && craters.length < craterCount; i++) {
    const x = (rand() - 0.5) * 34;
    const z = (rand() - 0.5) * 54;
    const radius = 2.0 + rand() * 2.4;
    const depth = 0.65 + rand() * 0.65;
    if (!isClearOfFortifications(x, z, radius * 0.55)) continue;
    craters.push({ x, z, radius, depth });
  }

  const isClearForProp = (x: number, z: number, radius: number) =>
    isClearOfFortifications(x, z, radius) &&
    props.every((p) => Math.hypot(x - p.x, z - p.z) >= radius + 2.2);

  // Destructible Terrain Props (trees, ruins, crates, telegraph poles)
  const treeCount = mapId === 'belleau' ? 28 : mapId === 'passchendaele' ? 14 : mapId === 'somme' ? 10 : 8;
  for (let i = 0; i < treeCount * 3 && props.length < treeCount; i++) {
    const x = (rand() - 0.5) * 86;
    const z = (rand() - 0.5) * 58;
    // Keep center lane fairly open for sightlines unless belleau
    if (mapId !== 'belleau' && Math.abs(x) < 12 && Math.abs(z) < 8) continue;
    if (!isClearForProp(x, z, 1.4)) continue;
    props.push({
      id: `prop-tree-${props.length}`,
      kind: 'tree',
      x,
      y: 0,
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.85 + rand() * 0.45,
      hp: 140,
      maxHp: 140,
      destroyed: false,
      fallAngle: 0,
      fallDir: rand() * Math.PI * 2,
      materialType: 'wood',
    });
  }

  const ruinCount = mapId === 'verdun' ? 10 : 5;
  let placedRuins = 0;
  for (let i = 0; i < ruinCount * 4 && placedRuins < ruinCount; i++) {
    const x = (rand() - 0.5) * 60;
    const z = (rand() - 0.5) * 52;
    if (!isClearForProp(x, z, 2.1)) continue;
    props.push({
      id: `prop-ruin-${placedRuins}`,
      kind: 'ruin_wall',
      x,
      y: 0,
      z,
      rotation: (rand() - 0.5) * Math.PI,
      scale: 0.9 + rand() * 0.4,
      hp: 320,
      maxHp: 320,
      destroyed: false,
      fallAngle: 0,
      fallDir: rand() * Math.PI * 2,
      materialType: 'stone',
    });
    placedRuins++;
  }

  let placedCrates = 0;
  for (let i = 0; i < 30 && placedCrates < 8; i++) {
    const x = (rand() - 0.5) * 70;
    const z = (rand() - 0.5) * 54;
    if (!isClearForProp(x, z, 1.4)) continue;
    props.push({
      id: `prop-crate-${placedCrates}`,
      kind: placedCrates % 3 === 0 ? 'telegraph_pole' : 'crate',
      x,
      y: 0,
      z,
      rotation: rand() * Math.PI,
      scale: 1,
      hp: 85,
      maxHp: 85,
      destroyed: false,
      fallAngle: 0,
      fallDir: rand() * Math.PI * 2,
      materialType: 'wood',
    });
    placedCrates++;
  }

  return { craters, fortifications, props };
}
