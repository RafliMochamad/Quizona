/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#6C2BD9', 50: '#F3EEFE', 100: '#E7DDFC', 200: '#CFBBF8', 300: '#B294F2', 400: '#8854E9', 500: '#6C2BD9', 600: '#5A20BA', 700: '#481990', 800: '#32106B', 900: '#200A45' },
        ink: '#242038',
        muted: '#77748A',
        canvas: '#F7F7FB',
        success: '#26890C',
        danger: '#E21B3C',
        info: '#1368CE',
        warning: '#D89E00',
        answer: { red: '#E21B3C', blue: '#1368CE', yellow: '#D89E00', green: '#26890C' },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: { '4xl': '2rem', '5xl': '2.5rem' },
      boxShadow: {
        soft: '0 6px 24px -8px rgba(50, 16, 107, 0.14)',
        card: '0 12px 40px -16px rgba(50, 16, 107, 0.22)',
        glow: '0 0 0 4px rgba(108, 43, 217, 0.15)',
        pop: '0 18px 50px -12px rgba(50, 16, 107, 0.35)',
      },
      keyframes: {
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-10px)' } },
        'pulse-ring': { '0%': { transform: 'scale(0.9)', opacity: '0.7' }, '100%': { transform: 'scale(1.6)', opacity: '0' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pop: { '0%': { transform: 'scale(0.6)', opacity: '0' }, '70%': { transform: 'scale(1.06)' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        'spin-slow': { to: { transform: 'rotate(360deg)' } },
      },
      animation: {
        float: 'float 5s ease-in-out infinite',
        'pulse-ring': 'pulse-ring 1.6s cubic-bezier(0.2, 0.6, 0.4, 1) infinite',
        pop: 'pop 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'spin-slow': 'spin-slow 14s linear infinite',
      },
    },
  },
  plugins: [],
};
