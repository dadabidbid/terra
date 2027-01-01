'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { generateWorld } from '@terra/core';
import { buildTerrainGeometry, getVerticalScale } from '@terra/renderer';
import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@terra/world-config';
import { AtmosphericClouds } from '@/components/viewport/AtmosphericClouds';
import { ProceduralForest } from '@/components/viewport/ProceduralForest';
import { ViewportErrorBoundary } from '@/components/viewport/ViewportErrorBoundary';

export type HeroMood = 'nocturne' | 'cerulean';

interface Hero3DSceneProps {
  mood: HeroMood;
  fallback?: React.ReactNode;
}

const HERO_WORLD_CONFIG: WorldConfig = {
  ...DEFAULT_WORLD_CONFIG,
  general: {
    seed: 'MONTFORT-TERRA-07',
    worldSize: 6400,
    resolution: 128,
  },
  landmass: {
    landform: 'mountain-spine',
    islandFrequency: 1.0,
    continentalness: 0.64,
    landmassScale: 1.08,
    coastlineComplexity: 0.56,
    edgeFalloff: 0.66,
    islandCount: 1,
  },
  terrain: {
    elevationScale: 2450,
    mountainIntensity: 0.86,
    roughness: 0.48,
    noiseFrequency: 1.45,
    noiseOctaves: 6,
    valleyIntensity: 0.44,
    smoothing: 0.2,
    erosion: {
      enabled: true,
      iterations: 18000,
      erosionStrength: 0.34,
      depositionStrength: 0.3,
      sedimentCapacity: 0.58,
      terrainHardness: 0.48,
    },
  },
  climate: {
    temperatureBaseline: 0.36,
    temperatureVariation: 0.28,
    moisture: 0.56,
    rainfall: 0.58,
    climateIntensity: 0.65,
  },
  water: {
    seaLevel: 0.35,
    lakeFrequency: 0.2,
    riverIntensity: 0.45,
  },
  rendering: {
    viewMode: 'biome',
    terrainMaterialStyle: 'natural',
    waterAppearance: 'deep-ocean',
    lighting: {
      sunAzimuth: 224,
      sunElevation: 17,
      sunIntensity: 1.35,
      ambientIntensity: 0.32,
    },
    visualQuality: 'high',
    vegetationEnabled: true,
    settlementsEnabled: false,
    cloudsEnabled: true,
    studioBackdrop: 'nocturne',
    weatherMode: 'clear',
    fogDensity: 0.42,
  },
};

const HERO_WATER_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const HERO_WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform vec3 uSunDir;

  varying vec3 vWorldPos;

  void main() {
    vec2 p = vWorldPos.xz * 1.1;
    float w1 = sin(p.x * 2.0 + uTime * 0.65) * cos(p.y * 1.6 - uTime * 0.5);
    float w2 = sin((p.x + p.y) * 2.9 - uTime * 0.8) * 0.45;
    vec3 normal = normalize(vec3((w1 + w2) * 0.032, 1.0, (w2 - w1) * 0.032));

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.3);
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 80.0) * 0.42;

    float dist = length(vWorldPos.xz);
    vec3 col = mix(uShallowColor, uDeepColor, smoothstep(2.5, 9.0, dist));
    col = mix(col, uSkyColor, fresnel * 0.55);
    col += vec3(0.96, 0.92, 0.78) * spec;

    float fog = smoothstep(8.5, 25.0, dist);
    gl_FragColor = vec4(mix(col, uFogColor, fog), mix(0.88 + fresnel * 0.1, 1.0, fog));
  }
