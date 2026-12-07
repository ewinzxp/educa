/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 黑板与粉笔：底色带绿相，不是纯黑（避免 #000）
        board: {
          DEFAULT: '#0B1512',
          deep: '#070E0C',
          raise: '#101C18',
          lift: '#16241F',
        },
        chalk: {
          DEFAULT: '#E8EBE3',
          dim: '#A8B3A8',
          faint: '#6E7C72',
        },
        yellow: {
          DEFAULT: '#DFC274',
          dim: '#B79E58',
        },
        seal: '#C0503C',
        jade: '#5E9E84',
        rule: 'rgba(232,235,227,0.14)',
        'rule-faint': 'rgba(232,235,227,0.07)',
      },
      fontFamily: {
        sans: [
          '"Segoe UI Variable"',
          '"Segoe UI"',
          'system-ui',
          '"PingFang SC"',
          '"Microsoft YaHei"',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['10.5px', { lineHeight: '1.5' }],
        xs: ['11.5px', { lineHeight: '1.6' }],
        sm: ['12.5px', { lineHeight: '1.65' }],
        base: ['13.5px', { lineHeight: '1.75' }],
      },
      transitionTimingFunction: {
        decel: 'cubic-bezier(0.16, 1, 0.3, 1)',
        accel: 'cubic-bezier(0.7, 0, 0.84, 0)',
      },
      boxShadow: {
        lift: '0 18px 48px -24px rgba(0,0,0,0.85)',
        inset1: 'inset 0 1px 0 rgba(232,235,227,0.06)',
      },
      keyframes: {
        rise: {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        fade: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        tick: {
          from: { transform: 'scaleY(0)' },
          to: { transform: 'scaleY(1)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '0.35' },
          '50%': { opacity: '0.9' },
        },
        shimmer: {
          from: { transform: 'translateX(-100%)' },
          to: { transform: 'translateX(100%)' },
        },
      },
      animation: {
        rise: 'rise 340ms cubic-bezier(0.16,1,0.3,1) both',
        fade: 'fade 220ms ease both',
        tick: 'tick 420ms cubic-bezier(0.16,1,0.3,1) both',
        pulseSoft: 'pulseSoft 2.4s ease-in-out infinite',
        shimmer: 'shimmer 1.4s linear infinite',
      },
    },
  },
  plugins: [],
}
