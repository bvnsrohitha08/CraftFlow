/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          bg: '#F8FCFA',
          sidebar: '#F6FBF9',
          teal: '#287D78',
          'teal-hover': '#206963',
          'teal-light': '#E6F4F1',
          mint: '#D7ECE6',
          'mint-subtle': '#EAF5F1',
          coral: '#ED947E',
          'coral-strong': '#D15B44',
          'coral-bg': '#FCEBE5',
          card: '#FFFFFF',
          ink: '#263D3B',
          muted: '#647872',
          border: '#DCE8E4',
        },
        semantic: {
          success: '#1F7A5A',
          'success-bg': '#E6F5EE',
          warning: '#B4690E',
          'warning-bg': '#FEF5E7',
          error: '#C0392B',
          'error-bg': '#FDEDEC',
          info: '#246B82',
          'info-bg': '#E8F4F8',
        },
      },
      fontFamily: {
        display: ["'Playfair Display'", 'Georgia', "'Times New Roman'", 'serif'],
        sans: [
          "'Inter'",
          '-apple-system',
          'BlinkMacSystemFont',
          "'Segoe UI'",
          'Roboto',
          'sans-serif',
        ],
      },
      borderRadius: {
        card: '1rem',
        control: '0.75rem',
        pill: '9999px',
      },
      boxShadow: {
        card: '0 2px 10px rgba(38, 61, 59, 0.05), 0 1px 2px rgba(38, 61, 59, 0.04)',
        elevated: '0 10px 30px rgba(38, 61, 59, 0.10)',
        focus: '0 0 0 3px rgba(40, 125, 120, 0.22)',
      },
    },
  },
  plugins: [],
};
