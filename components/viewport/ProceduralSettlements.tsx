'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { SettlementSite } from '@terra/core';
import { TERRAIN_WORLD_SPAN, getVerticalScale } from '@terra/renderer';
import type { WorldConfig } from '@terra/world-config';

interface ProceduralSettlementsProps {
  sites: readonly SettlementSite[];
  config: WorldConfig;
}

const MAX_WALLS = 128;
const MAX_ROOFS = 128;
const MAX_TOWERS = 32;
const MAX_PIERS = 16;
const MAX_BEACONS = 48;

/**
 * GPU-instanced miniature architectural renderer for deterministic coastal harbors,
 * river-valley villages, and highland watchtowers.
 */
export function ProceduralSettlements({ sites, config }: ProceduralSettlementsProps) {
  const wallsRef = useRef<THREE.InstancedMesh | null>(null);
  const roofsRef = useRef<THREE.InstancedMesh | null>(null);
  const towersRef = useRef<THREE.InstancedMesh | null>(null);
  const piersRef = useRef<THREE.InstancedMesh | null>(null);
  const beaconsRef = useRef<THREE.InstancedMesh | null>(null);

  const isNocturne = (config.rendering.studioBackdrop ?? 'cerulean') === 'nocturne';
  const isMineral = config.rendering.terrainMaterialStyle === 'mineral';

  const geometries = useMemo(() => {
    const wall = new THREE.BoxGeometry(1, 1, 1);
    wall.translate(0, 0.5, 0);

    const roof = new THREE.ConeGeometry(0.76, 1, 4);
    roof.rotateY(Math.PI * 0.25);
    roof.translate(0, 0.5, 0);

    const tower = new THREE.CylinderGeometry(0.36, 0.52, 1, 10);
    tower.translate(0, 0.5, 0);

    const pier = new THREE.BoxGeometry(1, 1, 1);
    pier.translate(0, 0.5, 0);

    const beacon = new THREE.SphereGeometry(0.024, 8, 8);

    return { wall, roof, tower, pier, beacon };
  }, []);

  const materials = useMemo(() => {
    const wall = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0.02,
    });
    const roof = new THREE.MeshStandardMaterial({
      roughness: 0.85,
      metalness: 0.04,
    });
    const tower = new THREE.MeshStandardMaterial({
      roughness: 0.88,
      metalness: 0.04,
    });
    const pier = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4a2e27'),
      roughness: 0.95,
      metalness: 0.0,
    });
    const beacon = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isNocturne ? '#ffe29a' : '#f5efc6'),
    });

    return { wall, roof, tower, pier, beacon };
  }, [isNocturne]);

  useEffect(() => {
    return () => {
      geometries.wall.dispose();
      geometries.roof.dispose();
      geometries.tower.dispose();
      geometries.pier.dispose();
      geometries.beacon.dispose();
    };
  }, [geometries]);

  useEffect(() => {
    return () => {
      materials.wall.dispose();
      materials.roof.dispose();
      materials.tower.dispose();
      materials.pier.dispose();
      materials.beacon.dispose();
    };
  }, [materials]);

  const instances = useMemo(() => {
    const verticalScale = getVerticalScale(config.terrain.elevationScale);
    const seaY = config.water.seaLevel * verticalScale;
    const halfSpan = TERRAIN_WORLD_SPAN * 0.5;

    const wallItems: {
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rotY: number;
      color: number;
    }[] = [];

    const roofItems: {
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rotY: number;
      color: number;
    }[] = [];

    const towerItems: {
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      color: number;
    }[] = [];

    const pierItems: {
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rotY: number;
    }[] = [];

    const beaconItems: { x: number; y: number; z: number; scale: number }[] = [];

    const wallPalette = isMineral
      ? [0xd8cdb8, 0xc9bca4, 0xbfb097]
      : [0xefe8d0, 0xe5d9bc, 0xd8c9a8];
    const roofPalette = isMineral
      ? [0x4d0e12, 0x5c2320, 0x4a2e27]
      : [0x6e2420, 0x7d3629, 0x59201d, 0x614438];

    let colorIdx = 0;

    for (const site of sites) {
      for (const b of site.buildings) {
        const wx = b.u * TERRAIN_WORLD_SPAN - halfSpan;
        const wz = (b.v - 0.5) * TERRAIN_WORLD_SPAN;
        const wy = b.elevation * verticalScale;
        colorIdx += 1;

        if (b.kind === 'house' || b.kind === 'hall') {
          if (wallItems.length >= MAX_WALLS) continue;
          const sink = 0.028;
          const wallHeight = b.height + sink;
          const roofHeight = b.kind === 'hall' ? b.height * 0.68 : b.height * 0.62;

          wallItems.push({
            x: wx,
            y: wy - sink,
            z: wz,
            sx: b.width,
            sy: wallHeight,
            sz: b.depth,
            rotY: b.rotY,
            color: wallPalette[colorIdx % wallPalette.length] ?? 0xefe8d0,
          });

          if (roofItems.length < MAX_ROOFS) {
            roofItems.push({
              x: wx,
              y: wy + b.height - 0.004,
              z: wz,
              sx: b.width * 1.12,
              sy: roofHeight,
              sz: b.depth * 1.12,
              rotY: b.rotY,
              color:
                b.kind === 'hall'
                  ? 0x4d0e12
                  : (roofPalette[colorIdx % roofPalette.length] ?? 0x6e2420),
            });
          }

          if (b.kind === 'hall' && beaconItems.length < MAX_BEACONS) {
            beaconItems.push({
              x: wx,
              y: wy + b.height + roofHeight + 0.012,
              z: wz,
              scale: isNocturne ? 1.05 : 0.72,
            });
          }
        } else if (b.kind === 'lighthouse') {
          if (towerItems.length >= MAX_TOWERS) continue;
          const sink = 0.035;
          const totalH = b.height + sink;
          towerItems.push({
            x: wx,
            y: wy - sink,
            z: wz,
            sx: b.width,
            sy: totalH,
            sz: b.depth,
            color: 0xf5efc6,
          });

          if (roofItems.length < MAX_ROOFS) {
            roofItems.push({
              x: wx,
              y: wy + b.height + 0.015,
              z: wz,
              sx: b.width * 0.78,
              sy: b.height * 0.24,
              sz: b.depth * 0.78,
              rotY: 0,
              color: 0x4d0e12,
            });
          }

          if (beaconItems.length < MAX_BEACONS) {
            beaconItems.push({
              x: wx,
              y: wy + b.height + 0.012,
              z: wz,
              scale: isNocturne ? 1.45 : 1.0,
            });
          }
        } else if (b.kind === 'tower') {
          // Square weathered-stone highland keep (distinct silhouette from coastal lighthouse)
          if (wallItems.length >= MAX_WALLS) continue;
          const sink = 0.035;
          const keepH = b.height * 0.78;
          wallItems.push({
            x: wx,
            y: wy - sink,
            z: wz,
            sx: b.width * 1.12,
            sy: keepH + sink,
            sz: b.depth * 1.12,
            rotY: b.rotY,
            color: 0xa89f92,
          });

          if (roofItems.length < MAX_ROOFS) {
            roofItems.push({
              x: wx,
              y: wy + keepH - 0.004,
              z: wz,
              sx: b.width * 1.24,
              sy: keepH * 0.34,
              sz: b.depth * 1.24,
              rotY: b.rotY,
              color: 0x4a2e27,
            });
          }

          if (beaconItems.length < MAX_BEACONS) {
            beaconItems.push({
              x: wx,
              y: wy + keepH + keepH * 0.34 + 0.012,
              z: wz,
              scale: isNocturne ? 1.1 : 0.75,
            });
          }
        } else if (b.kind === 'pier') {
          if (pierItems.length >= MAX_PIERS) continue;
          pierItems.push({
            x: wx,
            y: seaY + 0.012,
            z: wz,
            sx: b.width,
            sy: b.height,
            sz: b.depth,
            rotY: b.rotY,
          });
        }
      }
    }

    return { wallItems, roofItems, towerItems, pierItems, beaconItems };
  }, [sites, config.terrain.elevationScale, config.water.seaLevel, isMineral, isNocturne]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (wallsRef.current) {
      const mesh = wallsRef.current;
      instances.wallItems.forEach((item, i) => {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, item.rotY, 0);
        dummy.scale.set(item.sx, item.sy, item.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setHex(item.color);
        mesh.setColorAt(i, color);
      });
      mesh.count = instances.wallItems.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (roofsRef.current) {
      const mesh = roofsRef.current;
      instances.roofItems.forEach((item, i) => {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, item.rotY, 0);
        dummy.scale.set(item.sx, item.sy, item.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setHex(item.color);
        mesh.setColorAt(i, color);
      });
      mesh.count = instances.roofItems.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (towersRef.current) {
      const mesh = towersRef.current;
      instances.towerItems.forEach((item, i) => {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(item.sx, item.sy, item.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setHex(item.color);
        mesh.setColorAt(i, color);
      });
      mesh.count = instances.towerItems.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (piersRef.current) {
      const mesh = piersRef.current;
      instances.pierItems.forEach((item, i) => {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, item.rotY, 0);
        dummy.scale.set(item.sx, item.sy, item.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.count = instances.pierItems.length;
      mesh.instanceMatrix.needsUpdate = true;
    }

    if (beaconsRef.current) {
      const mesh = beaconsRef.current;
      instances.beaconItems.forEach((item, i) => {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(item.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.count = instances.beaconItems.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }, [instances]);

  if (sites.length === 0) return null;

  return (
    <group>
      <instancedMesh
        ref={wallsRef}
        args={[geometries.wall, materials.wall, MAX_WALLS]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={roofsRef}
        args={[geometries.roof, materials.roof, MAX_ROOFS]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={towersRef}
        args={[geometries.tower, materials.tower, MAX_TOWERS]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={piersRef}
        args={[geometries.pier, materials.pier, MAX_PIERS]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={beaconsRef}
        args={[geometries.beacon, materials.beacon, MAX_BEACONS]}
        frustumCulled={false}
      />
    </group>
  );
}
