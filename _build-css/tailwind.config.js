module.exports = {
  content: ['../index.html', '../js/app.js'],
  safelist: ['bg-[#1456B8]', 'bg-[#C85A53]', 'bg-[#3E8E63]', 'bg-[#D9822B]'],
  theme: {
    extend: {
      colors: {
        cream: '#FBF7EF', creamCard: '#FFFDF8', creamBorder: '#E6DEC8', skyWash: '#DCE9FB',
        cobalt: '#1456B8', cobaltDark: '#0E418F', cobaltSoft: '#EBF2FD',
        coral: '#C85A53', coralSoft: '#FCECEB', sage: '#3E8E63', sageSoft: '#E7F5EE',
        ink: '#1A2B4C', inkMuted: '#5D6E8E'
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
        hand: ['"Patrick Hand"', 'cursive'],
        arabic: ['"Amiri"', 'serif']
      },
      boxShadow: {
        cafe: '0 6px 20px -4px rgba(20, 86, 184, 0.10)',
        nav: '0 10px 28px -4px rgba(14, 65, 143, 0.38)'
      }
    }
  }
};
