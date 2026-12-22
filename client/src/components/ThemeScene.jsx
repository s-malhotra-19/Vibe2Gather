/**
 * Renders each theme's signature slow, alive background scene behind the app.
 * Strictly pointer-events: none and z-index: 0 so YouTube controls & UI stay unobstructed.
 * All animations pause automatically under prefers-reduced-motion: reduce.
 */
export function ThemeScene({ genre }) {
  if (genre === 'romantic') {
    return (
      <div className="theme-scene scene-romantic" aria-hidden="true">
        <div className="rom-lanterns">
          <span className="rom-lantern l1" />
          <span className="rom-lantern l2" />
          <span className="rom-lantern l3" />
          <span className="rom-lantern l4" />
          <span className="rom-lantern l5" />
          <span className="rom-lantern l6" />
        </div>
        <div className="rom-sparkles">
          <span className="s1" /><span className="s2" /><span className="s3" />
          <span className="s4" /><span className="s5" /><span className="s6" />
        </div>
        {/* Exclusive slowly drifting clouds at the bottom for Romantic */}
        <div className="romantic-clouds">
          <div className="romantic-cloud c1" />
          <div className="romantic-cloud c2" />
          <div className="romantic-cloud c3" />
        </div>
        <svg className="rom-horizon" viewBox="0 0 1440 160" preserveAspectRatio="none">
          <path d="M0,105 Q360,50 720,98 T1440,86 L1440,160 L0,160 Z" fill="#1e0b22" />
          {/* Parked cozy car silhouettes */}
          <path d="M130,118 C136,100 154,96 184,96 C214,96 226,104 234,118 L244,122 L244,140 L118,140 L118,122 Z" fill="#120714" />
          <circle cx="236" cy="128" r="5" fill="#ff9bb5" opacity="0.55" />
          <path d="M1190,116 C1196,98 1216,94 1246,94 C1274,94 1290,102 1298,116 L1308,120 L1308,138 L1180,138 L1180,120 Z" fill="#120714" />
          <circle cx="1188" cy="126" r="5" fill="#ff9bb5" opacity="0.5" />
          {/* Cozy blanket couple silhouette */}
          <ellipse cx="780" cy="144" rx="108" ry="14" fill="#d9729a" opacity="0.55" />
          <circle cx="764" cy="94" r="14" fill="#120714" />
          <circle cx="792" cy="97" r="13" fill="#120714" />
          <path d="M744,142 C744,116 756,106 772,108 C786,106 806,112 812,142 Z" fill="#120714" />
          <path d="M778,76 C778,68 790,68 790,76 C790,82 778,89 778,89 C778,89 766,82 766,76 C766,68 778,68 778,76 Z" fill="#f9c5d5" className="rom-heart-pulse" />
        </svg>
      </div>
    );
  }

  if (genre === 'phonk') {
    return (
      <div className="theme-scene scene-phonk" aria-hidden="true">
        <div className="phonk-underglow" />
        <div className="phonk-floor-bar">
          <div className="phonk-speaker left-lg">
            <div className="phonk-ring" /><div className="phonk-cone" />
          </div>
          <div className="phonk-speaker left-sm">
            <div className="phonk-cone sm" />
          </div>
          <svg className="phonk-car" viewBox="0 0 360 150" aria-hidden="true">
            <path d="M35,112 L52,70 L108,28 L252,28 L308,70 L325,112 L325,138 L286,138 L286,124 L74,124 L74,138 L35,138 Z" fill="#050505" stroke="#e10600" strokeWidth="3.5" />
            <path d="M68,68 L114,34 L246,34 L292,68 Z" fill="#2c0505" stroke="#e10600" strokeWidth="2" />
            <polygon points="48,86 112,92 108,104 46,98" fill="#fff4df" className="phonk-headlight" />
            <polygon points="312,86 248,92 252,104 314,98" fill="#fff4df" className="phonk-headlight" />
            <rect x="122" y="100" width="116" height="5" fill="#e10600" rx="2" />
            <rect x="128" y="110" width="104" height="4" fill="#e10600" rx="2" />
          </svg>
          <div className="phonk-speaker right-sm">
            <div className="phonk-cone sm" />
          </div>
          <div className="phonk-speaker right-lg">
            <div className="phonk-ring" /><div className="phonk-cone" />
          </div>
        </div>
      </div>
    );
  }

  if (genre === 'chill') {
    return (
      <div className="theme-scene scene-chill" aria-hidden="true">
        <div className="chill-sun" />
        <div className="chill-wave" />
        <svg className="chill-beach" viewBox="0 0 1440 175" preserveAspectRatio="none">
          <path d="M0,78 Q720,-8 1440,86 L1440,175 L0,175 Z" fill="#174459" />
          <path d="M0,84 Q720,2 1440,92 L1440,175 L0,175 Z" fill="#e4c397" />
          {/* Pastel surfboards */}
          <g className="chill-board b1">
            <ellipse cx="166" cy="96" rx="14" ry="52" transform="rotate(-14 166 96)" fill="#ff8f80" />
          </g>
          <g className="chill-board b2">
            <ellipse cx="212" cy="92" rx="15" ry="56" transform="rotate(8 212 92)" fill="#a8efe0" />
          </g>
          <g className="chill-board b3">
            <ellipse cx="905" cy="98" rx="14" ry="52" transform="rotate(14 905 98)" fill="#fff2cf" />
          </g>
        </svg>
      </div>
    );
  }

  if (genre === 'hip-hop') {
    return (
      <div className="theme-scene scene-hiphop" aria-hidden="true">
        <div className="hh-floor" />
        <div className="hh-boombox">
          <div className="hh-woofer"><span /><span /></div>
          <div className="hh-deck" />
          <div className="hh-woofer"><span /><span /></div>
        </div>
      </div>
    );
  }

  if (genre === 'rock') {
    return (
      <div className="theme-scene scene-rock" aria-hidden="true">
        <div className="rock-beam b1" />
        <div className="rock-beam b2" />
        <div className="rock-beam b3" />
        <div className="rock-beam b4" />
        <div className="rock-amps left">
          <div className="rock-cab" /><div className="rock-cab" />
        </div>
        <div className="rock-amps right">
          <div className="rock-cab" /><div className="rock-cab" />
        </div>
        <div className="rock-crowd" />
      </div>
    );
  }

  if (genre === 'pop') {
    return (
      <div className="theme-scene scene-pop" aria-hidden="true">
        <span className="pop-orb o1" />
        <span className="pop-orb o2" />
        <span className="pop-orb o3" />
        <span className="pop-orb o4" />
        <span className="pop-orb o5" />
        <span className="pop-orb o6" />
        <span className="pop-orb o7" />
        <span className="pop-orb o8" />
        <span className="pop-orb o9" />
      </div>
    );
  }

  if (genre === 'classical') {
    return (
      <div className="theme-scene scene-classical" aria-hidden="true">
        <div className="cls-curtain left" />
        <div className="cls-curtain right" />
        <div className="cls-stage-glow" />
        <div className="cls-arch">
          <div className="cls-col" />
          <div className="cls-col" />
          <div className="cls-pipes">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i} style={{ height: `${88 - i * 5}%` }} />
            ))}
          </div>
          <div className="cls-col" />
          <div className="cls-col" />
        </div>
      </div>
    );
  }

  if (genre === 'sad') {
    return (
      <div className="theme-scene scene-sad" aria-hidden="true">
        <div className="sad-rain r1" />
        <div className="sad-rain r2" />
        <svg className="sad-horizon" viewBox="0 0 1440 165" preserveAspectRatio="none">
          <path d="M0,74 Q720,2 1440,86 L1440,165 L0,165 Z" fill="#1e2937" />
          <g className="sad-umbrella">
            <rect x="717" y="96" width="6" height="68" fill="#8ab8f0" rx="2" />
            <path d="M645,102 C645,42 795,42 795,102 Z" fill="#8ab8f0" />
          </g>
        </svg>
      </div>
    );
  }

  if (genre === 'lofi') {
    return (
      <div className="theme-scene scene-lofi" aria-hidden="true">
        <div className="lofi-lamp-glow" />
        <div className="lofi-city">
          <span className="b1" /><span className="b2" /><span className="b3" />
          <span className="b4" /><span className="b5" /><span className="b6" />
          <span className="b7" /><span className="b8" />
        </div>
        <div className="lofi-cat" />
        <div className="lofi-lamp" />
        <div className="lofi-desk" />
      </div>
    );
  }

  if (genre === 'party') {
    return (
      <div className="theme-scene scene-party" aria-hidden="true">
        <div className="party-ball-wrap">
          <div className="party-wire" />
          <div className="party-ball" />
        </div>
        <div className="party-confetti c1" />
        <div className="party-confetti c2" />
        <div className="party-balloons left">
          <span className="p-b1" /><span className="p-b2" />
        </div>
        <div className="party-balloons right">
          <span className="p-b3" /><span className="p-b4" />
        </div>
      </div>
    );
  }

  return null;
}
