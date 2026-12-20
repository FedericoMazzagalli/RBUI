import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import type {CameraPreset, Citizen, EconomyState, VoteChoice} from './types';

export interface WallSceneCallbacks {
  onCitizenClick: (citizenId: string) => void;
  onCitizenHover: (citizenId: string | null) => void;
}

export interface WallSceneSnapshot {
  screen: 'title' | 'playing' | 'paused' | 'ending';
  citizens: Citizen[];
  economy: EconomyState;
  selectedCitizenId: string | null;
  speakingCitizenId: string | null;
  thinkingCitizenId: string | null;
  cameraPreset: CameraPreset;
  predictedVotes: Record<string, VoteChoice>;
  showVoteColors: boolean;
  inspectorOpen: boolean;
}

interface CitizenRig {
  id: string;
  root: THREE.Group;
  headPivot: THREE.Group;
  torso: THREE.Group;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  mouthPivot: THREE.Group;
  mouthBar: THREE.Mesh;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftPupil: THREE.Mesh;
  rightPupil: THREE.Mesh;
  leftIris: THREE.Mesh;
  rightIris: THREE.Mesh;
  leftCatch: THREE.Mesh;
  rightCatch: THREE.Mesh;
  lowerLip: THREE.Mesh;
  lampMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshStandardMaterial;
  haloMat: THREE.MeshBasicMaterial;
  plaqueMat: THREE.MeshStandardMaterial;
  proxyMesh: THREE.Mesh;
  worldPos: THREE.Vector3;
  facingAngle: number;
  baseMood: number;
  blinkTimer: number;
  blinkPhase: number;
  phaseOffset: number;
  lastPulseSeen: number;
  animTimer: number;
  animKind: 'none' | 'nod' | 'shake' | 'cheer' | 'sigh';
  reactionFlare: number;
  currentRingColor: THREE.Color;
  targetRingColor: THREE.Color;
  hoverAmount: number;
}

// Reusable math objects (zero GC in render loop)
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _camGoalPos = new THREE.Vector3();
const _camGoalLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 3.6, 0);
const _colTmp = new THREE.Color();

