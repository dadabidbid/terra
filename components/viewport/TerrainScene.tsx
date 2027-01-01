'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  BIOME_IDS,
  applySculptBrush,
  type SculptOverrides,
  type SculptTool,
  type SettlementSite,
} from '@terra/core';
import {
  CAMERA_PRESETS,
  TERRAIN_WORLD_SPAN,
  buildShorelineHeightTexture,
  buildTerrainGeometry,
  buildTerrainSurfaceTextures,
  createTerrainMicroGrainTexture,
  getVerticalScale,
  raycastTerrainHeightmap,
  recolorTerrainGeometry,
  updateShorelineHeightTexture,
  updateTerrainSculptRegion,
  updateTerrainTextureRegion,
  type CameraPresetId,
} from '@terra/renderer';
import type {
  GeneratedWorldData,
  StudioBackdrop,
  WaterAppearance,
  WorldConfig,
} from '@terra/world-config';
import { AtmosphericClouds } from './AtmosphericClouds';
import { ProceduralForest } from './ProceduralForest';
import { ProceduralSettlements } from './ProceduralSettlements';
import { WeatherParticles } from './WeatherParticles';

export interface ViewportProbe {
  xMeters: number;
  zMeters: number;
  elevationMeters: number;
}

export interface SculptSettings {
  enabled: boolean;
  tool: SculptTool;
  radius: number;
  strength: number;
}

interface TerrainSceneProps {
  worldData: GeneratedWorldData | null;
  config: WorldConfig;
  cameraCommand: { presetId: CameraPresetId; seq: number } | null;
  settlements?: readonly SettlementSite[];
  turntable?: boolean;
  sculpt?: SculptSettings;
  sculptOverrides?: SculptOverrides | null;
  sculptRevision?: number;
  onProbe?: (probe: ViewportProbe | null) => void;
  onTurntableInterrupt?: () => void;
  onSculptStrokeStart?: () => void;
  onSculptStrokeStep?: () => void;
  onSculptStrokeEnd?: () => void;
}

const BRUSH_RING_COLORS: Record<SculptTool, string> = {
  raise: '#4d0e12',
  lower: '#a5bcd6',
  smooth: '#4a2e27',
  flatten: '#f5efc6',
  water: '#3b8fb3',
  foliage: '#467a4d',
  'clear-foliage': '#b8834d',
};

const BACKDROP_THEMES: Record<
  StudioBackdrop,
  {
    bg: string;
    goldenBg: string;
    skyFill: string;
    groundFill: string;
    ambientBoost: number;
    sunBoost: number;
    fogNear: number;
    fogFar: number;
  }
> = {
  cerulean: {
    bg: '#c7d6e6',
    goldenBg: '#d8cfc6',
    skyFill: '#dbe7f3',
    groundFill: '#7f6e66',
    ambientBoost: 0.62,
    sunBoost: 1.85,
    fogNear: 15,
    fogFar: 40,
  },
  parchment: {
    bg: '#ede5c8',
    goldenBg: '#e4d3b3',
    skyFill: '#faf6df',
    groundFill: '#8b7466',
    ambientBoost: 0.65,
    sunBoost: 1.8,
    fogNear: 15,
    fogFar: 40,
  },
  nocturne: {
    bg: '#1c1311',
    goldenBg: '#271413',
    skyFill: '#a5bcd6',
    groundFill: '#2b1d19',
    ambientBoost: 0.35,
    sunBoost: 1.72,
    fogNear: 16,
    fogFar: 42,
  },
};

const WATER_PALETTES: Record<
  WaterAppearance,
  { deep: string; shallow: string; sky: string; opacity: number }
