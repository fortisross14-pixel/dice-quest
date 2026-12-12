import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Relative paths, so the same build runs as a Claude artifact (its own files,
// loaded by relative path) and on GitHub Pages under /dice-quest/.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
