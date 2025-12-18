import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#f5f5f5',
        userBg: '#e2e8f0',
        assistantBg: '#ffffff',
      },
    },
  },
  plugins: [],
} satisfies Config;