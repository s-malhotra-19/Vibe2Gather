export const GENRES = [
  {
    id: 'romantic',
    label: 'Romantic',
    setting: 'Twilight Rooftop',
    tagline: 'Velvet dusk, rose letters & drifting clouds',
    queueLabel: 'Love-Letter Mixtape',
    accent: '#ff6b98',
    secondary: '#e11d48',
    swatch: 'linear-gradient(135deg, #ff6b98, #be123c)',
    reactions: ['❤️', '✨', '🥰', '🎶'],
    numeralStyle: 'default'
  },
  {
    id: 'chill',
    label: 'Chill',
    setting: 'Coastal Lounge',
    tagline: 'Late-night sea breeze & frosted horizon',
    queueLabel: 'Horizon Playlist',
    accent: '#7dd3fc',
    secondary: '#b8a4ff',
    swatch: 'linear-gradient(135deg, #7dd3fc, #b8a4ff)',
    reactions: ['🌊', '🌙', '😌', '🎧'],
    numeralStyle: 'default'
  },
  {
    id: 'hip-hop',
    label: 'Hip-Hop',
    setting: 'Block Party Studio',
    tagline: 'Concrete cypher, amber lamps & tape grit',
    queueLabel: 'Cassette Crate',
    accent: '#f59e0b',
    secondary: '#f97316',
    swatch: 'linear-gradient(135deg, #f59e0b, #ea580c)',
    reactions: ['🔥', '💯', '🎤', '👑'],
    numeralStyle: 'pad'
  },
  {
    id: 'pop',
    label: 'Pop',
    setting: 'Backstage Greenroom',
    tagline: 'Spotlight shimmer & glossy chart stickers',
    queueLabel: 'Top Chart Countdown',
    accent: '#ff6ec7',
    secondary: '#38bdf8',
    swatch: 'linear-gradient(135deg, #ff6ec7, #38bdf8)',
    reactions: ['💖', '⭐', '🎉', '👏'],
    numeralStyle: 'hash'
  },
  {
    id: 'rock',
    label: 'Rock',
    setting: 'Garage Amp Stage',
    tagline: 'Tolex stacks, crimson tubes & stage tape',
    queueLabel: 'Stage Setlist',
    accent: '#ef4444',
    secondary: '#cbd5e1',
    swatch: 'linear-gradient(135deg, #ef4444, #475569)',
    reactions: ['🤘', '🎸', '⚡', '🔥'],
    numeralStyle: 'pad'
  },
  {
    id: 'edm',
    label: 'EDM',
    setting: 'Laser Warehouse',
    tagline: 'Ultraviolet grid & modular synth decks',
    queueLabel: 'Cue Deck',
    accent: '#22d3ee',
    secondary: '#a855f7',
    swatch: 'linear-gradient(135deg, #22d3ee, #a855f7)',
    reactions: ['⚡', '🚀', '🔊', '💥'],
    numeralStyle: 'pad'
  },
  {
    id: 'classical',
    label: 'Classical',
    setting: 'Grand Concert Hall',
    tagline: 'Mahogany balcony & gilded programmes',
    queueLabel: 'Evening Programme',
    accent: '#d4af37',
    secondary: '#a8874a',
    swatch: 'linear-gradient(135deg, #d4af37, #785a28)',
    reactions: ['🎻', '✨', '👏', '🕯️'],
    numeralStyle: 'roman'
  },
  {
    id: 'sad',
    label: 'Sad',
    setting: 'Rainy Windowpane',
    tagline: '2 AM rain streaks & quiet slate bokeh',
    queueLabel: 'Night Journal',
    accent: '#60a5fa',
    secondary: '#94a3b8',
    swatch: 'linear-gradient(135deg, #60a5fa, #334155)',
    reactions: ['🌧️', '💙', '🫂', '🌙'],
    numeralStyle: 'default'
  },
  {
    id: 'lofi',
    label: 'Lo-fi',
    setting: 'Cozy Study Desk',
    tagline: 'Warm desk lamp, plants & dusty tape',
    queueLabel: 'Study Mix Sheet',
    accent: '#e09f87',
    secondary: '#8ab1a4',
    swatch: 'linear-gradient(135deg, #e09f87, #8ab1a4)',
    reactions: ['☕', '🌿', '📼', '✨'],
    numeralStyle: 'pad'
  },
  {
    id: 'party',
    label: 'Party',
    setting: 'Rooftop Mirrorball',
    tagline: 'Midnight strobe bokeh & confetti energy',
    queueLabel: 'VIP Booth List',
    accent: '#e879f9',
    secondary: '#facc15',
    swatch: 'linear-gradient(135deg, #e879f9, #facc15)',
    reactions: ['🎉', '🕺', '🍾', '🔥'],
    numeralStyle: 'hash'
  }
];

export function getGenreMeta(genreId) {
  return GENRES.find((g) => g.id === genreId) || GENRES[1];
}

export function formatTrackIndex(index, style = 'default') {
  const num = index + 1;
  if (style === 'pad') return String(num).padStart(2, '0');
  if (style === 'hash') return `#${num}`;
  if (style === 'roman') {
    const map = [
      [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']
    ];
    let n = num;
    if (n > 39) return `${num}.`;
    let out = '';
    for (const [val, sym] of map) {
      while (n >= val) {
        out += sym;
        n -= val;
      }
    }
    return `${out}.`;
  }
  return `${num}`;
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