const COLOR_YES = new THREE.Color('#3ca374');
const COLOR_NO = new THREE.Color('#cf5d4e');
const COLOR_ABSTAIN = new THREE.Color('#d89c45');
const COLOR_NEUTRAL = new THREE.Color('#b69e7e');
const COLOR_SELECTED = new THREE.Color('#f0c678');

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function makeTravertineTexture(
  baseHex: string,
  veinHex: string,
  size = 512,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal sedimentary strata
  for (let i = 0; i < 64; i++) {
    const y = (i / 64) * size;
    const h = 2 + Math.random() * 14;
    ctx.fillStyle = veinHex;
    ctx.globalAlpha = 0.04 + Math.random() * 0.06;
    ctx.fillRect(0, y, size, h);
  }
  // Fine mineral grain speckles
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 1 + Math.random() * 3;
    ctx.fillStyle = Math.random() > 0.45 ? veinHex : '#ffffff';
    ctx.globalAlpha = 0.03 + Math.random() * 0.05;
    ctx.fillRect(x, y, w, 1.5);
  }
  // Subtle masonry seams
  ctx.globalAlpha = 0.12;
  ctx.strokeStyle = veinHex;
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 4; row++) {
    const y = row * (size / 4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    const offset = row % 2 === 0 ? 0 : size / 4;
    for (let col = 0; col < 2; col++) {
      const x = (col * size) / 2 + offset;
      ctx.beginPath();
      ctx.moveTo(x % size, y);
      ctx.lineTo(x % size, y + size / 4);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNameplateTexture(name: string, archetype: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#25211c';
  ctx.fillRect(0, 0, 512, 128);

  // Subtle inner brass border
  ctx.strokeStyle = '#c99b5d';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 108);

  ctx.fillStyle = '#f3ece0';
  ctx.font = '600 38px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 256, 48);

  ctx.fillStyle = '#d3a86a';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(archetype, 256, 86);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(30, 24, 18, 0.5)');
  grad.addColorStop(0.55, 'rgba(30, 24, 18, 0.18)');
  grad.addColorStop(1, 'rgba(30, 24, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function createSculptedBust(
  citizen: Citizen,
  stoneMat: THREE.MeshStandardMaterial,
  darkBronzeMat: THREE.MeshStandardMaterial,
  brassMat: THREE.MeshStandardMaterial,
  maxAniso: number,
  sharedHeadGeo: THREE.BufferGeometry,
  sharedTorsoGeo: THREE.BufferGeometry,
): CitizenRig {
  const root = new THREE.Group();
  const app = citizen.appearance;

  // Recessed travertine niche frame
  const frameOuter = new THREE.Mesh(
    new THREE.BoxGeometry(2.52, 3.05, 0.42),
    stoneMat,
  );
  frameOuter.position.set(0, 0.08, -0.32);
  frameOuter.castShadow = true;
  frameOuter.receiveShadow = true;
  root.add(frameOuter);

  // Dark warm recess interior behind bust
  const recessBack = new THREE.Mesh(
    new THREE.BoxGeometry(2.08, 2.58, 0.16),
    darkBronzeMat,
  );
  recessBack.position.set(0, 0.12, -0.09);
  recessBack.receiveShadow = true;
  root.add(recessBack);

  // Inner brass perimeter bezel ring indicating vote stance
  const ringMat = new THREE.MeshStandardMaterial({
    color: COLOR_NEUTRAL.clone(),
    emissive: COLOR_NEUTRAL.clone(),
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.55,
  });
  const bezelGeo = new THREE.TorusGeometry(1.06, 0.052, 10, 40);
  const bezel = new THREE.Mesh(bezelGeo, ringMat);
  bezel.scale.set(0.95, 1.15, 1);
  bezel.position.set(0, 0.15, 0.06);
  root.add(bezel);

  // Subtle ambient halo card behind head (lights up when selected/hovered)
  const haloMat = new THREE.MeshBasicMaterial({
    color: COLOR_SELECTED.clone(),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.CircleGeometry(1.02, 24), haloMat);
  halo.position.set(0, 0.25, -0.005);
  root.add(halo);

  // Recessed niche overhead brass lamp hood + warm lens bar
  const lampHood = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.1, 0.34),
    brassMat,
  );
  lampHood.position.set(0, 1.38, 0.16);
  root.add(lampHood);

  const lampMat = new THREE.MeshStandardMaterial({
    color: '#ffe3b3',
    emissive: '#f0b96b',
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.1,
  });
  const lampBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.16), lampMat);
  lampBar.position.set(0, 1.32, 0.18);
  root.add(lampBar);

  // Subtle brass corner brackets on plinth
  const bracketGeo = new THREE.BoxGeometry(0.14, 0.18, 0.14);
  const bracketL = new THREE.Mesh(bracketGeo, brassMat);
  bracketL.position.set(-1.24, -1.36, 0.36);
  const bracketR = bracketL.clone();
  bracketR.position.x = 1.24;
  root.add(bracketL, bracketR);

  // Plinth shelf beneath bust
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(2.58, 0.22, 0.72),
    stoneMat,
  );
  plinth.position.set(0, -1.36, 0.04);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  // Engraved brass nameplate on front of plinth
  const plaqueTex = makeNameplateTexture(citizen.name, citizen.archetype);
  plaqueTex.anisotropy = maxAniso;
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    roughness: 0.42,
    metalness: 0.25,
  });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.14, 0.53), plaqueMat);
  plaque.position.set(0, -1.37, 0.415);
  root.add(plaque);

  // Bust torso & shoulders
  const torso = new THREE.Group();
  torso.position.set(0, -0.78, 0.24);
  root.add(torso);

  const outfitMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(app.outfitColor),
    roughness: 0.86,
    metalness: 0.04,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(app.accentColor),
    roughness: 0.62,
    metalness: 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(app.skin),
    roughness: 0.58,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(app.hairColor),
    roughness: 0.78,
    metalness: 0.05,
  });

  const bodyMesh = new THREE.Mesh(sharedTorsoGeo, outfitMat);
  bodyMesh.scale.set(1.12, 0.92, 0.72);
  bodyMesh.position.y = -0.02;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  torso.add(bodyMesh);

  // Collar / Scarf / Accessory details on torso
  if (app.accessory === 'scarf') {
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.11, 10, 20),
      accentMat,
    );
    scarf.rotation.x = Math.PI / 2 - 0.16;
    scarf.position.set(0, 0.46, 0.08);
    scarf.scale.set(1.1, 0.95, 1);
    torso.add(scarf);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.52, 0.08), accentMat);
    tail.position.set(0.18, 0.18, 0.36);
    tail.rotation.z = -0.18;
    torso.add(tail);
  } else if (app.accessory === 'work_collar') {
    const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.08), accentMat);
    collarL.position.set(-0.22, 0.42, 0.25);
    collarL.rotation.set(-0.35, 0.3, -0.45);
    const collarR = collarL.clone();
    collarR.position.x = 0.22;
    collarR.rotation.set(-0.35, -0.3, 0.45);
    torso.add(collarL, collarR);
  } else if (app.accessory === 'stethoscope') {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.26, 0.48, 0.06),
      new THREE.Vector3(-0.22, 0.16, 0.35),
      new THREE.Vector3(0, 0.06, 0.44),
      new THREE.Vector3(0.22, 0.16, 0.35),
      new THREE.Vector3(0.26, 0.48, 0.06),
    ]);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 18, 0.032, 8, false),
      new THREE.MeshStandardMaterial({color: '#22262b', roughness: 0.4, metalness: 0.2}),
    );
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 14), brassMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.set(0, -0.02, 0.46);
    torso.add(tube, disc);
  } else if (app.accessory === 'lapel_pin') {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12), brassMat);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(0.28, 0.18, 0.38);
    torso.add(pin);
  }

  // Neck
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 0.42, 14),
    skinMat,
  );
  neck.position.set(0, 0.62, 0.02);
  torso.add(neck);

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.06, 0.08);
  torso.add(headPivot);

  const head = new THREE.Mesh(sharedHeadGeo, skinMat);
  head.scale.set(0.49 * app.jawWidth, 0.61, 0.51);
  head.castShadow = true;
  head.receiveShadow = true;
  headPivot.add(head);

  // Subtle ears
  const earGeo = new THREE.SphereGeometry(0.105, 10, 10);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.scale.set(0.55, 1.15, 0.72);
  earL.position.set(-0.46 * app.jawWidth, -0.02, -0.02);
  const earR = earL.clone();
  earR.position.x = 0.46 * app.jawWidth;
  headPivot.add(earL, earR);

  // Nose bridge, tip & subtle cheek warmth
  const noseMat = skinMat;
  const noseBridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.22, 0.09),
    noseMat,
  );
  noseBridge.position.set(0, 0.04, 0.48);
  noseBridge.rotation.x = -0.18;
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.082, 0.22, 10),
    noseMat,
  );
  nose.rotation.x = 0.34;
  nose.scale.set(0.98, 0.92, 1.25);
  nose.position.set(0, -0.05, 0.51);
  headPivot.add(noseBridge, nose);

  const cheekColor = new THREE.Color(app.skin).lerp(new THREE.Color('#c97062'), 0.22);
  const cheekMat = new THREE.MeshStandardMaterial({
    color: cheekColor,
    roughness: 0.68,
    metalness: 0.0,
    transparent: true,
    opacity: 0.42,
  });
  const cheekGeo = new THREE.SphereGeometry(0.11, 10, 8);
  const cheekL = new THREE.Mesh(cheekGeo, cheekMat);
  cheekL.scale.set(1.2, 0.72, 0.32);
  cheekL.position.set(-0.24 * app.jawWidth, -0.06, 0.43);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.24 * app.jawWidth;
  headPivot.add(cheekL, cheekR);

  // Subtle sculpted chin contour
  const chin = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 12, 10),
    skinMat,
  );
  chin.scale.set(1.18, 0.75, 0.88);
  chin.position.set(0, -0.44, 0.36);
  headPivot.add(chin);

  // Hair styles (distinct sculptural silhouettes!)
  if (app.hairStyle === 'bob') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.51, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.64), hairMat);
    cap.scale.set(1.03, 1.16, 1.08);
    cap.position.set(0, 0.14, -0.04);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.64, 0.48), hairMat);
    sideL.position.set(-0.44, -0.06, -0.06);
    sideL.rotation.z = 0.12;
    const sideR = sideL.clone();
    sideR.position.x = 0.44;
    sideR.rotation.z = -0.12;
    headPivot.add(cap, sideL, sideR);
  } else if (app.hairStyle === 'bun') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    cap.scale.set(1.02, 1.12, 1.04);
    cap.position.set(0, 0.16, -0.03);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 12), hairMat);
    bun.position.set(0, 0.52, -0.34);
    headPivot.add(cap, bun);
  } else if (app.hairStyle === 'short_crop') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hairMat);
    cap.scale.set(1.02, 1.08, 1.04);
    cap.position.set(0, 0.18, -0.03);
    headPivot.add(cap);
  } else if (app.hairStyle === 'swept') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    cap.scale.set(1.03, 1.14, 1.08);
    cap.position.set(0, 0.15, -0.05);
    const sweep = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), hairMat);
    sweep.scale.set(1.25, 0.5, 0.85);
    sweep.position.set(0.14, 0.48, 0.22);
    sweep.rotation.z = -0.22;
    headPivot.add(cap, sweep);
  } else if (app.hairStyle === 'curly') {
    const crown = new THREE.Group();
    crown.position.set(0, 0.34, -0.06);
    const curlOffsets = [
      [-0.36, 0.04, 0.08, 0.2],
      [0.36, 0.04, 0.08, 0.2],
      [-0.24, 0.22, -0.02, 0.24],
      [0.24, 0.22, -0.02, 0.24],
      [0, 0.28, -0.06, 0.26],
      [-0.4, -0.14, -0.1, 0.21],
      [0.4, -0.14, -0.1, 0.21],
      [0, 0.06, -0.32, 0.28],
    ];
    for (const [cx, cy, cz, cr] of curlOffsets) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(cr, 10, 10), hairMat);
      puff.position.set(cx, cy, cz);
      crown.add(puff);
    }
    headPivot.add(crown);
  } else if (app.hairStyle === 'ponytail') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), hairMat);
    cap.scale.set(1.02, 1.12, 1.05);
    cap.position.set(0, 0.16, -0.04);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.19, 0.62, 10), hairMat);
    tail.position.set(0, -0.02, -0.46);
    tail.rotation.x = 0.26;
    headPivot.add(cap, tail);
  } else if (app.hairStyle === 'receding') {
    const sideL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), hairMat);
    sideL.scale.set(0.75, 1.05, 1.35);
    sideL.position.set(-0.39, 0.12, -0.08);
    const sideR = sideL.clone();
    sideR.position.x = 0.39;
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), hairMat);
    back.scale.set(1.0, 0.8, 0.65);
    back.position.set(0, 0.12, -0.3);
    headPivot.add(sideL, sideR, back);
  } else if (app.hairStyle === 'headscarf') {
    const scarfMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(app.accentColor),
      roughness: 0.72,
      metalness: 0.04,
    });
    const wrap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.72), scarfMat);
    wrap.scale.set(1.04, 1.14, 1.06);
    wrap.position.set(0, 0.08, -0.06);
    wrap.rotation.x = -0.32;
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.68, 14, 1, true, Math.PI * 0.5, Math.PI), scarfMat);
    drape.position.set(0, -0.36, -0.1);
    headPivot.add(wrap, drape);
  } else if (app.hairStyle === 'braids') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
    cap.scale.set(1.02, 1.12, 1.05);
    cap.position.set(0, 0.14, -0.04);
    headPivot.add(cap);
    for (const side of [-1, 1]) {
      const braid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.72, 8), hairMat);
      braid.position.set(side * 0.44, -0.22, -0.02);
      braid.rotation.z = side * 0.08;
      headPivot.add(braid);
    }
  } else if (app.hairStyle === 'wavy') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
    cap.scale.set(1.06, 1.15, 1.08);
    cap.position.set(0, 0.17, -0.05);
    const wave = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.11, 8, 16, Math.PI), hairMat);
    wave.position.set(0, 0.42, 0.24);
    wave.rotation.z = 0.1;
    headPivot.add(cap, wave);
  } else if (app.hairStyle === 'bald') {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 8, 18, Math.PI * 1.25), hairMat);
    rim.rotation.x = Math.PI / 2;
    rim.rotation.z = Math.PI * 0.88;
    rim.position.set(0, 0.08, -0.06);
    headPivot.add(rim);
  } else if (app.hairStyle === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(app.outfitColor).multiplyScalar(0.85),
      roughness: 0.82,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
    dome.scale.set(1.02, 0.92, 1.08);
    dome.position.set(0, 0.18, -0.02);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.46), capMat);
    brim.position.set(0, 0.21, 0.42);
    brim.rotation.x = 0.12;
    headPivot.add(dome, brim);
  }

  // Beret accessory (Sofía)
  if (app.accessory === 'beret') {
    const beret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.5, 0.14, 18),
      new THREE.MeshStandardMaterial({color: '#6e2e33', roughness: 0.88}),
    );
    beret.position.set(-0.08, 0.52, -0.02);
    beret.rotation.set(0.18, 0, 0.24);
    headPivot.add(beret);
  }

  // Earpiece (Samir)
  if (app.accessory === 'earpiece') {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.08), brassMat);
    piece.position.set(0.48 * app.jawWidth, -0.04, 0.06);
    headPivot.add(piece);
  }

  // Eyes (sclera + iris tint + pupil + specular catchlight + animated eyelids)
  const scleraMat = new THREE.MeshStandardMaterial({
    color: '#f7f4ef',
    roughness: 0.2,
    metalness: 0,
  });
  const irisPalette = ['#5c4632', '#3c4e3e', '#46586e', '#694e34', '#38302b'];
  const hash = citizen.name.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const irisMat = new THREE.MeshStandardMaterial({
    color: irisPalette[hash % irisPalette.length],
    roughness: 0.18,
    metalness: 0.08,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: '#171311',
    roughness: 0.1,
    metalness: 0.15,
  });
  const catchMat = new THREE.MeshBasicMaterial({color: '#ffffff'});

  const eyeGeo = new THREE.SphereGeometry(0.074, 14, 12);
  const irisGeo = new THREE.SphereGeometry(0.044, 12, 10);
  const pupilGeo = new THREE.SphereGeometry(0.026, 10, 8);
  const catchGeo = new THREE.SphereGeometry(0.011, 8, 8);
  const lidGeo = new THREE.BoxGeometry(0.165, 0.084, 0.065);

  const eyeLX = -0.175;
  const eyeRX = 0.175;
  const eyeY = 0.095;
  const eyeZ = 0.43;

  const eyeL = new THREE.Mesh(eyeGeo, scleraMat);
  eyeL.position.set(eyeLX, eyeY, eyeZ);
  const eyeR = new THREE.Mesh(eyeGeo, scleraMat);
  eyeR.position.set(eyeRX, eyeY, eyeZ);

  const leftIris = new THREE.Mesh(irisGeo, irisMat);
  leftIris.position.set(eyeLX, eyeY, eyeZ + 0.048);
  const rightIris = new THREE.Mesh(irisGeo, irisMat);
  rightIris.position.set(eyeRX, eyeY, eyeZ + 0.048);

  const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
  leftPupil.position.set(eyeLX, eyeY, eyeZ + 0.062);
  const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
  rightPupil.position.set(eyeRX, eyeY, eyeZ + 0.062);

  const leftCatch = new THREE.Mesh(catchGeo, catchMat);
  leftCatch.position.set(eyeLX + 0.018, eyeY + 0.02, eyeZ + 0.079);
  const rightCatch = new THREE.Mesh(catchGeo, catchMat);
  rightCatch.position.set(eyeRX + 0.018, eyeY + 0.02, eyeZ + 0.079);

  const leftLid = new THREE.Mesh(lidGeo, skinMat);
  leftLid.position.set(eyeLX, eyeY + 0.07, eyeZ + 0.05);
  leftLid.scale.y = 0.01;
  const rightLid = new THREE.Mesh(lidGeo, skinMat);
  rightLid.position.set(eyeRX, eyeY + 0.07, eyeZ + 0.05);
  rightLid.scale.y = 0.01;

  headPivot.add(
    eyeL,
    eyeR,
    leftIris,
    rightIris,
    leftPupil,
    rightPupil,
    leftCatch,
    rightCatch,
    leftLid,
    rightLid,
  );

  // Glasses (round or square)
  if (app.accessory === 'round_glasses' || app.accessory === 'square_glasses') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: app.accessory === 'round_glasses' ? '#c89e5d' : '#2a2e35',
      roughness: 0.3,
      metalness: 0.8,
    });
    if (app.accessory === 'round_glasses') {
      const gL = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.014, 8, 20), frameMat);
      gL.position.set(eyeLX, eyeY, eyeZ + 0.095);
      const gR = gL.clone();
      gR.position.x = eyeRX;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.018), frameMat);
      bridge.position.set(0, eyeY + 0.01, eyeZ + 0.095);
      headPivot.add(gL, gR, bridge);
    } else {
      const gL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.02), frameMat);
      gL.position.set(eyeLX, eyeY + 0.01, eyeZ + 0.09);
      const glassHoleMat = new THREE.MeshStandardMaterial({color: '#cfe3eb', roughness: 0.08, transparent: true, opacity: 0.25});
      const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.115, 0.026), glassHoleMat);
      lensL.position.set(eyeLX, eyeY + 0.01, eyeZ + 0.09);
      const gR = gL.clone();
      gR.position.x = eyeRX;
      const lensR = lensL.clone();
      lensR.position.x = eyeRX;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.022), frameMat);
      bridge.position.set(0, eyeY + 0.03, eyeZ + 0.09);
      headPivot.add(gL, lensL, gR, lensR, bridge);
    }
  }

  // Eyebrows (animated pitch & lift!)
  const browMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(app.hairColor).multiplyScalar(0.82),
    roughness: 0.85,
  });
  const browGeo = new THREE.BoxGeometry(0.2, 0.038 * app.browThickness, 0.045);
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(eyeLX, eyeY + 0.145, eyeZ + 0.068);
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(eyeRX, eyeY + 0.145, eyeZ + 0.068);
  headPivot.add(leftBrow, rightBrow);

  // Articulated mouth (curved upper/smile arc + lower talking lip)
  const mouthPivot = new THREE.Group();
  mouthPivot.position.set(0, -0.22, 0.45);
  headPivot.add(mouthPivot);
  const lipColor = new THREE.Color(app.skin).lerp(new THREE.Color('#7f3f3a'), 0.56);
  const mouthMat = new THREE.MeshStandardMaterial({
    color: lipColor,
    roughness: 0.52,
    metalness: 0.02,
  });
  const mouthCurve = new THREE.TorusGeometry(0.12, 0.024, 10, 18, Math.PI * 0.78);
  const mouthBar = new THREE.Mesh(mouthCurve, mouthMat);
  mouthBar.rotation.z = Math.PI * 0.11;
  mouthPivot.add(mouthBar);

  const lowerLip = new THREE.Mesh(
    new THREE.SphereGeometry(0.082, 10, 8),
    mouthMat,
  );
  lowerLip.scale.set(1.2, 0.34, 0.42);
  lowerLip.position.set(0, -0.028, 0.01);
  mouthPivot.add(lowerLip);

  // Invisible raycast proxy box on layer 1 for effortless click/hover
  const proxyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 3.15, 1.3),
    new THREE.MeshBasicMaterial({visible: false}),
  );
  proxyMesh.position.set(0, 0.02, 0.18);
  proxyMesh.userData.citizenId = citizen.id;
  proxyMesh.layers.set(1);
  root.add(proxyMesh);

  return {
    id: citizen.id,
    root,
    headPivot,
    torso,
    leftBrow,
    rightBrow,
    mouthPivot,
    mouthBar,
    leftLid,
    rightLid,
    leftPupil,
    rightPupil,
    leftIris,
    rightIris,
    leftCatch,
    rightCatch,
    lowerLip,
    lampMat,
    ringMat,
    haloMat,
    plaqueMat,
    proxyMesh,
    worldPos: new THREE.Vector3(),
    facingAngle: 0,
    baseMood: citizen.mood,
    blinkTimer: 2 + Math.random() * 4,
    blinkPhase: 0,
    phaseOffset: Math.random() * Math.PI * 2,
    lastPulseSeen: citizen.reactionPulse,
    animTimer: 0,
    animKind: 'none',
    reactionFlare: 0,
    currentRingColor: COLOR_NEUTRAL.clone(),
    targetRingColor: COLOR_NEUTRAL.clone(),
    hoverAmount: 0,
  };
}