> = {
  'deep-ocean': {
    deep: '#1a364a',
    shallow: '#3c6e82',
    sky: '#a5bcd6',
    opacity: 0.86,
  },
  'coastal-clear': {
    deep: '#244d61',
    shallow: '#5695a6',
    sky: '#d2e1ef',
    opacity: 0.78,
  },
  'dark-slate': {
    deep: '#182128',
    shallow: '#364652',
    sky: '#a5bcd6',
    opacity: 0.88,
  },
};

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSunDir;
  uniform float uOpacity;
  uniform float uFogStart;
  uniform float uFogEnd;
  uniform float uSeaLevel;
  uniform float uWorldSpan;
  uniform float uHasHeightMap;
  uniform sampler2D uHeightMap;

  varying vec3 vWorldPos;

  void main() {
    vec2 p = vWorldPos.xz * 1.15;
    float w1 = sin(p.x * 2.0 + uTime * 0.75) * cos(p.y * 1.7 - uTime * 0.6);
    float w2 = sin((p.x + p.y) * 3.1 - uTime * 0.95) * 0.45;
    float w3 = cos((p.x * 1.5 - p.y * 2.4) + uTime * 0.55) * 0.35;

    vec3 normal = normalize(vec3(
      (w1 + w2) * 0.038,
      1.0,
      (w2 - w3) * 0.038
    ));

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.2);

    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 72.0) * 0.48;

    float distFromCenter = length(vWorldPos.xz);

    // Sample true terrain bathymetry inside island footprint for coastal shallows & shoreline foam
    vec2 uv = (vWorldPos.xz / uWorldSpan) + 0.5;
    float inBounds =
      step(0.002, uv.x) * step(uv.x, 0.998) *
      step(0.002, uv.y) * step(uv.y, 0.998) *
      uHasHeightMap;

    float waterDepth = 1.0;
    if (inBounds > 0.5) {
      vec2 enc = texture2D(uHeightMap, uv).rg;
      float terrainH = (enc.r * 255.0 * 256.0 + enc.g * 255.0) / 65535.0;
      waterDepth = max(0.0, uSeaLevel - terrainH);
    }

    float radialDepth = smoothstep(2.5, 9.0, distFromCenter);
    float coastalDepth = smoothstep(0.004, 0.145, waterDepth);
    float depthMix = mix(radialDepth, coastalDepth, inBounds);

    vec3 waterColor = mix(uShallowColor, uDeepColor, depthMix);
    waterColor = mix(waterColor, uSkyColor, fresnel * 0.52);
    waterColor += vec3(0.96, 0.94, 0.82) * spec;

    // Delicate animated shoreline surf & coastal foam hugging beaches, bays, and islets
    float shoreZone = inBounds * (1.0 - smoothstep(0.001, 0.036, waterDepth));
    float waveNoise = (w1 + w2 * 0.7) * 0.5;
    float surfRipple = 0.5 + 0.5 * sin(waterDepth * 205.0 - uTime * 2.15 + waveNoise * 4.2);
    float innerRim = inBounds * (1.0 - smoothstep(0.0, 0.0085, waterDepth));
    float foamMask = clamp(innerRim * 0.68 + shoreZone * smoothstep(0.45, 0.92, surfRipple) * 0.42, 0.0, 0.78);

    // Fade foam gently as horizon mist rises so distant fog stays spotless
    float horizonFog = smoothstep(uFogStart, uFogEnd, distFromCenter);
    waterColor = mix(waterColor, uFoamColor, foamMask * (1.0 - horizonFog));

    // Soft shoreline alpha feathering prevents any harsh polygon seam at the beach edge
    float shoreAlpha = mix(1.0, smoothstep(0.0, 0.0045, waterDepth), inBounds);
    float baseAlpha = mix(uOpacity + fresnel * 0.1, 0.95, foamMask * 0.65) * shoreAlpha;

    vec3 finalColor = mix(waterColor, uFogColor, horizonFog);
    float finalAlpha = mix(baseAlpha, 1.0, horizonFog);

    gl_FragColor = vec4(finalColor, min(1.0, finalAlpha));
  }
