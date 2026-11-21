"use client";

// "Kalin" — maskot asisten HaloKalin. Gambar SVG sendiri (bukan aset luar),
// warna mengikuti tema (hijau -> ungu), ekspresi bisa berganti lewat prop `mood`.
import { useId } from "react";

const DARK = "#2a1745";

function Eyes({ mood }) {
  switch (mood) {
    case "amazed": {
      // mata bintang berkilau
      const star = (cx, cy) =>
        `M${cx} ${cy - 9} L${cx + 2.6} ${cy - 2.6} L${cx + 9} ${cy} L${cx + 2.6} ${cy + 2.6} L${cx} ${cy + 9} L${cx - 2.6} ${cy + 2.6} L${cx - 9} ${cy} L${cx - 2.6} ${cy - 2.6} Z`;
      return (
        <g>
          <path d={star(44, 58)} fill={DARK} />
          <path d={star(76, 58)} fill={DARK} />
          <circle cx="41.5" cy="55.5" r="1.8" fill="#fff" />
          <circle cx="73.5" cy="55.5" r="1.8" fill="#fff" />
        </g>
      );
    }
    case "happy":
    case "celebrate":
      return (
        <g fill="none" stroke={DARK} strokeWidth="4" strokeLinecap="round">
          <path d="M36 60 Q44 50 52 60" />
          <path d="M68 60 Q76 50 84 60" />
        </g>
      );
    case "worried":
      return (
        <g>
          {/* alis naik ke tengah = cemas (bukan marah) */}
          <path d="M35 50 Q42 49 50 44" fill="none" stroke={DARK} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M85 50 Q78 49 70 44" fill="none" stroke={DARK} strokeWidth="3.5" strokeLinecap="round" />
          <ellipse cx="44" cy="60" rx="5" ry="6.5" fill={DARK} />
          <ellipse cx="76" cy="60" rx="5" ry="6.5" fill={DARK} />
          <circle cx="45.5" cy="57.5" r="1.8" fill="#fff" />
          <circle cx="77.5" cy="57.5" r="1.8" fill="#fff" />
        </g>
      );
    case "sleepy":
    case "shy":
      return (
        <g fill="none" stroke={DARK} strokeWidth="4" strokeLinecap="round">
          <path d="M37 60 Q44 65 51 60" />
          <path d="M69 60 Q76 65 83 60" />
        </g>
      );
    default: // neutral / wave
      return (
        <g>
          <ellipse cx="44" cy="59" rx="5" ry="6.5" fill={DARK} />
          <ellipse cx="76" cy="59" rx="5" ry="6.5" fill={DARK} />
          <circle cx="45.8" cy="56.5" r="2" fill="#fff" />
          <circle cx="77.8" cy="56.5" r="2" fill="#fff" />
        </g>
      );
  }
}

function Mouth({ mood }) {
  switch (mood) {
    case "amazed":
      return <ellipse cx="60" cy="77" rx="5" ry="6" fill={DARK} />;
    case "celebrate":
      return <path d="M50 72 Q60 86 70 72 Z" fill={DARK} />;
    case "worried":
      return <path d="M51 79 Q55.5 74 60 79 Q64.5 84 69 79" fill="none" stroke={DARK} strokeWidth="3" strokeLinecap="round" />;
    case "sleepy":
      return <ellipse cx="60" cy="77" rx="3" ry="2.2" fill={DARK} />;
    default:
      return <path d="M52 73 Q60 81 68 73" fill="none" stroke={DARK} strokeWidth="3.5" strokeLinecap="round" />;
  }
}

/**
 * @param {{ mood?: "neutral"|"happy"|"amazed"|"worried"|"sleepy"|"shy"|"celebrate", size?: number, className?: string }} props
 */
export function Mascot({ mood = "neutral", size = 72, className = "" }) {
  const id = useId().replace(/:/g, "");
  return (
    <div className={`kalin-bob relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        role="img"
        aria-label={`Kalin, ekspresi ${mood}`}
        className="block"
      >
        <defs>
          {/* satu gradasi untuk badan + telinga supaya warnanya menyatu */}
          <linearGradient id={`body-${id}`} gradientUnits="userSpaceOnUse" x1="14" y1="28" x2="106" y2="100">
            <stop offset="0%" stopColor="#5ee0a8" />
            <stop offset="55%" stopColor="#8fb8f0" />
            <stop offset="100%" stopColor="#b48cf2" />
          </linearGradient>
          <radialGradient id={`shine-${id}`} cx="0.35" cy="0.3" r="0.65">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
            <stop offset="60%" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* bayangan */}
        <ellipse cx="60" cy="108" rx="30" ry="4" fill="#000" opacity="0.1" />

        {/* badan + telinga robot kecil yang menyatu, transparan seperti gelembung */}
        <g opacity="0.78">
          <rect x="11" y="56" width="12" height="17" rx="5" fill={`url(#body-${id})`} />
          <rect x="97" y="56" width="12" height="17" rx="5" fill={`url(#body-${id})`} />
          <path
            d="M60 28 C88 28 102 44 102 64 C102 85 87 99 60 99 C33 99 18 85 18 64 C18 44 32 28 60 28 Z"
            fill={`url(#body-${id})`}
          />
        </g>
        {/* kilau gelembung */}
        <path
          d="M60 28 C88 28 102 44 102 64 C102 85 87 99 60 99 C33 99 18 85 18 64 C18 44 32 28 60 28 Z"
          fill={`url(#shine-${id})`}
          stroke="#ffffff"
          strokeOpacity="0.55"
          strokeWidth="1.5"
        />
        <path d="M30 52 Q34 38 50 33" fill="none" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="27" cy="60" r="2" fill="#ffffff" opacity="0.7" />
        {/* lampu kecil di telinga */}
        <rect x="13.5" y="60" width="3" height="9" rx="1.5" fill="#ffffff" opacity="0.7" />
        <rect x="103.5" y="60" width="3" height="9" rx="1.5" fill="#ffffff" opacity="0.7" />
        {/* antena kecil */}
        <path d="M60 28 Q62 18 70 15" fill="none" stroke="#b48cf2" strokeWidth="3" strokeLinecap="round" />
        <circle cx="71" cy="14" r="4" fill="#5ee0a8" />

        <Eyes mood={mood} />
        <Mouth mood={mood} />

        {/* efek per ekspresi */}
        {(mood === "amazed" || mood === "celebrate") && (
          <g fill="#f7c948">
            <path d="M100 24 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" className="kalin-twinkle" />
            <path d="M18 30 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z" className="kalin-twinkle" style={{ animationDelay: "0.4s" }} />
          </g>
        )}
        {mood === "worried" && (
          <path d="M94 32 Q99 40 94 44 Q89 40 94 32 Z" fill="#7cc7ff" opacity="0.9" />
        )}
        {mood === "sleepy" && (
          <text x="88" y="30" fontSize="16" fontWeight="700" fill="#b48cf2">z</text>
        )}
      </svg>
      <style>{`
        @keyframes kalinBob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-3px) } }
        @keyframes kalinTwinkle { 0%,100% { opacity: 1; transform: scale(1) } 50% { opacity: .35; transform: scale(.7) } }
        .kalin-bob { animation: kalinBob 2.6s ease-in-out infinite; will-change: transform; }
        .kalin-twinkle { transform-box: fill-box; transform-origin: center; animation: kalinTwinkle 1.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .kalin-bob, .kalin-twinkle { animation: none; } }
      `}</style>
    </div>
  );
}
