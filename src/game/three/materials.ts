import * as THREE from 'three';

function makeNoiseCanvas(
  size: number,
  baseHex: string,
  accentHex: string,
  streakX = 1,
  streakY = 1,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  ctx.fillStyle = accentHex;
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = (2 + rand() * 8) * streakX;
    const h = (2 + rand() * 8) * streakY;
    ctx.globalAlpha = 0.08 + rand() * 0.22;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function makeDetailedMudTextures(maxAnisotropy: number): {
  mudDiffuse: THREE.CanvasTexture;
  mudBump: THREE.CanvasTexture;
  mudRoughness: THREE.CanvasTexture;
} {
  const size = 512;
  const diffCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  diffCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  diffCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const dCtx = diffCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base neutral-warm clay so vertexColors tint cleanly per map
  dCtx.fillStyle = '#c2b6a6';
  dCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#e4e4e4'; // ~0.89 base soil roughness
  rCtx.fillRect(0, 0, size, size);

  let seed = 1916;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // Helper to wrap strokes seamlessly across tile borders
  const drawTiled = (
    x: number,
    y: number,
    fn: (ox: number, oy: number) => void,
  ) => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        fn(x + dx * size, y + dy * size);
      }
    }
  };

  // 1. Large organic soil/clay mottling & churned clods (soft earthy tones, no bright spots)
  for (let i = 0; i < 720; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 8 + rand() * 26;
    const ry = 5 + rand() * 18;
    const rot = rand() * Math.PI;
    const isDark = rand() < 0.56;
    const dTone = isDark
      ? `rgba(68, 56, 44, ${0.1 + rand() * 0.16})`
      : `rgba(164, 146, 124, ${0.08 + rand() * 0.12})`;
    const bTone = isDark
      ? `rgba(58, 58, 58, ${0.16 + rand() * 0.2})`
      : `rgba(196, 196, 196, ${0.14 + rand() * 0.2})`;

    drawTiled(x, y, (ox, oy) => {
      if (ox < -40 || ox > size + 40 || oy < -40 || oy > size + 40) return;
      dCtx.save();
      dCtx.translate(ox, oy);
      dCtx.rotate(rot);
      dCtx.fillStyle = dTone;
      dCtx.beginPath();
      dCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      dCtx.fill();
      dCtx.restore();

      bCtx.save();
      bCtx.translate(ox, oy);
      bCtx.rotate(rot);
      bCtx.fillStyle = bTone;
      bCtx.beginPath();
      bCtx.ellipse(0, 0, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    });
  }

  // 2. Wagon ruts, boot tracks & churned mud furrows
  for (let i = 0; i < 165; i++) {
    const x1 = rand() * size;
    const y1 = rand() * size;
    const angle = (rand() - 0.5) * 0.75 + (rand() < 0.5 ? 0.22 : -0.22);
    const len = 16 + rand() * 42;
    const w = 2 + rand() * 4.5;
    const x2 = x1 + Math.cos(angle) * len;
    const y2 = y1 + Math.sin(angle) * len;

    drawTiled(x1, y1, (ox, oy) => {
      const ex = ox + (x2 - x1);
      const ey = oy + (y2 - y1);
      if (Math.max(ox, ex) < -20 || Math.min(ox, ex) > size + 20) return;
      if (Math.max(oy, ey) < -20 || Math.min(oy, ey) > size + 20) return;

      // Displaced clay rim
      dCtx.strokeStyle = 'rgba(158, 140, 118, 0.14)';
      dCtx.lineWidth = w + 2.5;
      dCtx.lineCap = 'round';
      dCtx.beginPath();
      dCtx.moveTo(ox, oy);
      dCtx.lineTo(ex, ey);
      dCtx.stroke();

      // Recessed dark furrow
      dCtx.strokeStyle = 'rgba(54, 44, 34, 0.3)';
      dCtx.lineWidth = w;
      dCtx.beginPath();
      dCtx.moveTo(ox, oy);
      dCtx.lineTo(ex, ey);
      dCtx.stroke();

      bCtx.strokeStyle = 'rgba(198, 198, 198, 0.22)';
      bCtx.lineWidth = w + 2.5;
      bCtx.lineCap = 'round';
      bCtx.beginPath();
      bCtx.moveTo(ox, oy);
      bCtx.lineTo(ex, ey);
      bCtx.stroke();

      bCtx.strokeStyle = 'rgba(40, 40, 40, 0.42)';
      bCtx.lineWidth = w;
      bCtx.beginPath();
      bCtx.moveTo(ox, oy);
      bCtx.lineTo(ex, ey);
      bCtx.stroke();

      // Damp sheen inside ruts
      rCtx.strokeStyle = 'rgba(118, 118, 118, 0.45)';
      rCtx.lineWidth = w * 0.85;
      rCtx.lineCap = 'round';
      rCtx.beginPath();
      rCtx.moveTo(ox, oy);
      rCtx.lineTo(ex, ey);
      rCtx.stroke();
    });
  }

  // 3. Soft-edged wet mud puddle basins (radial feathering for natural mire)
  for (let i = 0; i < 48; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 10 + rand() * 20;
    const ry = 7 + rand() * 15;
    const rot = rand() * Math.PI;

    drawTiled(x, y, (ox, oy) => {
      if (ox < -35 || ox > size + 35 || oy < -35 || oy > size + 35) return;

      dCtx.save();
      dCtx.translate(ox, oy);
      dCtx.rotate(rot);
      dCtx.scale(1, ry / rx);
      const dg = dCtx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      dg.addColorStop(0, 'rgba(42, 34, 26, 0.42)');
      dg.addColorStop(0.7, 'rgba(54, 45, 35, 0.24)');
      dg.addColorStop(1, 'rgba(54, 45, 35, 0)');
      dCtx.fillStyle = dg;
      dCtx.beginPath();
      dCtx.arc(0, 0, rx, 0, Math.PI * 2);
      dCtx.fill();
      dCtx.restore();

      bCtx.save();
      bCtx.translate(ox, oy);
      bCtx.rotate(rot);
      bCtx.fillStyle = 'rgba(46, 46, 46, 0.42)';
      bCtx.beginPath();
      bCtx.ellipse(0, 0, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();

      rCtx.save();
      rCtx.translate(ox, oy);
      rCtx.rotate(rot);
      rCtx.scale(1, ry / rx);
      const rg = rCtx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      rg.addColorStop(0, 'rgba(58, 58, 58, 0.82)');
      rg.addColorStop(0.75, 'rgba(105, 105, 105, 0.45)');
      rg.addColorStop(1, 'rgba(180, 180, 180, 0)');
      rCtx.fillStyle = rg;
      rCtx.beginPath();
      rCtx.arc(0, 0, rx, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();
    });
  }

  // 4. Fine earthy pebbles, grit & dark humus flecks (no bright white speckles)
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.7 + rand() * 1.5;
    const isClay = rand() < 0.34;
    dCtx.fillStyle = isClay
      ? `rgba(156, 138, 114, ${0.14 + rand() * 0.16})`
      : `rgba(44, 36, 28, ${0.2 + rand() * 0.28})`;
    dCtx.fillRect(x, y, r, r);

    bCtx.fillStyle = isClay
      ? `rgba(195, 195, 195, ${0.22 + rand() * 0.22})`
      : `rgba(54, 54, 54, ${0.2 + rand() * 0.24})`;
    bCtx.fillRect(x, y, r, r);
  }

  const configureTex = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 11);
    tex.anisotropy = maxAnisotropy;
    return tex;
  };

  return {
    mudDiffuse: configureTex(diffCanvas, true),
    mudBump: configureTex(bumpCanvas, false),
    mudRoughness: configureTex(roughCanvas, false),
  };
}

