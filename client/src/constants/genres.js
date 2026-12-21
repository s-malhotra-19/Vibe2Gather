export const GENRES = [
  { id: 'romantic', label: 'Romantic', tagline: 'Warm pink & crimson glow', accent: '#ff5c8a', secondary: '#e11d48', swatch: 'linear-gradient(135deg, #ff5c8a, #be123c)' },
  { id: 'chill', label: 'Chill', tagline: 'Soft sky & calm lavender', accent: '#7dd3fc', secondary: '#a78bfa', swatch: 'linear-gradient(135deg, #7dd3fc, #a78bfa)' },
  { id: 'hip-hop', label: 'Hip-Hop', tagline: 'Urban gold & bold contrast', accent: '#f59e0b', secondary: '#f97316', swatch: 'linear-gradient(135deg, #f59e0b, #ea580c)' },
  { id: 'pop', label: 'Pop', tagline: 'Bright magenta & sky fizz', accent: '#f472b6', secondary: '#38bdf8', swatch: 'linear-gradient(135deg, #f472b6, #38bdf8)' },
  { id: 'rock', label: 'Rock', tagline: 'Crimson edge & steel smoke', accent: '#ef4444', secondary: '#94a3b8', swatch: 'linear-gradient(135deg, #ef4444, #475569)' },
  { id: 'edm', label: 'EDM', tagline: 'Neon cyan & electric violet', accent: '#22d3ee', secondary: '#a855f7', swatch: 'linear-gradient(135deg, #22d3ee, #a855f7)' },
  { id: 'classical', label: 'Classical', tagline: 'Velvet dark & antique gold', accent: '#d4af37', secondary: '#a8874a', swatch: 'linear-gradient(135deg, #d4af37, #785a28)' },
  { id: 'sad', label: 'Sad', tagline: 'Rainy slate & gentle mist', accent: '#60a5fa', secondary: '#64748b', swatch: 'linear-gradient(135deg, #60a5fa, #334155)' },
  { id: 'lofi', label: 'Lo-fi', tagline: 'Dusty peach & cozy sage', accent: '#e09f87', secondary: '#8ab1a4', swatch: 'linear-gradient(135deg, #e09f87, #8ab1a4)' },
  { id: 'party', label: 'Party', tagline: 'Fuchsia flash & confetti gold', accent: '#e879f9', secondary: '#facc15', swatch: 'linear-gradient(135deg, #e879f9, #facc15)' }
];

export function getGenreMeta(genreId) {
  return GENRES.find((g) => g.id === genreId) || GENRES[1];
}

export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  if (!sec) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatClockTime(timestampMs) {
  if (!timestampMs) return '';
  try {
    return new Date(timestampMs).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}
