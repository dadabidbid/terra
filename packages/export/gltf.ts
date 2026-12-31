import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  TERRAIN_WORLD_SPAN,
  buildTerrainGeometry,
  getVerticalScale,
} from '@terra/renderer';
import type { GeneratedWorldData, WorldConfig } from '@terra/world-config';
import { sanitizeFilename, triggerBlobDownload } from './exporters';

/**
 * Exports the generated 3D terrain mesh (with vertex colors) and ocean surface
 * as a standard binary GLTF (.glb) scene ready for Blender, Unreal, Unity, or Godot.
 */
export async function exportTerrainGlb(
  data: GeneratedWorldData,
  config: WorldConfig,
  worldName: string
): Promise<void> {
  const scene = new THREE.Scene();
  scene.name = sanitizeFilename(worldName);

  const terrainGeo = buildTerrainGeometry(data, config);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'TerraTerrain';
  scene.add(terrainMesh);

  const seaY = config.water.seaLevel * getVerticalScale(config.terrain.elevationScale);
  const waterGeo = new THREE.PlaneGeometry(TERRAIN_WORLD_SPAN, TERRAIN_WORLD_SPAN);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1d4459'),
    transparent: true,
    opacity: 0.82,
    roughness: 0.18,
    metalness: 0.1,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = seaY;
  waterMesh.name = 'TerraOcean';
  scene.add(waterMesh);

  const exporter = new GLTFExporter();
  try {
    const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        scene,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error('Expected binary GLB ArrayBuffer output.'));
          }
        },
        (error) => {
          reject(error instanceof Error ? error : new Error('GLB export failed.'));
        },
        { binary: true }
      );
    });

    const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
    triggerBlobDownload(blob, `${sanitizeFilename(worldName)}-terrain-${data.resolution}.glb`);
  } finally {
    terrainGeo.dispose();
    terrainMat.dispose();
    waterGeo.dispose();
    waterMat.dispose();
  }
}
