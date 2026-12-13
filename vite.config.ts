import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' 讓建置後的檔案可直接以相對路徑部署於任何靜態主機
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    globals: true,
    environment: 'node',
  },
});
