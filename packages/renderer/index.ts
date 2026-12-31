/**
 * @terra/renderer — Three.js terrain geometry, materials, water, lighting, and camera helpers.
 */
export {
  TERRAIN_WORLD_SPAN,
  getVerticalScale,
  buildTerrainGeometry,
  recolorTerrainGeometry,
} from './terrain/meshBuilder';
export { CAMERA_PRESETS } from './camera/presets';
export type { CameraPreset, CameraPresetId } from './camera/presets';