`;

function HeroIslandWorld({ mood }: { mood: HeroMood }) {
  const { camera } = useThree();
  const pointerRef = useRef({ x: 0, y: 0 });
  const smoothPointerRef = useRef({ x: 0, y: 0 });
  const scrollProgressRef = useRef(0);

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  // Synthesize the signature deterministic hero island once
  const worldResult = useMemo(() => generateWorld(HERO_WORLD_CONFIG), []);
  const verticalScale = getVerticalScale(HERO_WORLD_CONFIG.terrain.elevationScale);
  const seaY = HERO_WORLD_CONFIG.water.seaLevel * verticalScale;

  const terrainGeometry = useMemo(
    () => buildTerrainGeometry(worldResult.data, HERO_WORLD_CONFIG),
    [worldResult]
  );

  useEffect(() => {
    return () => {
      terrainGeometry.dispose();
    };
  }, [terrainGeometry]);

  const theme = useMemo(
    () =>
      mood === 'cerulean'
        ? {
            bg: '#c3d4e5',
            sky: '#dde8f4',
            ground: '#7d6e65',
            sunColor: '#fbf5df',
            sunPos: [15, 11.5, 11] as [number, number, number],
            sunIntensity: 2.35,
            ambientIntensity: 0.95,
            waterDeep: '#204258',
            waterShallow: '#487d92',
            fogNear: 12.5,
            fogFar: 33,
          }
        : {
            bg: '#1c1311',
            sky: '#8fa9c4',
            ground: '#2b1d19',
            sunColor: '#f5c78f',
            sunPos: [-13, 6.2, -12] as [number, number, number],
            sunIntensity: 2.65,
            ambientIntensity: 0.45,
            waterDeep: '#101d28',
            waterShallow: '#254254',
            fogNear: 12.5,
            fogFar: 34,
          },
    [mood]
  );

  const waterMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: HERO_WATER_VERTEX,
        fragmentShader: HERO_WATER_FRAGMENT,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uDeepColor: { value: new THREE.Color(theme.waterDeep) },
          uShallowColor: { value: new THREE.Color(theme.waterShallow) },
          uSkyColor: { value: new THREE.Color(theme.sky) },
          uFogColor: { value: new THREE.Color(theme.bg) },
          uSunDir: { value: new THREE.Vector3(...theme.sunPos).normalize() },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    return () => {
      waterMaterial.dispose();
    };
  }, [waterMaterial]);

  useEffect(() => {
    waterMaterial.uniforms.uDeepColor?.value.set(theme.waterDeep);
    waterMaterial.uniforms.uShallowColor?.value.set(theme.waterShallow);
    waterMaterial.uniforms.uSkyColor?.value.set(theme.sky);
    waterMaterial.uniforms.uFogColor?.value.set(theme.bg);
    waterMaterial.uniforms.uSunDir?.value.set(...theme.sunPos).normalize();
  }, [waterMaterial, theme]);

  // Listen passively to pointer parallax & hero scroll glide
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerRef.current.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    const onScroll = () => {
      const h = Math.max(1, window.innerHeight);
      scrollProgressRef.current = Math.max(0, Math.min(1, window.scrollY / h));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useFrame(({ clock }) => {
    const t = prefersReducedMotion ? 0 : clock.getElapsedTime();
    if (waterMaterial.uniforms.uTime) {
      waterMaterial.uniforms.uTime.value = t;
    }

    smoothPointerRef.current.x += (pointerRef.current.x - smoothPointerRef.current.x) * 0.035;
    smoothPointerRef.current.y += (pointerRef.current.y - smoothPointerRef.current.y) * 0.035;

    const scroll = prefersReducedMotion ? 0 : scrollProgressRef.current;

    // Meditative slow orbital sweep + gentle scroll glide toward the mountain peak
    const baseAngle = 0.65 + t * 0.048 + smoothPointerRef.current.x * 0.16 + scroll * 0.35;
    const radius = 11.4 - scroll * 2.4;
    const height = 4.65 - smoothPointerRef.current.y * 0.55 + scroll * 2.1;

    camera.position.set(
      Math.cos(baseAngle) * radius,
      height,
      Math.sin(baseAngle) * radius
    );
    camera.lookAt(0, 1.35 + scroll * 0.25, 0);
  });

  return (
    <>
      <color attach="background" args={[theme.bg]} />
      <fog attach="fog" args={[theme.bg, theme.fogNear, theme.fogFar]} />

      <hemisphereLight args={[theme.sky, theme.ground, theme.ambientIntensity]} />
      <directionalLight
        position={theme.sunPos}
        intensity={theme.sunIntensity}
        color={theme.sunColor}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-bias={-0.0005}
      />
      {/* Cool cerulean alpine rim light */}
      <directionalLight
        position={[-theme.sunPos[0] * 0.7, 7, -theme.sunPos[2] * 0.7]}
        intensity={mood === 'nocturne' ? 0.68 : 0.4}
        color="#a5bcd6"
      />

      <mesh geometry={terrainGeometry} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.94} metalness={0.02} />
      </mesh>

      <ProceduralForest worldData={worldResult.data} config={HERO_WORLD_CONFIG} />

      <AtmosphericClouds
        seed={HERO_WORLD_CONFIG.general.seed}
        sunElevation={mood === 'nocturne' ? 14 : 38}
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, seaY, 0]} material={waterMaterial}>
        <planeGeometry args={[100, 100, 1, 1]} />
      </mesh>
    </>
  );
}

export function Hero3DScene({ mood }: Hero3DSceneProps) {
  return (
    <ViewportErrorBoundary>
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [9.1, 4.65, 6.9], fov: 36, near: 0.1, far: 100 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <HeroIslandWorld mood={mood} />
      </Canvas>
    </ViewportErrorBoundary>
  );
}
