import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { demoSeatsDefine } from './demoSeats';
export default defineConfig({ root: __dirname, plugins: [react()], define: demoSeatsDefine(), build: { outDir: 'dist' } });
