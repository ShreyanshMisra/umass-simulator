import { defineConfig } from 'vite';

import { worldFiles } from './world-files';
import { landmarkRegions } from './src/world/landmarks/regions';

export default defineConfig({
  base: './',
  plugins: [worldFiles()],
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three';
          const file = id.match(/\/world\/landmarks\/([^/]+)\.ts$/)?.[1];
          if (!file) return;
          if (file === 'garber-layout') return 'landmarks-athletics-sw';
          if (file === 'downtown-kit') return 'landmarks-downtown';
          const landmark = file === 'worcester-commons' ? 'worcester-dining' : file;
          for (const [region, ids] of Object.entries(landmarkRegions)) {
            if (ids.includes(landmark)) return `landmarks-${region}`;
          }
        },
      },
    },
  },
});