export interface SharedMaterials {
  wood: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  sandbag: THREE.MeshStandardMaterial;
  ententeCloth: THREE.MeshStandardMaterial;
  ententeHelmet: THREE.MeshStandardMaterial;
  centralCloth: THREE.MeshStandardMaterial;
  centralHelmet: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  bloodPool: THREE.MeshStandardMaterial;
  groundBump: THREE.CanvasTexture;
  mudDiffuse: THREE.CanvasTexture;
  mudBump: THREE.CanvasTexture;
  mudRoughness: THREE.CanvasTexture;
  dispose: () => void;
}

export function createSharedMaterials(maxAnisotropy: number): SharedMaterials {
  const woodCanvas = makeNoiseCanvas(128, '#6e4e32', '#47301c', 4, 0.5);
  const woodTex = new THREE.CanvasTexture(woodCanvas);
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.wrapS = THREE.RepeatWrapping;
  woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.anisotropy = maxAnisotropy;

  const sandCanvas = makeNoiseCanvas(128, '#9e8d6b', '#756649', 1.5, 1.5);
  const sandTex = new THREE.CanvasTexture(sandCanvas);
  sandTex.colorSpace = THREE.SRGBColorSpace;
  sandTex.wrapS = THREE.RepeatWrapping;
  sandTex.wrapT = THREE.RepeatWrapping;
  sandTex.anisotropy = maxAnisotropy;

  const concreteCanvas = makeNoiseCanvas(128, '#7d7b74', '#585650', 1, 1);
  const concreteTex = new THREE.CanvasTexture(concreteCanvas);
  concreteTex.colorSpace = THREE.SRGBColorSpace;
  concreteTex.wrapS = THREE.RepeatWrapping;
  concreteTex.wrapT = THREE.RepeatWrapping;
  concreteTex.anisotropy = maxAnisotropy;

  const { mudDiffuse, mudBump, mudRoughness } = makeDetailedMudTextures(maxAnisotropy);
  const groundBump = mudBump;

  const wood = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: woodTex,
    roughness: 0.85,
    metalness: 0.05,
  });

  const darkWood = new THREE.MeshStandardMaterial({
    color: 0x4f3522,
    roughness: 0.82,
    metalness: 0.05,
  });

  const steel = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    roughness: 0.34,
    metalness: 0.82,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: 0xc29b57,
    roughness: 0.28,
    metalness: 0.86,
  });

  const concrete = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: concreteTex,
    roughness: 0.92,
    metalness: 0.04,
  });

  const sandbag = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sandTex,
    roughness: 0.94,
    metalness: 0.02,
  });

  const ententeCloth = new THREE.MeshStandardMaterial({
    color: 0x6f6845,
    roughness: 0.88,
    metalness: 0.04,
  });

  const ententeHelmet = new THREE.MeshStandardMaterial({
    color: 0x52573c,
    roughness: 0.42,
    metalness: 0.55,
  });

  const centralCloth = new THREE.MeshStandardMaterial({
    color: 0x566064,
    roughness: 0.88,
    metalness: 0.04,
  });

  const centralHelmet = new THREE.MeshStandardMaterial({
    color: 0x3f464a,
    roughness: 0.38,
    metalness: 0.62,
  });

  const skin = new THREE.MeshStandardMaterial({
    color: 0xd2a88a,
    roughness: 0.72,
    metalness: 0.02,
  });

  const leather = new THREE.MeshStandardMaterial({
    color: 0x3f2a1d,
    roughness: 0.58,
    metalness: 0.12,
  });

  const foliage = new THREE.MeshStandardMaterial({
    color: 0x3f5232,
    roughness: 0.9,
    metalness: 0.02,
  });

  const bloodPool = new THREE.MeshStandardMaterial({
    color: 0x5c0a0a,
    roughness: 0.18,
    metalness: 0.08,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });

  const allMaterials = [
    wood,
    darkWood,
    steel,
    brass,
    concrete,
    sandbag,
    ententeCloth,
    ententeHelmet,
    centralCloth,
    centralHelmet,
    skin,
    leather,
    foliage,
    bloodPool,
  ];
  const allTextures = [
    woodTex,
    sandTex,
    concreteTex,
    mudDiffuse,
    mudBump,
    mudRoughness,
  ];

  return {
    wood,
    darkWood,
    steel,
    brass,
    concrete,
    sandbag,
    ententeCloth,
    ententeHelmet,
    centralCloth,
    centralHelmet,
    skin,
    leather,
    foliage,
    bloodPool,
    groundBump,
    mudDiffuse,
    mudBump,
    mudRoughness,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      allTextures.forEach((t) => t.dispose());
    },
  };
}
