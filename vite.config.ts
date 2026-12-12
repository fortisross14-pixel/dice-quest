import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Served from https://<account>.github.io/dice-quest/ on GitHub Pages.
export default defineConfig({
  base: '/dice-quest/',
  plugins: [react()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
