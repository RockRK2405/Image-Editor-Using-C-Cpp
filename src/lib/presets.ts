/** One-click looks: each preset is just an edit stack built from engine filters. */

export interface Preset {
  id: string;
  name: string;
  steps: [filterId: string, values?: Record<string, number>][];
}

export const PRESETS: Preset[] = [
  {
    id: 'illini',
    name: 'Illini Pride',
    steps: [['illinify'], ['saturation', { amount: 25 }], ['contrast', { amount: 15 }], ['vignette', { amount: 35 }]],
  },
  {
    id: 'noir',
    name: 'Noir',
    steps: [['grayscale'], ['contrast', { amount: 45 }], ['vignette', { amount: 70, size: 25 }], ['grain', { amount: 30 }]],
  },
  {
    id: 'vintage',
    name: 'Vintage',
    steps: [
      ['sepia', { intensity: 65 }],
      ['warmth', { amount: 25 }],
      ['contrast', { amount: -12 }],
      ['vignette', { amount: 55 }],
      ['grain', { amount: 40 }],
    ],
  },
  {
    id: 'stage',
    name: 'Stage Light',
    steps: [['spotlight', { x: 50, y: 40, radius: 60, strength: 75 }], ['contrast', { amount: 20 }]],
  },
  {
    id: 'vivid',
    name: 'Vivid',
    steps: [['saturation', { amount: 45 }], ['contrast', { amount: 20 }], ['sharpen', { amount: 60 }]],
  },
  {
    id: 'nordic',
    name: 'Nordic',
    steps: [['warmth', { amount: -45 }], ['saturation', { amount: -25 }], ['brightness', { amount: 10 }]],
  },
  {
    id: 'dreamy',
    name: 'Dreamy',
    steps: [['blur', { radius: 2 }], ['brightness', { amount: 15 }], ['saturation', { amount: 20 }], ['vignette', { amount: -45 }]],
  },
  {
    id: 'pop',
    name: 'Pop Art',
    steps: [['posterize', { levels: 4 }], ['saturation', { amount: 60 }], ['contrast', { amount: 25 }]],
  },
  {
    id: 'matte',
    name: 'Matte',
    steps: [['contrast', { amount: -25 }], ['brightness', { amount: 8 }], ['saturation', { amount: -15 }], ['grain', { amount: 25 }]],
  },
];
