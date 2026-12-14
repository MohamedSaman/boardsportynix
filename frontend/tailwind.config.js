export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif']
      },
      colors: {
        canvas: '#EEF0F3',
        brand: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          400: '#34D399',
          500: '#0A8442',
          600: '#087037',
          700: '#065F2E'
        },
        mapDark: '#171C22',
        mapRoad: '#242B33'
      },
      boxShadow: {
        card: '0 2px 12px rgba(15, 23, 42, 0.04)',
        'card-hover': '0 14px 32px rgba(15, 23, 42, 0.08)',
        pill: '0 4px 14px rgba(15, 23, 42, 0.08)'
      }
    }
  },
  plugins: []
};
