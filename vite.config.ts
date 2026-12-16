import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the build works from a subfolder
  // such as https://<user>.github.io/3d2048/.
  base: './',
  build: { chunkSizeWarningLimit: 800 },
});
