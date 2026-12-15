import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  server: { fs: { allow: ['.', '../data/historical_benchmarks/final_benchmark_v1'] } },
  plugins: [react()],
})
