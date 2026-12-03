/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#120906', leather: '#1e110b', panel: '#2a1911', panel2: '#342015', line: '#5a3d25',
        gold: '#e3b65a', gold2: '#f5d48b', brass: '#b8823a', cream: '#f3e8d2', muted: '#c4b08f', dim: '#8f7a5d',
        felt: '#14473a', felt2: '#0c3027', ember: '#d9822b', blood: '#b3372a', sage: '#6f9a72',
      },
      fontFamily: {
        script: ['var(--font-script)', 'cursive'],
        caps: ['var(--font-caps)', 'serif'],
        body: ['var(--font-body)', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