export class WallOfFacesScene {
  private container: HTMLElement;
  private callbacks: WallSceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2(0, 0);
  private rigs = new Map<string, CitizenRig>();
  private proxyMeshes: THREE.Object3D[] = [];
  private dustPoints: THREE.Points | null = null;
  private foliageMats: THREE.MeshStandardMaterial[] = [];

  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private skyColor = new THREE.Color('#ddd4c4');
  private targetSkyColor = new THREE.Color('#ddd4c4');
  private keyColor = new THREE.Color('#ffe5bd');
  private targetKeyColor = new THREE.Color('#ffe5bd');
  private hemiSky = new THREE.Color('#c7daf0');
  private targetHemiSky = new THREE.Color('#c7daf0');

  private snapshot: WallSceneSnapshot;
  private hoveredId: string | null = null;
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private lastRaycast = 0;
  private shakeAmp = 0;

  // Walk mode / drag orbit offsets
  private keys = new Set<string>();
  private walkPos = new THREE.Vector3(0, 2.35, 11.4);
  private walkYaw = 0;
  private walkPitch = 0.14;
  private dragActive = false;
  private dragMoved = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private orbitYaw = 0;
  private orbitPitch = 0;

  constructor(
    container: HTMLElement,
    initial: WallSceneSnapshot,
    callbacks: WallSceneCallbacks,
  ) {
    this.container = container;
    this.snapshot = initial;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.scene.background = this.skyColor.clone();
    this.scene.fog = new THREE.FogExp2(this.skyColor.getHex(), 0.0175);

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.2, 160);
    this.camera.position.set(0, 4.3, 18.2);
    this.camera.lookAt(0, 3.6, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Mandatory studio environment map for PBR brass/glasses reflections
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;

    this.raycaster.layers.set(1);

    this.buildLights();
    this.buildAgora();
    this.buildWallOfFaces(initial.citizens);
    this.buildAtmosphericDust();
    this.applySnapshot(initial);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.scheduleNext();
  }

