import { useState } from 'react';
import type { RobotState } from '../types';

interface RobotMascotProps {
  state: RobotState;
}

/**
 * Compact 3D-shaded white metallic robot mascot seated directly on the
 * top edge of the chat composer. The SVG coordinate y=68 aligns with the
 * top rim of the input card so the legs hang slightly over the front edge
 * and both hands rest naturally on the knees.
 */
export function RobotMascot({ state }: RobotMascotProps) {
  const [waveTick, setWaveTick] = useState(0);

  const isTyping = state === 'typing';
  const isThinking = state === 'thinking';
  const isResponding = state === 'responding' || waveTick > 0;
  const isError = state === 'error';

  const headClass = isThinking
    ? 'robot-head-thinking'
    : isError
    ? 'robot-head-error'
    : isTyping
    ? 'robot-head-typing'
    : 'robot-head-idle';

  const bodyClass = isResponding ? 'robot-happy' : isTyping ? '' : 'robot-breathe';

  const leftLegClass = isResponding
    ? 'robot-leg-l-responding'
    : isThinking || isTyping || isError
    ? 'robot-leg-l-static'
    : 'robot-leg-l-idle';

  const rightLegClass = isResponding
    ? 'robot-leg-r-responding'
    : isThinking || isTyping || isError
    ? 'robot-leg-r-static'
    : 'robot-leg-r-idle';

  const eyeColor = isError ? '#fbbf24' : '#38bdf8';
  const eyeCore = isError ? '#fef3c7' : '#e0f2fe';
  const eyeOffsetY = isTyping ? 2.2 : isThinking ? -0.8 : 0;
  const eyeOffsetX = isThinking ? 1.3 : 0;

  const handleClick = () => {
    setWaveTick((n) => n + 1);
    window.setTimeout(() => setWaveTick(0), 1100);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`NEXUS companion robot (${state})`}
      title="NEXUS companion"
      data-testid="nexus-robot-mascot"
      data-robot-state={state}
      className="pointer-events-auto absolute right-6 md:right-10 -top-[42px] md:-top-[52px] z-20 h-[56px] w-[54px] md:h-[70px] md:w-[68px] cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 rounded-full"
    >
      <svg
        viewBox="0 0 88 92"
        className="h-full w-full overflow-visible drop-shadow-[0_6px_12px_rgba(3,6,20,0.65)]"
        aria-hidden="true"
      >
        <defs>
          {/* Metallic white ceramic head shell */}
          <radialGradient id="nx-head-shell" cx="38%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#edf1fb" />
            <stop offset="82%" stopColor="#c9d2ec" />
            <stop offset="100%" stopColor="#9aa8d4" />
          </radialGradient>

          {/* Soft purple-blue rim reflection */}
          <linearGradient id="nx-rim-violet" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.65" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.58" />
          </linearGradient>

          {/* Curved dark glass visor */}
          <linearGradient id="nx-visor" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#080d22" />
            <stop offset="55%" stopColor="#10183a" />
            <stop offset="100%" stopColor="#1e1b4b" />
          </linearGradient>

          {/* Metallic body & limbs */}
          <linearGradient id="nx-body" x1="20%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#e1e8f8" />
            <stop offset="100%" stopColor="#a7b4dc" />
          </linearGradient>

          <linearGradient id="nx-limb" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f8faff" />
            <stop offset="65%" stopColor="#cfd8ef" />
            <stop offset="100%" stopColor="#97a4cf" />
          </linearGradient>

          <linearGradient id="nx-boot" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#eef2ff" />
            <stop offset="55%" stopColor="#cbd5ee" />
            <stop offset="100%" stopColor="#7c8bb8" />
          </linearGradient>

          {/* Soft contact glow behind visor when thinking */}
          <radialGradient id="nx-think-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity={isThinking ? '0.42' : '0'} />
            <stop offset="65%" stopColor="#8b5cf6" stopOpacity={isThinking ? '0.18' : '0'} />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </radialGradient>

          <filter id="nx-eye-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="1.9" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Grounded contact shadow directly along the top rim of the input box (y=68) */}
        <ellipse
          cx="44"
          cy="68.8"
          rx="18"
          ry="3.1"
          fill="#030511"
          opacity="0.65"
        />

        {/* Ambient thinking glow behind robot */}
        <circle cx="44" cy="34" r="30" fill="url(#nx-think-halo)" />

        {/* Hanging legs extending OVER the front edge of the input box */}
        <g className={leftLegClass}>
          {/* Left lower shin */}
          <rect
            x="29.5"
            y="66.5"
            width="7.8"
            height="14.5"
            rx="3.9"
            fill="url(#nx-limb)"
            stroke="#8a97c4"
            strokeWidth="0.6"
          />
          {/* Left knee joint seam */}
          <circle cx="33.4" cy="67.5" r="3.6" fill="#e6ecf9" stroke="#9aa8d4" strokeWidth="0.5" />
          {/* Left rounded boot */}
          <ellipse cx="33.4" cy="82.2" rx="5.1" ry="3.7" fill="url(#nx-boot)" stroke="#7c8bb8" strokeWidth="0.5" />
          <ellipse cx="32.2" cy="80.8" rx="2.4" ry="1.1" fill="#ffffff" opacity="0.65" />
        </g>

        <g className={rightLegClass}>
          {/* Right lower shin */}
          <rect
            x="50.7"
            y="66.5"
            width="7.8"
            height="14.5"
            rx="3.9"
            fill="url(#nx-limb)"
            stroke="#8a97c4"
            strokeWidth="0.6"
          />
          {/* Right knee joint seam */}
          <circle cx="54.6" cy="67.5" r="3.6" fill="#e6ecf9" stroke="#9aa8d4" strokeWidth="0.5" />
          {/* Right rounded boot */}
          <ellipse cx="54.6" cy="82.2" rx="5.1" ry="3.7" fill="url(#nx-boot)" stroke="#7c8bb8" strokeWidth="0.5" />
          <ellipse cx="53.4" cy="80.8" rx="2.4" ry="1.1" fill="#ffffff" opacity="0.65" />
        </g>

        {/* Upper seated torso + arms + head */}
        <g className={bodyClass}>
          {/* Thighs resting flat along the top rim */}
          <rect x="27" y="61.5" width="14" height="7.5" rx="3.8" fill="url(#nx-limb)" stroke="#95a2ce" strokeWidth="0.5" />
          <rect x="47" y="61.5" width="14" height="7.5" rx="3.8" fill="url(#nx-limb)" stroke="#95a2ce" strokeWidth="0.5" />

          {/* Compact rounded metallic torso */}
          <rect
            x="29"
            y="47"
            width="30"
            height="21.5"
            rx="10"
            fill="url(#nx-body)"
            stroke="#94a3d2"
            strokeWidth="0.7"
          />
          <rect
            x="29"
            y="47"
            width="30"
            height="21.5"
            rx="10"
            fill="url(#nx-rim-violet)"
          />

          {/* Tiny glowing chest accent core */}
          <ellipse
            cx="44"
            cy="55.5"
            rx="4.2"
            ry="2.6"
            fill="#111938"
            stroke="#9aa8d4"
            strokeWidth="0.5"
          />
          <ellipse
            cx="44"
            cy="55.5"
            rx="2.3"
            ry="1.2"
            fill={eyeColor}
            opacity={isThinking ? 1 : 0.85}
            filter="url(#nx-eye-glow)"
          />

          {/* Subtle shoulder + forearm curves bringing hands directly onto knees */}
          <path
            d="M30 52 C24.5 53.5, 23.5 60.5, 31 64.5"
            fill="none"
            stroke="url(#nx-limb)"
            strokeWidth="6.2"
            strokeLinecap="round"
          />
          <path
            d="M30 52 C24.5 53.5, 23.5 60.5, 31 64.5"
            fill="none"
            stroke="#9aa8d4"
            strokeWidth="0.5"
            strokeLinecap="round"
            opacity="0.6"
          />
          {/* Left hand resting gently on left knee */}
          <circle cx="32.2" cy="64.8" r="3.4" fill="#f2f5ff" stroke="#8f9dca" strokeWidth="0.6" />

          <path
            d="M58 52 C63.5 53.5, 64.5 60.5, 57 64.5"
            fill="none"
            stroke="url(#nx-limb)"
            strokeWidth="6.2"
            strokeLinecap="round"
          />
          <path
            d="M58 52 C63.5 53.5, 64.5 60.5, 57 64.5"
            fill="none"
            stroke="#9aa8d4"
            strokeWidth="0.5"
            strokeLinecap="round"
            opacity="0.6"
          />
          {/* Right hand resting gently on right knee */}
          <circle cx="55.8" cy="64.8" r="3.4" fill="#f2f5ff" stroke="#8f9dca" strokeWidth="0.6" />

          {/* Short dark neck ring */}
          <rect x="38" y="44" width="12" height="4.5" rx="2" fill="#1e2747" />

          {/* Articulated Head */}
          <g className={headClass}>
            {/* Left & Right ear pods */}
            <rect x="17" y="25.5" width="6.5" height="12" rx="3.2" fill="url(#nx-body)" stroke="#8e9cc8" strokeWidth="0.6" />
            <rect x="18.3" y="28.3" width="2" height="6.2" rx="1" fill="#7c6cf8" opacity="0.7" />
            <rect x="64.5" y="25.5" width="6.5" height="12" rx="3.2" fill="url(#nx-body)" stroke="#8e9cc8" strokeWidth="0.6" />
            <rect x="67.7" y="28.3" width="2" height="6.2" rx="1" fill="#38bdf8" opacity="0.75" />

            {/* Subtle mini crown antenna */}
            <line x1="44" y1="14.5" x2="44" y2="8.8" stroke="#c3cde9" strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="44" cy="7.5" r="2.7" fill={eyeColor} filter="url(#nx-eye-glow)" />

            {/* Main rounded metallic head */}
            <rect
              x="21.5"
              y="13.5"
              width="45"
              height="33"
              rx="15"
              fill="url(#nx-head-shell)"
              stroke="#94a3d2"
              strokeWidth="0.8"
            />
            <rect
              x="21.5"
              y="13.5"
              width="45"
              height="33"
              rx="15"
              fill="url(#nx-rim-violet)"
            />

            {/* Top specular reflection */}
            <ellipse cx="38" cy="17.8" rx="11" ry="2.6" fill="#ffffff" opacity="0.72" />

            {/* Curved obsidian glass visor */}
            <rect
              x="26.5"
              y="20.5"
              width="35"
              height="20.5"
              rx="9.5"
              fill="url(#nx-visor)"
              stroke="#3b4d82"
              strokeWidth="0.7"
            />

            {/* Expressive Glowing Cyan-Blue Eyes */}
            <g
              className={
                isThinking
                  ? 'robot-eyes-thinking'
                  : isResponding || isError
                  ? ''
                  : 'robot-eyes-blink'
              }
              style={{
                transform: `translate(${eyeOffsetX}px, ${eyeOffsetY}px)`,
                transition: 'transform 180ms ease',
              }}
              filter="url(#nx-eye-glow)"
            >
              {isResponding ? (
                <>
                  {/* Joyful curved arc eyes */}
                  <path
                    d="M32.5 32 Q36.2 26.8 39.8 32"
                    fill="none"
                    stroke={eyeColor}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M48.2 32 Q51.8 26.8 55.5 32"
                    fill="none"
                    stroke={eyeColor}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </>
              ) : isError ? (
                <>
                  {/* Gently concerned angled brow eyes */}
                  <rect x="33.2" y="28.2" width="5.8" height="5.2" rx="2.6" fill={eyeColor} />
                  <rect x="49" y="28.2" width="5.8" height="5.2" rx="2.6" fill={eyeColor} />
                  <line x1="31.8" y1="26.8" x2="39.5" y2="24.8" stroke={eyeCore} strokeWidth="1.4" strokeLinecap="round" />
                  <line x1="56.2" y1="26.8" x2="48.5" y2="24.8" stroke={eyeCore} strokeWidth="1.4" strokeLinecap="round" />
                </>
              ) : (
                <>
                  {/* Calm glowing rounded LED eyes */}
                  <rect x="33" y="26.6" width="6.2" height="7.6" rx="3.1" fill={eyeColor} />
                  <rect x="34.5" y="27.8" width="2.6" height="2.6" rx="1.3" fill={eyeCore} />
                  <rect x="48.8" y="26.6" width="6.2" height="7.6" rx="3.1" fill={eyeColor} />
                  <rect x="50.3" y="27.8" width="2.6" height="2.6" rx="1.3" fill={eyeCore} />
                </>
              )}
            </g>

            {/* Small soft smile / indicator dot inside visor when idle or responding */}
            {!isError && (
              <path
                d={isResponding ? 'M41.3 36.2 Q44 38.4 46.7 36.2' : 'M42.2 36.4 Q44 37.3 45.8 36.4'}
                fill="none"
                stroke={eyeColor}
                strokeWidth="1.15"
                strokeLinecap="round"
                opacity="0.7"
              />
            )}

            {/* Visor glass reflection highlight */}
            <path
              d="M31 23.2 Q44 20.8 56.5 23.5"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.28"
            />
          </g>
        </g>
      </svg>
    </button>
  );
}
