import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' lets the built site live in any folder or web address
export default defineConfig({ base: './', plugins: [react()] });
