import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: '/ecg-pathologic/',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: 'three-vendor',
              test: /node_modules[\\/]three[\\/]/,
            },
            {
              name: 'ecg-data',
              test: /src[\\/]data[\\/]ecgConditions/,
            },
          ],
        },
      },
    },
  },
})
