export type CameraPresetId = 'aerial' | 'horizon' | 'top' | 'ridge';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'aerial',
    label: 'Aerial',
    position: [9.2, 7.6, 9.6],
    target: [0, 0.85, 0],
  },
  {
    id: 'horizon',
    label: 'Horizon',
    position: [10.4, 2.75, 5.2],
    target: [0, 1.05, 0],
  },
  {
    id: 'ridge',
    label: 'Ridge',
    position: [-6.8, 4.4, 7.2],
    target: [0.4, 1.15, -0.3],
  },
  {
    id: 'top',
    label: 'Top',
    position: [0, 14.8, 0.01],
    target: [0, 0.5, 0],
  },
];
