'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { BIOME_IDS, applySculptBrush, type SculptOverrides, type SculptTool } from '@terra/core';
import {
  CAMERA_PRESETS,
  TERRAIN_WORLD_SPAN,
  buildTerrainGeometry,
  getVerticalScale,
  recolorTerrainGeometry,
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
  sculpt?: SculptSettings;
  sculptOverrides?: SculptOverrides | null;
  sculptRevision?: number;
  onProbe?: (probe: ViewportProbe | null) => void;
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
  uniform vec3 uSunDir;
  uniform float uOpacity;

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
    float depthMix = smoothstep(2.5, 9.0, distFromCenter);

    vec3 waterColor = mix(uShallowColor, uDeepColor, depthMix);
    waterColor = mix(waterColor, uSkyColor, fresnel * 0.52);
    waterColor += vec3(0.96, 0.94, 0.82) * spec;

    // Seamless infinite horizon mist dissolve — eliminates any hard square ocean edge!
    float horizonFog = smoothstep(9.5, 28.0, distFromCenter);
    vec3 finalColor = mix(waterColor, uFogColor, horizonFog);
    float finalAlpha = mix(uOpacity + fresnel * 0.1, 1.0, horizonFog);

    gl_FragColor = vec4(finalColor, min(1.0, finalAlpha));
  }
`;

function CameraRig({
  command,
  allowLeftRotate,
}: {
  command: { presetId: CameraPresetId; seq: number } | null;
  allowLeftRotate: boolean;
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
  };

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      enableRotate={allowLeftRotate}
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
  sculpt,
  sculptOverrides = null,
  sculptRevision = 0,
  onProbe,
  onSculptStrokeStart,
  onSculptStrokeStep,
  onSculptStrokeEnd,
}: TerrainSceneProps) {
  const verticalScale = getVerticalScale(config.terrain.elevationScale);
  const seaY = config.water.seaLevel * verticalScale;
  const isWireframe = config.rendering.viewMode === 'wireframe';
  const isSculptingMode = Boolean(sculpt?.enabled);

  const isDraggingSculptRef = useRef(false);
  const flattenTargetRef = useRef<number | undefined>(undefined);
  const [brushPos, setBrushPos] = useState<[number, number, number] | null>(null);

  const terrainGeometry = useMemo(() => {
    if (!worldData) return null;
    return buildTerrainGeometry(worldData, config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldData, config.terrain.elevationScale, sculptRevision]);

  useEffect(() => {
    return () => {
      terrainGeometry?.dispose();
    };
  }, [terrainGeometry]);

  useEffect(() => {
    if (!terrainGeometry || !worldData) return;
    recolorTerrainGeometry(terrainGeometry, worldData, config);
  }, [
    terrainGeometry,
    worldData,
    config,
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
    const golden = Math.max(0, Math.min(1, (26 - config.rendering.lighting.sunElevation) / 18));

    const sunColor = new THREE.Color('#fbf7e6').lerp(new THREE.Color('#f4c28a'), golden);
    const bgColor = new THREE.Color(theme.bg).lerp(new THREE.Color(theme.goldenBg), golden * 0.75);
    const skyFill = new THREE.Color(theme.skyFill).lerp(new THREE.Color('#d8b9aa'), golden * 0.35);

    return {
      sunHex: `#${sunColor.getHexString()}`,
      bgHex: `#${bgColor.getHexString()}`,
      skyHex: `#${skyFill.getHexString()}`,
      groundHex: theme.groundFill,
      ambientBoost: theme.ambientBoost,
      sunBoost: theme.sunBoost,
      fogNear: theme.fogNear,
      fogFar: theme.fogFar,
    };
  }, [config.rendering.studioBackdrop, config.rendering.lighting.sunElevation]);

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
        uSunDir: { value: new THREE.Vector3(...sunPosition).normalize() },
        uOpacity: { value: palette.opacity },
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
    waterMaterial.uniforms.uDeepColor?.value.set(palette.deep);
    waterMaterial.uniforms.uShallowColor?.value.set(palette.shallow);
    waterMaterial.uniforms.uSkyColor?.value.set(atmosphere.skyHex);
    waterMaterial.uniforms.uFogColor?.value.set(atmosphere.bgHex);
    if (waterMaterial.uniforms.uOpacity) {
      waterMaterial.uniforms.uOpacity.value = palette.opacity;
    }
    waterMaterial.uniforms.uSunDir?.value.set(...sunPosition).normalize();
  }, [waterMaterial, config.rendering.waterAppearance, atmosphere, sunPosition]);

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
      for (let i = 0; i < worldData.waterMask.length; i += 1) {
        if (worldData.waterMask[i] === 3) {
          worldData.biomeMap[i] = BIOME_IDS.INLAND_LAKE;
        } else if (sculptOverrides?.foliagePaint[i] === 1 && worldData.waterMask[i] === 0) {
          worldData.biomeMap[i] = BIOME_IDS.TEMPERATE_FOREST;
          worldData.moistureMap[i] = Math.max(worldData.moistureMap[i] ?? 0.5, 0.68);
        }
      }
    }

    if (sculpt.tool !== 'foliage' && sculpt.tool !== 'clear-foliage') {
      const posAttr = terrainGeometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const hm = worldData.heightmap;
      for (let i = 0; i < hm.length; i += 1) {
        arr[i * 3 + 1] = (hm[i] ?? 0) * verticalScale;
      }
      posAttr.needsUpdate = true;
      terrainGeometry.computeVertexNormals();
    }

    recolorTerrainGeometry(terrainGeometry, worldData, config);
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
          geometry={terrainGeometry}
          receiveShadow
          castShadow
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
        >
          <meshStandardMaterial
            vertexColors
            roughness={config.rendering.terrainMaterialStyle === 'mineral' ? 0.88 : 0.94}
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

      {/* High-Altitude Atmospheric Clouds */}
      {config.rendering.cloudsEnabled && !isWireframe && (
        <AtmosphericClouds
          seed={config.general.seed}
          sunElevation={config.rendering.lighting.sunElevation}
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

      <CameraRig command={cameraCommand} allowLeftRotate={!isSculptingMode} />
    </>
  );
}