`;

function CameraRig({
  command,
  allowLeftRotate,
  turntable,
  prefersReducedMotion,
  onTurntableInterrupt,
}: {
  command: { presetId: CameraPresetId; seq: number } | null;
  allowLeftRotate: boolean;
  turntable: boolean;
  prefersReducedMotion: boolean;
  onTurntableInterrupt?: () => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const goalPosRef = useRef<THREE.Vector3 | null>(null);
  const goalTargetRef = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    if (!command) return;
    const preset = CAMERA_PRESETS.find((p) => p.id === command.presetId);
    if (!preset) return;
    goalPosRef.current = new THREE.Vector3(...preset.position);
    goalTargetRef.current = new THREE.Vector3(...preset.target);
  }, [command]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls || !goalPosRef.current || !goalTargetRef.current) return;

    const step = 1 - Math.exp(-delta * 6.5);
    camera.position.lerp(goalPosRef.current, step);
    controls.target.lerp(goalTargetRef.current, step);
    controls.update();

    if (
      camera.position.distanceTo(goalPosRef.current) < 0.03 &&
      controls.target.distanceTo(goalTargetRef.current) < 0.03
    ) {
      camera.position.copy(goalPosRef.current);
      controls.target.copy(goalTargetRef.current);
      controls.update();
      goalPosRef.current = null;
      goalTargetRef.current = null;
    }
  });

  const handleUserStart = () => {
    goalPosRef.current = null;
    goalTargetRef.current = null;
    if (turntable) {
      onTurntableInterrupt?.();
    }
  };

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      enableRotate={allowLeftRotate}
      autoRotate={turntable && allowLeftRotate && !prefersReducedMotion}
      autoRotateSpeed={0.75}
      minDistance={3.4}
      maxDistance={23}
      maxPolarAngle={Math.PI * 0.475}
      minPolarAngle={0.06}
      target={[0, 0.75, 0]}
      onStart={handleUserStart}
    />
  );
}

export function TerrainScene({
  worldData,
  config,
  cameraCommand,
  settlements = [],
  turntable = false,
  sculpt,
  sculptOverrides = null,
  sculptRevision = 0,
  onProbe,
  onTurntableInterrupt,
  onSculptStrokeStart,
  onSculptStrokeStep,
  onSculptStrokeEnd,
}: TerrainSceneProps) {
  const verticalScale = getVerticalScale(config.terrain.elevationScale);
  const seaY = config.water.seaLevel * verticalScale;
  const isWireframe = config.rendering.viewMode === 'wireframe';
  const isSculptingMode = Boolean(sculpt?.enabled);

  const terrainMeshRef = useRef<THREE.Mesh | null>(null);
  const isDraggingSculptRef = useRef(false);
  const flattenTargetRef = useRef<number | undefined>(undefined);
  const [brushPos, setBrushPos] = useState<[number, number, number] | null>(null);

  // Decouple high-res simulation (512²/1024²) into a fast GPU mesh + full-res 1:1 DataTextures
  const useHighResTextures = Boolean(worldData && worldData.resolution >= 512);
  const maxMeshResolution =
    config.rendering.visualQuality === 'low'
      ? 224
      : config.rendering.visualQuality === 'medium'
        ? 300
        : 368;

  const terrainGeometry = useMemo(() => {
    if (!worldData) return null;
    return buildTerrainGeometry(
      worldData,
      config,
      useHighResTextures ? maxMeshResolution : undefined
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldData, config.terrain.elevationScale, maxMeshResolution, useHighResTextures, sculptRevision]);

  const terrainTextures = useMemo(() => {
    if (!worldData || !useHighResTextures) return null;
    return buildTerrainSurfaceTextures(worldData, config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldData, config.terrain.elevationScale, useHighResTextures, sculptRevision]);

  const shorelineHeightMap = useMemo(() => {
    if (!worldData) return null;
    return buildShorelineHeightTexture(worldData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldData, sculptRevision]);

  const microGrainMap = useMemo(() => createTerrainMicroGrainTexture(), []);

  useEffect(() => {
    return () => {
      terrainGeometry?.dispose();
    };
  }, [terrainGeometry]);

  useEffect(() => {
    return () => {
      terrainTextures?.dispose();
    };
  }, [terrainTextures]);

  useEffect(() => {
    return () => {
      shorelineHeightMap?.dispose();
    };
  }, [shorelineHeightMap]);

  useEffect(() => {
    return () => {
      microGrainMap.dispose();
    };
  }, [microGrainMap]);

  // Override Three.js brute-force triangle raycaster with O(steps) analytical heightmap raymarcher
  useEffect(() => {
    const mesh = terrainMeshRef.current;
    if (!mesh || !worldData) return;
    mesh.raycast = (raycaster, intersects) => {
      raycastTerrainHeightmap(
        mesh,
        raycaster,
        intersects,
        worldData.heightmap,
        worldData.resolution,
        verticalScale
      );
    };
  }, [worldData, verticalScale, terrainGeometry]);

  const lastColorKeyRef = useRef<string>('');

  useEffect(() => {
    if (!terrainGeometry || !worldData) return;
    const colorKey = `${terrainGeometry.uuid}|${config.rendering.viewMode}|${config.rendering.terrainMaterialStyle}|${config.water.seaLevel}`;
    if (lastColorKeyRef.current === colorKey) return;
    // Skip redundant immediate recolor right after buildTerrainGeometry + buildTerrainSurfaceTextures
    const isFreshGeom = !lastColorKeyRef.current.startsWith(`${terrainGeometry.uuid}|`);
    lastColorKeyRef.current = colorKey;
    if (isFreshGeom) return;

    recolorTerrainGeometry(terrainGeometry, worldData, config);
    if (terrainTextures) {
      updateTerrainTextureRegion(
        terrainTextures,
        worldData,
        config,
        0,
        0,
        worldData.resolution - 1,
        worldData.resolution - 1,
        false
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    terrainGeometry,
    terrainTextures,
    worldData,
    config.rendering.viewMode,
    config.rendering.terrainMaterialStyle,
    config.water.seaLevel,
  ]);

  useEffect(() => {
    if (!isSculptingMode) {
      isDraggingSculptRef.current = false;
      setBrushPos(null);
      return;
    }
    const handleGlobalUp = () => {
      if (isDraggingSculptRef.current) {
        isDraggingSculptRef.current = false;
        flattenTargetRef.current = undefined;
        onSculptStrokeEnd?.();
      }
    };
    window.addEventListener('pointerup', handleGlobalUp);
    return () => window.removeEventListener('pointerup', handleGlobalUp);
  }, [isSculptingMode, onSculptStrokeEnd]);

  const sunPosition = useMemo<[number, number, number]>(() => {
    const azRad = (config.rendering.lighting.sunAzimuth * Math.PI) / 180;
    const elRad = (config.rendering.lighting.sunElevation * Math.PI) / 180;
    const radius = 18;
    const horizontal = Math.cos(elRad) * radius;
    return [
      Math.cos(azRad) * horizontal,
      Math.sin(elRad) * radius,
      Math.sin(azRad) * horizontal,
    ];
  }, [config.rendering.lighting.sunAzimuth, config.rendering.lighting.sunElevation]);

  const atmosphere = useMemo(() => {
    const backdropKey = config.rendering.studioBackdrop ?? 'cerulean';
    const theme = BACKDROP_THEMES[backdropKey];
    const weather = config.rendering.weatherMode ?? 'clear';
    const density = Math.max(0, Math.min(1, config.rendering.fogDensity ?? 0.42));
    const golden = Math.max(0, Math.min(1, (26 - config.rendering.lighting.sunElevation) / 18));

    const sunColor = new THREE.Color('#fbf7e6').lerp(new THREE.Color('#f4c28a'), golden);
    const bgColor = new THREE.Color(theme.bg).lerp(new THREE.Color(theme.goldenBg), golden * 0.75);
    const skyFill = new THREE.Color(theme.skyFill).lerp(new THREE.Color('#d8b9aa'), golden * 0.35);

    // Subtle overcast atmospheric grading for rain & alpine snow
    let sunWeatherMult = 1.0;
    let ambientWeatherAdd = 0.0;
    let effectiveDensity = density;

    if (weather === 'rain') {
      bgColor.lerp(new THREE.Color(backdropKey === 'nocturne' ? '#161b20' : '#9eb0be'), 0.28);
      skyFill.lerp(new THREE.Color('#9fb3c4'), 0.35);
      sunWeatherMult = 0.76;
      ambientWeatherAdd = 0.08;
      effectiveDensity = Math.min(1, density + 0.12);
    } else if (weather === 'snow') {
      bgColor.lerp(new THREE.Color(backdropKey === 'nocturne' ? '#1c2128' : '#dde4ea'), 0.22);
      skyFill.lerp(new THREE.Color('#e6eef5'), 0.25);
      sunWeatherMult = 0.88;
      ambientWeatherAdd = 0.06;
      effectiveDensity = Math.min(1, density + 0.06);
    }

    // Smooth non-linear curve mapping fogDensity [0..1] to crystal clear (0) -> thick mountain mist (1)
    const fogCurve = Math.pow(1 - effectiveDensity, 1.45);
    const fogNear = 5.4 + fogCurve * 26.0;
    const fogFar = 16.5 + fogCurve * 78.0;
    const waterFogStart = 4.2 + fogCurve * 16.5;
    const waterFogEnd = 13.5 + fogCurve * 38.5;

    return {
      sunHex: `#${sunColor.getHexString()}`,
      bgHex: `#${bgColor.getHexString()}`,
      skyHex: `#${skyFill.getHexString()}`,
      groundHex: theme.groundFill,
      ambientBoost: theme.ambientBoost + ambientWeatherAdd,
      sunBoost: theme.sunBoost * sunWeatherMult,
      fogNear,
      fogFar,
      waterFogStart,
      waterFogEnd,
    };
  }, [
    config.rendering.studioBackdrop,
    config.rendering.lighting.sunElevation,
    config.rendering.weatherMode,
    config.rendering.fogDensity,
  ]);

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const waterMaterial = useMemo(() => {
    const palette = WATER_PALETTES[config.rendering.waterAppearance];
    return new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uDeepColor: { value: new THREE.Color(palette.deep) },
        uShallowColor: { value: new THREE.Color(palette.shallow) },
        uSkyColor: { value: new THREE.Color(atmosphere.skyHex) },
        uFogColor: { value: new THREE.Color(atmosphere.bgHex) },
        uFoamColor: { value: new THREE.Color('#f4f1e4') },
        uSunDir: { value: new THREE.Vector3(...sunPosition).normalize() },
        uOpacity: { value: palette.opacity },
        uFogStart: { value: atmosphere.waterFogStart },
        uFogEnd: { value: atmosphere.waterFogEnd },
        uSeaLevel: { value: config.water.seaLevel },
        uWorldSpan: { value: TERRAIN_WORLD_SPAN },
        uHasHeightMap: { value: 0 },
        uHeightMap: { value: null },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      waterMaterial.dispose();
    };
  }, [waterMaterial]);

  useEffect(() => {
    const palette = WATER_PALETTES[config.rendering.waterAppearance];
    const isNocturne = (config.rendering.studioBackdrop ?? 'cerulean') === 'nocturne';
    waterMaterial.uniforms.uDeepColor?.value.set(palette.deep);
    waterMaterial.uniforms.uShallowColor?.value.set(palette.shallow);
    waterMaterial.uniforms.uSkyColor?.value.set(atmosphere.skyHex);
    waterMaterial.uniforms.uFogColor?.value.set(atmosphere.bgHex);
    waterMaterial.uniforms.uFoamColor?.value.set(isNocturne ? '#b8cde0' : '#f4f1e4');
    if (waterMaterial.uniforms.uOpacity) {
      waterMaterial.uniforms.uOpacity.value = palette.opacity;
    }
    if (waterMaterial.uniforms.uFogStart) {
      waterMaterial.uniforms.uFogStart.value = atmosphere.waterFogStart;
    }
    if (waterMaterial.uniforms.uFogEnd) {
      waterMaterial.uniforms.uFogEnd.value = atmosphere.waterFogEnd;
    }
    if (waterMaterial.uniforms.uSeaLevel) {
      waterMaterial.uniforms.uSeaLevel.value = config.water.seaLevel;
    }
    if (waterMaterial.uniforms.uHeightMap) {
      waterMaterial.uniforms.uHeightMap.value = shorelineHeightMap;
    }
    if (waterMaterial.uniforms.uHasHeightMap) {
      waterMaterial.uniforms.uHasHeightMap.value = shorelineHeightMap ? 1 : 0;
    }
    waterMaterial.uniforms.uSunDir?.value.set(...sunPosition).normalize();
  }, [
    waterMaterial,
    config.rendering.waterAppearance,
    config.rendering.studioBackdrop,
    config.water.seaLevel,
    shorelineHeightMap,
    atmosphere,
    sunPosition,
  ]);

  useFrame(({ clock }) => {
    if (prefersReducedMotion) return;
    if (waterMaterial.uniforms.uTime) {
      waterMaterial.uniforms.uTime.value = clock.getElapsedTime();
    }
  });

  const applyLiveSculptAtPoint = (pt: THREE.Vector3) => {
    if (!sculpt?.enabled || !worldData || !terrainGeometry) return;

    const halfSpan = TERRAIN_WORLD_SPAN * 0.5;
    const u = Math.max(0, Math.min(1, (pt.x + halfSpan) / TERRAIN_WORLD_SPAN));
    const v = Math.max(0, Math.min(1, (pt.z + halfSpan) / TERRAIN_WORLD_SPAN));

    const modified = applySculptBrush(
      worldData.heightmap,
      worldData.resolution,
      {
        tool: sculpt.tool,
        u,
        v,
        radius: sculpt.radius,
        strength: sculpt.strength,
        targetElevation: flattenTargetRef.current,
        seaLevel: config.water.seaLevel,
      },
      worldData.waterMask,
      sculptOverrides ?? undefined
    );

    if (!modified) return;

    if (sculpt.tool === 'water' || sculpt.tool === 'foliage' || sculpt.tool === 'clear-foliage') {
      const res = worldData.resolution;
      const rCells = Math.ceil((sculpt.radius + 0.01) * res);
      const cx = Math.round(u * (res - 1));
      const cy = Math.round(v * (res - 1));
      const minX = Math.max(0, cx - rCells);
      const maxX = Math.min(res - 1, cx + rCells);
      const minY = Math.max(0, cy - rCells);
      const maxY = Math.min(res - 1, cy + rCells);

      for (let gy = minY; gy <= maxY; gy += 1) {
        const row = gy * res;
        for (let gx = minX; gx <= maxX; gx += 1) {
          const i = row + gx;
          if (worldData.waterMask[i] === 3) {
            worldData.biomeMap[i] = BIOME_IDS.INLAND_LAKE;
          } else if (sculptOverrides?.foliagePaint[i] === 1 && worldData.waterMask[i] === 0) {
            worldData.biomeMap[i] = BIOME_IDS.TEMPERATE_FOREST;
            worldData.moistureMap[i] = Math.max(worldData.moistureMap[i] ?? 0.5, 0.68);
          }
        }
      }
    }

    const heightModified = sculpt.tool !== 'foliage' && sculpt.tool !== 'clear-foliage';
    updateTerrainSculptRegion(
      terrainGeometry,
      terrainTextures,
      worldData,
      config,
      u,
      v,
      sculpt.radius,
      heightModified
    );
    if (heightModified && shorelineHeightMap) {
      updateShorelineHeightTexture(shorelineHeightMap, worldData);
    }

    if (sculpt.tool === 'foliage' || sculpt.tool === 'clear-foliage') {
      onSculptStrokeStep?.();
    }
  };

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (!isSculptingMode || event.button !== 0 || !worldData) return;
    event.stopPropagation();
    onSculptStrokeStart?.();
    isDraggingSculptRef.current = true;
    const halfSpan = TERRAIN_WORLD_SPAN * 0.5;
    const u = Math.max(0, Math.min(1, (event.point.x + halfSpan) / TERRAIN_WORLD_SPAN));
    const v = Math.max(0, Math.min(1, (event.point.z + halfSpan) / TERRAIN_WORLD_SPAN));
    const gx = Math.round(u * (worldData.resolution - 1));
    const gy = Math.round(v * (worldData.resolution - 1));
    flattenTargetRef.current = worldData.heightmap[gy * worldData.resolution + gx] ?? 0.5;
    applyLiveSculptAtPoint(event.point);
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const pt = event.point;

    if (isSculptingMode) {
      setBrushPos([pt.x, pt.y + 0.05, pt.z]);
      if (isDraggingSculptRef.current) {
        applyLiveSculptAtPoint(pt);
      }
    }

    if (onProbe) {
      const normElev = pt.y / verticalScale;
      const metersAboveSea = (normElev - config.water.seaLevel) * config.terrain.elevationScale;
      const scaleToMeters = config.general.worldSize / TERRAIN_WORLD_SPAN;
      onProbe({
        xMeters: Math.round(pt.x * scaleToMeters),
        zMeters: Math.round(pt.z * scaleToMeters),
        elevationMeters: Math.round(metersAboveSea),
      });
    }
  };

  const handlePointerOut = () => {
    onProbe?.(null);
    if (!isDraggingSculptRef.current) {
      setBrushPos(null);
    }
  };

  const brushWorldRadius = (sculpt?.radius ?? 0.08) * TERRAIN_WORLD_SPAN;

  return (
    <>
      <color attach="background" args={[atmosphere.bgHex]} />
      <fog attach="fog" args={[atmosphere.bgHex, atmosphere.fogNear, atmosphere.fogFar]} />

      {/* Atmospheric Editorial Lighting */}
      <hemisphereLight
        args={[
          atmosphere.skyHex,
          atmosphere.groundHex,
          config.rendering.lighting.ambientIntensity + atmosphere.ambientBoost,
        ]}
      />
      <ambientLight intensity={config.rendering.lighting.ambientIntensity * 0.4} color={atmosphere.sunHex} />
      <directionalLight
        position={sunPosition}
        intensity={config.rendering.lighting.sunIntensity * atmosphere.sunBoost}
        color={atmosphere.sunHex}
        castShadow={config.rendering.visualQuality !== 'low'}
        shadow-mapSize-width={config.rendering.visualQuality === 'high' ? 2048 : 1024}
        shadow-mapSize-height={config.rendering.visualQuality === 'high' ? 2048 : 1024}
        shadow-camera-near={1}
        shadow-camera-far={44}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-bias={-0.0005}
      />
      <directionalLight
        position={[-sunPosition[0] * 0.6, 6, -sunPosition[2] * 0.6]}
        intensity={0.42}
        color={atmosphere.skyHex}
      />

      {/* Procedural Terrain Mesh */}
      {terrainGeometry && (
        <mesh
          ref={terrainMeshRef}
          geometry={terrainGeometry}
          receiveShadow
          castShadow
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
        >
          <meshStandardMaterial
            key={useHighResTextures && !isWireframe ? 'highres-tex' : 'vertex-color'}
            vertexColors={!useHighResTextures || isWireframe}
            map={useHighResTextures && !isWireframe ? (terrainTextures?.colorMap ?? null) : null}
            normalMap={
              useHighResTextures && !isWireframe ? (terrainTextures?.normalMap ?? null) : null
            }
            normalMapType={THREE.ObjectSpaceNormalMap}
            roughnessMap={!isWireframe ? microGrainMap : null}
            roughness={config.rendering.terrainMaterialStyle === 'mineral' ? 0.96 : 1.0}
            metalness={config.rendering.terrainMaterialStyle === 'mineral' ? 0.06 : 0.02}
            wireframe={isWireframe}
            flatShading={false}
          />
        </mesh>
      )}

      {/* Live 3D Sculpt Brush Ring Cursor */}
      {isSculptingMode && brushPos && sculpt && (
        <mesh position={brushPos} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[brushWorldRadius * 0.9, brushWorldRadius, 40]} />
          <meshBasicMaterial
            color={BRUSH_RING_COLORS[sculpt.tool]}
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>
      )}

      {/* GPU-Instanced Procedural Forests */}
      {worldData &&
        config.rendering.vegetationEnabled &&
        config.rendering.viewMode === 'biome' &&
        config.rendering.terrainMaterialStyle !== 'cartographic' && (
          <ProceduralForest
            worldData={worldData}
            config={config}
            foliagePaint={sculptOverrides?.foliagePaint ?? null}
            sculptRevision={sculptRevision}
          />
        )}

      {/* GPU-Instanced Procedural Settlements & Landmarks */}
      {worldData &&
        config.rendering.settlementsEnabled &&
        settlements.length > 0 &&
        config.rendering.viewMode === 'biome' &&
        config.rendering.terrainMaterialStyle !== 'cartographic' && (
          <ProceduralSettlements sites={settlements} config={config} />
        )}

      {/* High-Altitude Atmospheric Clouds */}
      {config.rendering.cloudsEnabled && !isWireframe && (
        <AtmosphericClouds
          seed={config.general.seed}
          sunElevation={config.rendering.lighting.sunElevation}
        />
      )}

      {/* Dynamic Weather Precipitation (Rain Streaks & Drifting Snowfall) */}
      {!isWireframe && (config.rendering.weatherMode ?? 'clear') !== 'clear' && (
        <WeatherParticles
          mode={config.rendering.weatherMode ?? 'clear'}
          backdrop={config.rendering.studioBackdrop ?? 'cerulean'}
          seed={config.general.seed}
        />
      )}

      {/* Seamless Endless Ocean Surface dissolving smoothly into horizon mist */}
      {!isWireframe && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, seaY, 0]}
          material={waterMaterial}
        >
          <planeGeometry args={[110, 110, 1, 1]} />
        </mesh>
      )}

      <CameraRig
        command={cameraCommand}
        allowLeftRotate={!isSculptingMode}
        turntable={turntable}
        prefersReducedMotion={prefersReducedMotion}
        onTurntableInterrupt={onTurntableInterrupt}
      />
    </>
  );
}
