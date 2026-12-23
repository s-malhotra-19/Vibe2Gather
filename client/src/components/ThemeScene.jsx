/**
 * Renders each theme's unique alive animated background scene.
 * Strictly pointer-events: none and z-index: 0 so YouTube player/controls stay unobstructed.
 * When `paused` is true (song paused, tab hidden, pocket mode, or reduced motion),
 * parent sets [data-anim-paused="true"] and CSS pauses all animations smoothly.
 */
export function ThemeScene({ genre, sceneVariant = 'rose-moon', paused = false }) {
  const pausedClass = paused ? 'is-paused' : '';

  if (genre === 'romantic') {
    const variant = sceneVariant || 'rose-moon';

    if (variant === 'paris-rain') {
      return (
        <div className={`theme-scene scene-romantic scene-paris-rain ${pausedClass}`} aria-hidden="true">
          <div className="pr-stars" />
          <div className="pr-rain r1" />
          <div className="pr-rain r2" />
          <div className="pr-lamp left"><span className="pr-glow" /></div>
          <div className="pr-lamp right"><span className="pr-glow" /></div>
          <svg className="pr-skyline" viewBox="0 0 1440 160" preserveAspectRatio="none">
            <path d="M0,126 L120,126 L120,90 L190,90 L190,126 L670,126 L700,48 L720,4 L740,48 L770,126 L1240,126 L1240,86 L1320,86 L1320,126 L1440,126 L1440,160 L0,160 Z" fill="#170a1c" />
          </svg>
          <div className="pr-puddles">
            <span className="pr-ripple p1" />
            <span className="pr-ripple p2" />
            <span className="pr-ripple p3" />
          </div>
          <div className="romantic-clouds">
            <div className="romantic-cloud c1" />
            <div className="romantic-cloud c2" />
          </div>
        </div>
      );
    }

    if (variant === 'lantern-sky') {
      return (
        <div className={`theme-scene scene-romantic scene-lantern-sky ${pausedClass}`} aria-hidden="true">
          <div className="ls-layer far">
            {Array.from({ length: 6 }).map((_, i) => (
              <span key={i} className={`ls-lantern f${i + 1}`} />
            ))}
          </div>
          <div className="ls-layer mid">
            {Array.from({ length: 6 }).map((_, i) => (
              <span key={i} className={`ls-lantern m${i + 1}`} />
            ))}
          </div>
          <div className="ls-layer near">
            {Array.from({ length: 4 }).map((_, i) => (
              <span key={i} className={`ls-lantern n${i + 1}`} />
            ))}
          </div>
          <div className="romantic-clouds">
            <div className="romantic-cloud c1" />
            <div className="romantic-cloud c3" />
          </div>
        </div>
      );
    }

    if (variant === 'beach-bonfire') {
      return (
        <div className={`theme-scene scene-romantic scene-beach-bonfire ${pausedClass}`} aria-hidden="true">
          <div className="bf-moon" />
          <div className="bf-wave w1" />
          <div className="bf-wave w2" />
          <div className="bf-shore" />
          <div className="bf-fire-wrap">
            <div className="bf-glow" />
            <div className="bf-flame f1" />
            <div className="bf-flame f2" />
            <div className="bf-flame f3" />
            <div className="bf-logs" />
            <span className="bf-spark s1" />
            <span className="bf-spark s2" />
            <span className="bf-spark s3" />
            <span className="bf-spark s4" />
          </div>
          <div className="romantic-clouds">
            <div className="romantic-cloud c2" />
          </div>
        </div>
      );
    }

    // Default Romantic sub-scene: Rose Moon
    return (
      <div className={`theme-scene scene-romantic scene-rose-moon ${pausedClass}`} aria-hidden="true">
        <div className="rom-moon" />
        <div className="rom-sparkles">
          <span className="s1" /><span className="s2" /><span className="s3" />
          <span className="s4" /><span className="s5" /><span className="s6" />
        </div>
        <div className="rom-floating-hearts">
          <span className="fh h1">♥</span>
          <span className="fh h2">♥</span>
          <span className="fh h3">♥</span>
          <span className="fh h4">♥</span>
          <span className="fh h5">♥</span>
        </div>
        <div className="romantic-clouds">
          <div className="romantic-cloud c1" />
          <div className="romantic-cloud c2" />
          <div className="romantic-cloud c3" />
        </div>
        <svg className="rom-horizon" viewBox="0 0 1440 160" preserveAspectRatio="none">
          <path d="M0,105 Q360,50 720,98 T1440,86 L1440,160 L0,160 Z" fill="#1e0b22" />
          <ellipse cx="780" cy="144" rx="108" ry="14" fill="#d9729a" opacity="0.52" />
          <g className="rom-couple-sway">
            <circle cx="764" cy="94" r="14" fill="#120714" />
            <circle cx="792" cy="97" r="13" fill="#120714" />
            <path d="M744,142 C744,116 756,106 772,108 C786,106 806,112 812,142 Z" fill="#120714" />
            <path d="M778,76 C778,68 790,68 790,76 C790,82 778,89 778,89 C778,89 766,82 766,76 C766,68 778,68 778,76 Z" fill="#f9c5d5" className="rom-heart-pulse" />
          </g>
        </svg>
      </div>
    );
  }

  if (genre === 'phonk') {
    return (
      <div className={`theme-scene scene-phonk ${pausedClass}`} aria-hidden="true">
        <div className="phonk-underglow" />
        <div className="phonk-road">
          <div className="phonk-road-lines" />
        </div>
        <div className="phonk-floor-bar">
          <div className="phonk-speaker left-lg">
            <div className="phonk-ring" /><div className="phonk-cone beat-boom" />
          </div>
          <div className="phonk-speaker left-sm">
            <div className="phonk-cone sm beat-boom" />
          </div>

          <div className="phonk-car-wrap">
            <div className="phonk-smoke-trail">
              <span className="smk k1" />
              <span className="smk k2" />
              <span className="smk k3" />
              <span className="smk k4" />
            </div>
            <svg className="phonk-car-side" viewBox="0 0 380 128">
              <path
                d="M24,88 L42,66 L98,60 L150,24 L268,24 L318,56 L354,68 L358,92 L322,94 L322,98 L62,98 L58,92 Z"
                fill="#070708"
                stroke="#e10600"
                strokeWidth="3"
              />
              <path d="M128,58 L158,31 L258,31 L294,56 Z" fill="#2c0505" stroke="#e10600" strokeWidth="2" />
              <polygon points="348,70 378,74 378,94 348,84" fill="#fff3d6" opacity="0.72" className="phonk-headlight" />
              <rect x="26" y="72" width="18" height="6" fill="#ff1a1a" rx="2" />
              <g className="phonk-wheel w-rear">
                <circle cx="96" cy="94" r="24" fill="#0b0b0c" stroke="#e10600" strokeWidth="3" />
                <circle cx="96" cy="94" r="11" fill="none" stroke="#999" strokeWidth="2" strokeDasharray="6 6" />
              </g>
              <g className="phonk-wheel w-front">
                <circle cx="288" cy="94" r="24" fill="#0b0b0c" stroke="#e10600" strokeWidth="3" />
                <circle cx="288" cy="94" r="11" fill="none" stroke="#999" strokeWidth="2" strokeDasharray="6 6" />
              </g>
            </svg>
          </div>

          <div className="phonk-speaker right-sm">
            <div className="phonk-cone sm beat-boom" />
          </div>
          <div className="phonk-speaker right-lg">
            <div className="phonk-ring" /><div className="phonk-cone beat-boom" />
          </div>
        </div>
      </div>
    );
  }

  if (genre === 'hip-hop') {
    return (
      <div className={`theme-scene scene-hiphop ${pausedClass}`} aria-hidden="true">
        <div className="hh-graffiti" />
        <div className="hh-floor" />
        <div className="hh-stage">
          <div className="hh-turntable left">
            <div className="hh-platter" />
          </div>
          <div className="hh-boombox">
            <div className="hh-woofer beat-boom"><span /><span /></div>
            <div className="hh-deck" />
            <div className="hh-woofer beat-boom"><span /><span /></div>
          </div>
          <div className="hh-turntable right">
            <div className="hh-platter" />
          </div>
        </div>
      </div>
    );
  }

  if (genre === 'lofi') {
    return (
      <div className={`theme-scene scene-lofi ${pausedClass}`} aria-hidden="true">
        <div className="lofi-rain" />
        <div className="lofi-lamp-glow" />
        <div className="lofi-city">
          <span className="b1"><i /><i /></span>
          <span className="b2"><i /></span>
          <span className="b3"><i /><i /></span>
          <span className="b4"><i /><i /></span>
          <span className="b5"><i /></span>
          <span className="b6"><i /><i /></span>
          <span className="b7"><i /></span>
          <span className="b8"><i /><i /></span>
        </div>
        <div className="lofi-cat">
          <div className="lofi-tail" />
        </div>
        <div className="lofi-chai">
          <span className="chai-steam s1" />
          <span className="chai-steam s2" />
          <span className="chai-steam s3" />
        </div>
        <div className="lofi-lamp" />
        <div className="lofi-desk" />
      </div>
    );
  }

  if (genre === 'chill') {
    return (
      <div className={`theme-scene scene-chill ${pausedClass}`} aria-hidden="true">
        <div className="chill-sun" />
        <div className="chill-wave w1" />
        <div className="chill-wave w2" />
        <svg className="chill-beach" viewBox="0 0 1440 165" preserveAspectRatio="none">
          <path d="M0,78 Q720,-6 1440,88 L1440,165 L0,165 Z" fill="#e4c397" />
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

  if (genre === 'rock') {
    return (
      <div className={`theme-scene scene-rock ${pausedClass}`} aria-hidden="true">
        <div className="rock-beam b1" />
        <div className="rock-beam b2" />
        <div className="rock-beam b3" />
        <div className="rock-beam b4" />
        <div className="rock-amps left">
          <div className="rock-cab beat-boom" /><div className="rock-cab beat-boom" />
        </div>
        <div className="rock-amps right">
          <div className="rock-cab beat-boom" /><div className="rock-cab beat-boom" />
        </div>
        <div className="rock-crowd" />
      </div>
    );
  }

  if (genre === 'pop') {
    return (
      <div className={`theme-scene scene-pop ${pausedClass}`} aria-hidden="true">
        <span className="pop-orb beat-boom o1" />
        <span className="pop-orb o2" />
        <span className="pop-orb o3" />
        <span className="pop-orb o4" />
        <span className="pop-orb beat-boom o5" />
        <span className="pop-orb o6" />
        <span className="pop-orb o7" />
        <span className="pop-orb o8" />
        <span className="pop-orb beat-boom o9" />
      </div>
    );
  }

  if (genre === 'classical') {
    return (
      <div className={`theme-scene scene-classical ${pausedClass}`} aria-hidden="true">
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
      <div className={`theme-scene scene-sad ${pausedClass}`} aria-hidden="true">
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

  if (genre === 'party') {
    return (
      <div className={`theme-scene scene-party ${pausedClass}`} aria-hidden="true">
        <div className="party-ball-wrap">
          <div className="party-wire" />
          <div className="party-ball beat-boom" />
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