  private buildLights() {
    this.hemiLight = new THREE.HemisphereLight(0xc7daf0, 0x8e7960, 0.92);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffe5bd, 1.95);
    this.keyLight.position.set(14, 18, 16);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 52;
    const d = 16;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x9fbcd8, 0.72);
    this.rimLight.position.set(-14, 9, -12);
    this.scene.add(this.rimLight);
  }

  private buildAgora() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const floorTex = makeTravertineTexture('#d7cbb8', '#a8967c', 512);
    floorTex.repeat.set(9, 9);
    floorTex.anisotropy = maxAniso;
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.88,
      metalness: 0.02,
    });

    const wallTex = makeTravertineTexture('#dfd5c5', '#b5a28a', 512);
    wallTex.repeat.set(3, 1.5);
    wallTex.anisotropy = maxAniso;
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.82,
      metalness: 0.03,
    });

    const slateMat = new THREE.MeshStandardMaterial({
      color: '#46413b',
      roughness: 0.76,
      metalness: 0.1,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#c99b5d',
      roughness: 0.28,
      metalness: 0.82,
    });

    // Expansive circular stone plaza extending toward horizon fog
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(82, 82, 0.4, 48),
      floorMat,
    );
    plaza.position.y = -0.2;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Inner amphitheater dial inlay (offset Y >= 0.02 to avoid Z-fighting)
    const ringGeo = new THREE.RingGeometry(4.2, 4.42, 48);
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#b88f58',
      roughness: 0.45,
      metalness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const centerInlay = new THREE.Mesh(ringGeo, ringMat);
    centerInlay.rotation.x = -Math.PI / 2;
    centerInlay.position.set(0, 0.025, 6.2);
    this.scene.add(centerInlay);

    const step1 = new THREE.Mesh(
      new THREE.CylinderGeometry(14.5, 14.8, 0.36, 48, 1, false, Math.PI * 0.62, Math.PI * 0.76),
      wallMat,
    );
    step1.position.set(0, 0.18, 0);
    step1.receiveShadow = true;
    this.scene.add(step1);

    // Curved monumental backing wall behind the 12 niches
    const arcSegs = 28;
    const wallRadius = 13.3;
    const arcStart = -0.96;
    const arcSpan = 1.92;
    for (let i = 0; i < arcSegs; i++) {
      const a0 = arcStart + (i / arcSegs) * arcSpan;
      const a1 = arcStart + ((i + 1) / arcSegs) * arcSpan;
      const mid = (a0 + a1) * 0.5;
      const segW = (a1 - a0) * wallRadius + 0.14;
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(segW, 8.6, 1.05),
        wallMat,
      );
      block.position.set(
        Math.sin(mid) * wallRadius,
        4.3,
        -Math.cos(mid) * wallRadius + 5.2,
      );
      block.rotation.y = -mid;
      block.castShadow = true;
      block.receiveShadow = true;
      this.scene.add(block);

      // Crown cornice trim
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(segW + 0.06, 0.42, 1.48),
        slateMat,
      );
      crown.position.set(
        Math.sin(mid) * wallRadius,
        8.68,
        -Math.cos(mid) * wallRadius + 5.2,
      );
      crown.rotation.y = -mid;
      this.scene.add(crown);

      // Fine brass cornice inlay strip
      const brassTrim = new THREE.Mesh(
        new THREE.BoxGeometry(segW + 0.08, 0.08, 1.54),
        brassMat,
      );
      brassTrim.position.set(
        Math.sin(mid) * wallRadius,
        8.36,
        -Math.cos(mid) * wallRadius + 5.2,
      );
      brassTrim.rotation.y = -mid;
      this.scene.add(brassTrim);
    }

    // Flanking architectural colonnade pillars framing the agora
    const shadowTex = makeContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    const pillarPositions: Array<[number, number]> = [
      [-11.8, -1.0],
      [-13.4, 3.0],
      [-14.2, 7.2],
      [11.8, -1.0],
      [13.4, 3.0],
      [14.2, 7.2],
    ];
    for (const [px, pz] of pillarPositions) {
      const colGroup = new THREE.Group();
      colGroup.position.set(px, 0, pz);

      const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.45, 1.15), slateMat);
      base.position.y = 0.225;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.46, 7.8, 16), wallMat);
      shaft.position.y = 4.35;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.36, 1.18), brassMat);
      cap.position.y = 8.4;

      const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), shadowMat);
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.02;

      colGroup.add(base, shaft, cap, blob);
      this.scene.add(colGroup);
    }

    // Mediterranean terrace olive/cypress trees in stone planters
    const planterPositions: Array<[number, number, number]> = [
      [-9.8, 0, 2.2],
      [9.8, 0, 2.2],
      [-11.2, 0, 9.8],
      [11.2, 0, 9.8],
    ];
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#5f4938',
      roughness: 0.92,
    });
    for (const [tx, ty, tz] of planterPositions) {
      const g = new THREE.Group();
      g.position.set(tx, ty, tz);

      const box = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.88, 0.72, 8), slateMat);
      box.position.y = 0.36;
      box.castShadow = true;
      box.receiveShadow = true;
      const soil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.84, 0.84, 0.08, 8),
        new THREE.MeshStandardMaterial({color: '#4f3f30', roughness: 0.98}),
      );
      soil.position.y = 0.72;

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 2.2, 8), trunkMat);
      trunk.position.y = 1.7;
      trunk.castShadow = true;

      const leafMat = new THREE.MeshStandardMaterial({
        color: '#637a57',
        roughness: 0.85,
      });
      this.foliageMats.push(leafMat);

      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), leafMat);
      c1.scale.set(1.2, 0.72, 1.1);
      c1.position.set(0, 2.95, 0);
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 1), leafMat);
      c2.position.set(0.55, 2.65, 0.25);
      const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), leafMat);
      c3.position.set(-0.48, 2.72, -0.22);

      const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), shadowMat);
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.02;

      g.add(box, soil, trunk, c1, c2, c3, blob);
      this.scene.add(g);
    }

    // Distant horizon stepped ridges so the scene feels grounded outdoors
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: '#c2b6a5',
      roughness: 0.96,
    });
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const r = 46 + (i % 3) * 10;
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(16 + (i % 4) * 5, 11 + (i % 3) * 4, 7),
        ridgeMat,
      );
      hill.position.set(Math.sin(ang) * r, 4.2, Math.cos(ang) * r);
      hill.scale.set(1.5, 0.65, 1.1);
      this.scene.add(hill);
    }
  }

  private buildWallOfFaces(citizens: Citizen[]) {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const stoneTex = makeTravertineTexture('#e6dfd2', '#b9a890', 256);
    stoneTex.anisotropy = maxAniso;
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      roughness: 0.78,
      metalness: 0.04,
    });
    const darkBronzeMat = new THREE.MeshStandardMaterial({
      color: '#322b25',
      roughness: 0.72,
      metalness: 0.25,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#cfa160',
      roughness: 0.28,
      metalness: 0.85,
    });

    // Shared sculpted head geometry (subtle oval/cheek/jaw shaping)
    const headGeo = new THREE.SphereGeometry(1, 22, 18);
    const pos = headGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      let nx = x;
      let ny = y;
      let nz = z;
      // Gently taper lower jaw & chin
      if (y < 0) {
        const taper = 1 - Math.abs(y) * 0.22;
        nx *= taper;
        nz *= taper * (z > 0 ? 1.06 : 0.96);
      }
      // Subtle cheek softness
      if (y > -0.25 && y < 0.2 && z > 0.2) {
        nx *= 1.03;
      }
      pos.setXYZ(i, nx, ny, nz);
    }
    headGeo.computeVertexNormals();

    // Shared sculpted bust torso via LatheGeometry
    const torsoPts = [
      new THREE.Vector2(0.01, -0.52),
      new THREE.Vector2(0.68, -0.52),
      new THREE.Vector2(0.76, -0.02),
      new THREE.Vector2(0.66, 0.34),
      new THREE.Vector2(0.38, 0.5),
      new THREE.Vector2(0.18, 0.56),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 18);

    // 2 rows × 6 columns curved gallery arc
    const arcRadius = 12.15;
    const angles = [-0.72, -0.432, -0.144, 0.144, 0.432, 0.72];
    const rowHeights = [5.75, 2.3];

    citizens.forEach((citizen, idx) => {
      const row = Math.floor(idx / 6);
      const col = idx % 6;
      const angle = angles[col];
      const y = rowHeights[row];
      const x = Math.sin(angle) * arcRadius;
      const z = -Math.cos(angle) * arcRadius + 5.2;

      const rig = createSculptedBust(
        citizen,
        stoneMat,
        darkBronzeMat,
        brassMat,
        maxAniso,
        headGeo,
        torsoGeo,
      );
      rig.root.position.set(x, y, z);
      rig.root.rotation.y = -angle;
      rig.worldPos.set(x, y, z);
      rig.facingAngle = -angle;

      this.scene.add(rig.root);
      this.rigs.set(citizen.id, rig);
      this.proxyMeshes.push(rig.proxyMesh);
    });
  }

  private buildAtmosphericDust() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 24;
      positions[i * 3 + 1] = 0.8 + Math.random() * 8.5;
      positions[i * 3 + 2] = -6 + Math.random() * 18;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#fff1d6',
      size: 0.08,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  public triggerCameraImpulse(amount = 0.18) {
    this.shakeAmp = Math.max(this.shakeAmp, amount);
  }

  public applySnapshot(snap: WallSceneSnapshot) {
    this.snapshot = snap;
    const eco = snap.economy;

    // World mood lighting shifts seamlessly with the social contract
    if (eco.corporatePower >= 68) {
      // Cold sterile corporate spotlight mood
      this.targetSkyColor.set('#c3cfd9');
      this.targetKeyColor.set('#eef6ff');
      this.targetHemiSky.set('#b4c8d8');
    } else if (eco.cohesion <= 34) {
      // Tense amber-crimson dusk revolt atmosphere
      this.targetSkyColor.set('#b99784');
      this.targetKeyColor.set('#ffb489');
      this.targetHemiSky.set('#9e8892');
    } else if (eco.inflation >= 10 || eco.debt >= 82) {
      // Overcast slate economic crisis
      this.targetSkyColor.set('#b5b8bc');
      this.targetKeyColor.set('#dce2e6');
      this.targetHemiSky.set('#a8b3bd');
    } else if (eco.dignity >= 66 && eco.cohesion >= 64) {
      // Radiant golden-hour Society of Purpose
      this.targetSkyColor.set('#e5d5bc');
      this.targetKeyColor.set('#ffe2a8');
      this.targetHemiSky.set('#cfe1f2');
    } else {
      // Balanced sunlit Mediterranean agora
      this.targetSkyColor.set('#ddd4c4');
      this.targetKeyColor.set('#ffe5bd');
      this.targetHemiSky.set('#c7daf0');
    }

    // Lush olive canopy tint responds to dignity
    const lush = THREE.MathUtils.clamp((eco.dignity - 25) / 60, 0, 1);
    _colTmp.set('#7a7356').lerp(new THREE.Color('#4f7e50'), lush);
    for (const mat of this.foliageMats) {
      mat.color.copy(_colTmp);
    }

    // Update citizen rigs
    for (const c of snap.citizens) {
      const rig = this.rigs.get(c.id);
      if (!rig) continue;
      rig.baseMood = c.mood;
      if (c.reactionPulse > rig.lastPulseSeen) {
        rig.lastPulseSeen = c.reactionPulse;
        rig.animKind = c.reactionKind;
        rig.animTimer = c.reactionKind === 'cheer' ? 1.25 : 0.88;
        rig.reactionFlare = 1.0;
      }

      if (snap.showVoteColors) {
        const v = c.lastVote ?? snap.predictedVotes[c.id] ?? 'abstain';
        if (v === 'yes') rig.targetRingColor.copy(COLOR_YES);
        else if (v === 'no') rig.targetRingColor.copy(COLOR_NO);
        else rig.targetRingColor.copy(COLOR_ABSTAIN);
      } else {
        rig.targetRingColor.copy(COLOR_NEUTRAL);
      }
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onResize = () => {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.keys.clear();
    this.dragActive = false;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private updatePointerNdc(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.updatePointerNdc(e);
    this.dragActive = true;
    this.dragMoved = false;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    this.updatePointerNdc(e);

    if (this.dragActive) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        this.dragMoved = true;
      }
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;

      if (this.snapshot.cameraPreset === 'walk') {
        this.walkYaw = THREE.MathUtils.clamp(this.walkYaw - dx * 0.0045, -1.15, 1.15);
        this.walkPitch = THREE.MathUtils.clamp(this.walkPitch - dy * 0.0035, -0.3, 0.55);
      } else {
        this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw - dx * 0.003, -0.55, 0.55);
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0022, -0.22, 0.3);
      }
    }

    // Throttled raycast hover detection
    const now = performance.now();
    if (now - this.lastRaycast < 45) return;
    this.lastRaycast = now;

    if (this.snapshot.screen !== 'playing') {
      if (this.hoveredId !== null) {
        this.hoveredId = null;
        this.renderer.domElement.style.cursor = 'default';
        this.callbacks.onCitizenHover(null);
      }
      return;
    }

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.proxyMeshes, false);
    const nextId =
      hits.length > 0 ? (hits[0].object.userData.citizenId as string) : null;
    if (nextId !== this.hoveredId) {
      this.hoveredId = nextId;
      this.renderer.domElement.style.cursor = nextId ? 'pointer' : 'grab';
      this.callbacks.onCitizenHover(nextId);
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const wasClick = this.dragActive && !this.dragMoved;
    this.dragActive = false;
    if (!wasClick) return;
    if (this.snapshot.screen !== 'playing') return;

    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.proxyMeshes, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.citizenId as string;
      this.callbacks.onCitizenClick(id);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNext() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    this.updateAtmosphere(dt);
    this.updateCamera(dt);
    this.updateCitizens(dt);
    this.updateDust(dt);

    this.renderer.render(this.scene, this.camera);
    this.scheduleNext();
  };

  private updateAtmosphere(dt: number) {
    this.skyColor.lerp(this.targetSkyColor, 1 - Math.exp(-dt * 1.4));
    this.keyColor.lerp(this.targetKeyColor, 1 - Math.exp(-dt * 1.4));
    this.hemiSky.lerp(this.targetHemiSky, 1 - Math.exp(-dt * 1.4));

    (this.scene.background as THREE.Color).copy(this.skyColor);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.skyColor);
    }
    this.keyLight.color.copy(this.keyColor);
    this.hemiLight.color.copy(this.hemiSky);
  }

  private updateCamera(dt: number) {
    const snap = this.snapshot;
    const isTitle = snap.screen === 'title';

    if (isTitle) {
      const sway = Math.sin(this.elapsed * 0.22) * 3.8;
      _camGoalPos.set(sway, 4.45 + Math.sin(this.elapsed * 0.35) * 0.25, 17.6);
      _camGoalLook.set(sway * 0.25, 4.15, -3.5);
    } else if (snap.cameraPreset === 'walk') {
      const moveSpeed = 5.4;
      let fwd = 0;
      let strafe = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

      const sinY = Math.sin(this.walkYaw);
      const cosY = Math.cos(this.walkYaw);
      if (fwd !== 0 || strafe !== 0) {
        const inv = 1 / Math.hypot(fwd, strafe);
        fwd *= inv;
        strafe *= inv;
        this.walkPos.x += (-sinY * fwd + cosY * strafe) * moveSpeed * dt;
        this.walkPos.z += (-cosY * fwd - sinY * strafe) * moveSpeed * dt;
        this.walkPos.x = THREE.MathUtils.clamp(this.walkPos.x, -10.2, 10.2);
        this.walkPos.z = THREE.MathUtils.clamp(this.walkPos.z, -1.8, 17.5);
      }

      const bob =
        fwd !== 0 || strafe !== 0 ? Math.sin(this.elapsed * 7.2) * 0.055 : 0;
      _camGoalPos.set(this.walkPos.x, 2.35 + bob, this.walkPos.z);
      _camGoalLook.set(
        this.walkPos.x - sinY * 10,
        2.35 + Math.sin(this.walkPitch) * 10,
        this.walkPos.z - cosY * 10,
      );
    } else if (snap.cameraPreset === 'citizen' && snap.selectedCitizenId) {
      const rig = this.rigs.get(snap.selectedCitizenId);
      if (rig) {
        const nX = Math.sin(rig.facingAngle);
        const nZ = Math.cos(rig.facingAngle);
        const sideOffset = snap.inspectorOpen ? 1.05 : 0;
        const rX = Math.cos(rig.facingAngle) * sideOffset;
        const rZ = -Math.sin(rig.facingAngle) * sideOffset;
        _camGoalPos.set(
          rig.worldPos.x + nX * 5.2 + rX,
          rig.worldPos.y + 0.15,
          rig.worldPos.z + nZ * 5.2 + rZ,
        );
        _camGoalLook.set(
          rig.worldPos.x + rX * 0.65,
          rig.worldPos.y + 0.12,
          rig.worldPos.z + rZ * 0.65,
        );
      }
    } else if (snap.cameraPreset === 'overview') {
      _camGoalPos.set(
        Math.sin(this.orbitYaw) * 23,
        11.2 + this.orbitPitch * 8,
        Math.cos(this.orbitYaw) * 21.5 + 3.5,
      );
      _camGoalLook.set(0, 3.3, -1.8);
    } else {
      // Default 'wall' amphitheater frame: all 12 citizens clearly visible above bottom dock
      _camGoalPos.set(
        Math.sin(this.orbitYaw) * 18.8,
        4.1 + this.orbitPitch * 4.5,
        Math.cos(this.orbitYaw) * 18.2 + 1.2,
      );
      _camGoalLook.set(0, 3.65, -2.6);
    }

    const dampLambda = snap.cameraPreset === 'walk' ? 9.5 : 4.2;
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      _camGoalPos.x,
      dampLambda,
      dt,
    );
    this.camera.position.y = THREE.MathUtils.damp(
      this.camera.position.y,
      _camGoalPos.y,
      dampLambda,
      dt,
    );
    this.camera.position.z = THREE.MathUtils.damp(
      this.camera.position.z,
      _camGoalPos.z,
      dampLambda,
      dt,
    );

    _currentLook.x = THREE.MathUtils.damp(
      _currentLook.x,
      _camGoalLook.x,
      dampLambda,
      dt,
    );
    _currentLook.y = THREE.MathUtils.damp(
      _currentLook.y,
      _camGoalLook.y,
      dampLambda,
      dt,
    );
    _currentLook.z = THREE.MathUtils.damp(
      _currentLook.z,
      _camGoalLook.z,
      dampLambda,
      dt,
    );

    // Subtle decaying impact shake
    if (this.shakeAmp > 0.002) {
      this.shakeAmp *= Math.exp(-dt * 9.5);
      _v3.set(
        (Math.random() - 0.5) * this.shakeAmp,
        (Math.random() - 0.5) * this.shakeAmp,
        0,
      );
      this.camera.position.add(_v3);
    } else {
      this.shakeAmp = 0;
    }

    this.camera.lookAt(_currentLook);
  }

  private updateCitizens(dt: number) {
    const selectedId = this.snapshot.selectedCitizenId;
    const hoveredId = this.hoveredId;

    this.rigs.forEach((rig) => {
      const moodNorm = THREE.MathUtils.clamp((rig.baseMood - 50) / 50, -1, 1); // -1 indignant .. +1 hopeful
      const isSelected = rig.id === selectedId;
      const isHovered = rig.id === hoveredId;

      rig.hoverAmount = THREE.MathUtils.damp(
        rig.hoverAmount,
        isSelected ? 1 : isHovered ? 0.65 : 0,
        10,
        dt,
      );

      const isSpeaking = rig.id === this.snapshot.speakingCitizenId;
      const isThinking = rig.id === this.snapshot.thinkingCitizenId;

      if (rig.reactionFlare > 0.005) {
        rig.reactionFlare *= Math.exp(-dt * 2.8);
      } else {
        rig.reactionFlare = 0;
      }

      // Gentle breathing + posture lean (forward when listening/selected, back when indignant)
      const breathSpeed = isSpeaking ? 2.4 : 1.45;
      const breath = Math.sin(this.elapsed * breathSpeed + rig.phaseOffset) * 0.025;
      rig.torso.position.y = -0.78 + breath;
      const targetLeanX = isSpeaking || isThinking ? 0.095 : isSelected ? 0.055 : moodNorm < -0.45 ? -0.05 : 0;
      rig.torso.rotation.x = THREE.MathUtils.damp(
        rig.torso.rotation.x,
        targetLeanX,
        5,
        dt,
      );
      rig.root.position.z =
        rig.worldPos.z + Math.cos(rig.facingAngle) * rig.hoverAmount * 0.32;
      rig.root.position.x =
        rig.worldPos.x + Math.sin(rig.facingAngle) * rig.hoverAmount * 0.32;

      // Reaction animations (nod / shake / cheer / sigh)
      let extraPitch = 0;
      let extraYaw = 0;
      let extraRoll = 0;
      if (rig.animTimer > 0) {
        rig.animTimer = Math.max(0, rig.animTimer - dt);
        const t = rig.animTimer;
        if (rig.animKind === 'nod') {
          extraPitch = Math.sin(t * 16) * 0.16 * Math.min(1, t * 2);
        } else if (rig.animKind === 'shake') {
          extraYaw = Math.sin(t * 20) * 0.22 * Math.min(1, t * 2);
        } else if (rig.animKind === 'cheer') {
          extraPitch = -0.11 + Math.sin(t * 14) * 0.11 * Math.min(1, t * 2);
          rig.torso.position.y += Math.abs(Math.sin(t * 10)) * 0.09 * t;
        } else if (rig.animKind === 'sigh') {
          extraPitch = 0.19 * Math.min(1, t * 1.8);
        }
      }

      if (isThinking) {
        extraRoll = 0.09 + Math.sin(this.elapsed * 2.2) * 0.025;
        extraPitch += -0.04;
      } else if (isSpeaking) {
        extraPitch += Math.sin(this.elapsed * 5.2 + rig.phaseOffset) * 0.045;
        extraRoll = Math.sin(this.elapsed * 2.6 + rig.phaseOffset) * 0.04;
      }

      // Expressive head posture + gentle cursor tracking
      const lookYaw = THREE.MathUtils.clamp(this.pointerNdc.x * 0.24, -0.24, 0.24);
      const lookPitch = THREE.MathUtils.clamp(-this.pointerNdc.y * 0.12, -0.14, 0.14);
      const moodTilt = moodNorm < -0.35 ? 0.11 : moodNorm > 0.35 ? -0.05 : 0;

      rig.headPivot.rotation.y = THREE.MathUtils.damp(
        rig.headPivot.rotation.y,
        (isSelected ? lookYaw * 0.35 : lookYaw) +
          extraYaw +
          (isSelected ? 0 : Math.sin(this.elapsed * 0.55 + rig.phaseOffset) * 0.05),
        5,
        dt,
      );
      rig.headPivot.rotation.x = THREE.MathUtils.damp(
        rig.headPivot.rotation.x,
        (isSelected ? lookPitch * 0.4 : lookPitch) + moodTilt + extraPitch,
        5,
        dt,
      );
      rig.headPivot.rotation.z = THREE.MathUtils.damp(
        rig.headPivot.rotation.z,
        extraRoll,
        5,
        dt,
      );

      // Subtle pupil, iris & catchlight tracking
      const pupilOffX = THREE.MathUtils.clamp(
        this.pointerNdc.x * (isSelected ? 0.012 : 0.022),
        -0.022,
        0.022,
      );
      const pupilOffY = THREE.MathUtils.clamp(
        this.pointerNdc.y * (isSelected ? 0.008 : 0.015),
        -0.015,
        0.015,
      );
      rig.leftIris.position.x = -0.175 + pupilOffX * 0.72;
      rig.rightIris.position.x = 0.175 + pupilOffX * 0.72;
      rig.leftIris.position.y = 0.095 + pupilOffY * 0.72;
      rig.rightIris.position.y = 0.095 + pupilOffY * 0.72;
      rig.leftPupil.position.x = -0.175 + pupilOffX;
      rig.rightPupil.position.x = 0.175 + pupilOffX;
      rig.leftPupil.position.y = 0.095 + pupilOffY;
      rig.rightPupil.position.y = 0.095 + pupilOffY;
      rig.leftCatch.position.x = -0.175 + pupilOffX * 0.8 + 0.018;
      rig.rightCatch.position.x = 0.175 + pupilOffX * 0.8 + 0.018;
      rig.leftCatch.position.y = 0.095 + pupilOffY * 0.8 + 0.02;
      rig.rightCatch.position.y = 0.095 + pupilOffY * 0.8 + 0.02;

      // Natural blinking
      rig.blinkTimer -= dt;
      if (rig.blinkTimer <= 0) {
        rig.blinkPhase = 0.16;
        rig.blinkTimer = 2.6 + Math.random() * 4.5;
      }
      if (rig.blinkPhase > 0) {
        rig.blinkPhase = Math.max(0, rig.blinkPhase - dt);
        const closed = Math.sin((rig.blinkPhase / 0.16) * Math.PI);
        rig.leftLid.scale.y = 0.05 + closed * 1.9;
        rig.rightLid.scale.y = 0.05 + closed * 1.9;
      } else {
        rig.leftLid.scale.y = 0.01;
        rig.rightLid.scale.y = 0.01;
      }

      // Eyebrows shift & tilt unmistakably with mood / thinking
      const browLift = isThinking
        ? 0.042
        : moodNorm > 0.2
          ? moodNorm * 0.045
          : moodNorm < -0.3
            ? -0.02
            : 0.015;
      const browAngle =
        moodNorm <= -0.45
          ? -0.34
          : moodNorm < 0
            ? Math.abs(moodNorm) * 0.28
            : moodNorm * -0.1;

      rig.leftBrow.position.y = THREE.MathUtils.damp(
        rig.leftBrow.position.y,
        0.24 + browLift + (isSpeaking ? Math.sin(this.elapsed * 4.2) * 0.012 : 0),
        6,
        dt,
      );
      rig.rightBrow.position.y = rig.leftBrow.position.y;
      rig.leftBrow.rotation.z = THREE.MathUtils.damp(
        rig.leftBrow.rotation.z,
        browAngle,
        6,
        dt,
      );
      rig.rightBrow.rotation.z = THREE.MathUtils.damp(
        rig.rightBrow.rotation.z,
        -browAngle,
        6,
        dt,
      );

      // Mouth flips smoothly from warm smile to frown + speaks during live debate reply
      const targetFlip = moodNorm >= -0.05 ? Math.PI : 0;
      const talkOpen = isSpeaking
        ? 0.45 + Math.abs(Math.sin(this.elapsed * 13.5 + rig.phaseOffset)) * 0.88
        : 0.34;
      const targetScaleY = isSpeaking
        ? 0.42 + talkOpen * 0.62
        : 0.28 + Math.abs(moodNorm) * 0.85;
      const targetY = moodNorm >= -0.05 ? -0.14 : -0.28;
      rig.mouthPivot.position.y = THREE.MathUtils.damp(
        rig.mouthPivot.position.y,
        targetY,
        8,
        dt,
      );
      rig.mouthPivot.scale.y = THREE.MathUtils.damp(
        rig.mouthPivot.scale.y,
        targetScaleY,
        isSpeaking ? 16 : 6,
        dt,
      );
      rig.lowerLip.scale.y = THREE.MathUtils.damp(
        rig.lowerLip.scale.y,
        talkOpen,
        16,
        dt,
      );
      rig.lowerLip.position.y = THREE.MathUtils.damp(
        rig.lowerLip.position.y,
        isSpeaking ? -0.045 - talkOpen * 0.032 : -0.024,
        16,
        dt,
      );
      rig.mouthBar.rotation.z = THREE.MathUtils.damp(
        rig.mouthBar.rotation.z,
        targetFlip + Math.PI * 0.11,
        7,
        dt,
      );

      // Overhead niche lamp reacts to mood, speaking, hover & selection
      rig.lampMat.emissiveIntensity =
        0.35 +
        Math.max(0, moodNorm) * 0.25 +
        rig.hoverAmount * 0.55 +
        (isSpeaking ? 0.45 : 0) +
        rig.reactionFlare * 0.6;

      // Niche ring stance color & subtle halo glow on hover/selection/reaction flare
      rig.currentRingColor.lerp(
        isSelected ? COLOR_SELECTED : rig.targetRingColor,
        1 - Math.exp(-dt * 6),
      );
      rig.ringMat.color.copy(rig.currentRingColor);
      rig.ringMat.emissive.copy(rig.currentRingColor);
      rig.ringMat.emissiveIntensity =
        (this.snapshot.showVoteColors ? 0.55 : 0.18) +
        rig.hoverAmount * 0.55 +
        rig.reactionFlare * 0.72;

      rig.haloMat.color.copy(isSelected ? COLOR_SELECTED : rig.currentRingColor);
      rig.haloMat.opacity = Math.min(
        0.38,
        rig.hoverAmount * 0.24 + rig.reactionFlare * 0.18,
      );
    });
  }

  private updateDust(dt: number) {
    if (!this.dustPoints) return;
    const attr = this.dustPoints.geometry.attributes
      .position as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) + Math.sin(this.elapsed * 0.4 + i) * 0.16 * dt;
      if (y > 9.5) y = 0.8;
      if (y < 0.8) y = 9.5;
      attr.setY(i, y);
    }
    attr.needsUpdate = true;
    _v3b.set(0, 0, 0);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointerup', this.onPointerUp);

    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('webglcontextlost', this.onContextLost);

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material)
          ? obj.material
          : [obj.material];
        for (const m of mats) {
          if (m && 'map' in m && m.map instanceof THREE.Texture) {
            m.map.dispose();
          }
          m?.dispose();
        }
      }
    });

    this.pmrem.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}
