// Pictures uncovered piece by piece while playing.
import { PIECES, pictureOf } from '../lib/games.ts';

const SCENES = [
  { name: 'Hoàng hôn trên biển', art: <>
    <rect width="300" height="300" fill="#ff9e6d" /><rect width="300" height="80" fill="#f2719c" /><rect y="60" width="300" height="50" fill="#ff8a7a" />
    <circle cx="150" cy="175" r="48" fill="#ffe08a" /><rect y="175" width="300" height="125" fill="#2d6f9e" />
    <path d="M110 190h80M122 206h56M132 222h36" stroke="#ffe08a" strokeWidth="6" strokeLinecap="round" />
    <path d="M205 175l0-52 34 48zM200 175l0-40-22 36z" fill="#fff6e8" /><path d="M172 180h74l-12 18h-50z" fill="#7a3b2e" />
    <path d="M40 60q10-10 20 0q10-10 20 0M85 88q8-8 16 0q8-8 16 0" stroke="#5a2a45" strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d="M0 262q75-24 150 0t150 0v38H0z" fill="#f4d29c" /></> },
  { name: 'Hồ trên núi', art: <>
    <rect width="300" height="300" fill="#bfe3f5" /><circle cx="238" cy="58" r="26" fill="#fff3b8" />
    <path d="M-20 190L80 60l100 130z" fill="#7a8fb0" /><path d="M80 60l-28 37 16-6 12 12 14-12 16 8z" fill="#fff" />
    <path d="M110 190L210 90l110 100z" fill="#5f769a" /><path d="M210 90l-24 24 14-4 10 10 12-10 14 6z" fill="#fff" />
    <rect y="188" width="300" height="112" fill="#4aa3b8" /><path d="M30 215h70M170 232h90M70 258h60" stroke="#8fd0dc" strokeWidth="5" strokeLinecap="round" />
    <path d="M20 200l18-52 18 52zM52 204l14-42 14 42zM250 202l18-56 18 56z" fill="#2f6b4f" />
    <path d="M130 236h62l-10 16h-42z" fill="#b8553a" /></> },
  { name: 'Thành phố về đêm', art: <>
    <rect width="300" height="300" fill="#1e2350" /><circle cx="60" cy="58" r="26" fill="#fdf1c4" /><circle cx="72" cy="50" r="22" fill="#1e2350" />
    <path d="M130 40h1M180 70h1M225 34h1M265 82h1M155 96h1M24 118h1" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
    <path d="M0 160h55v140H0zM120 120h52v180h-52zM222 145h78v155h-78z" fill="#343c7c" /><path d="M48 190h78v110H48zM166 172h62v128h-62z" fill="#4a55a0" />
    <path d="M12 180h12M32 180h12M12 205h12M132 142h10M152 142h10M132 168h10M152 192h10M62 212h14M92 212h14M62 240h14M180 196h12M204 222h12M238 170h14M268 170h14M238 200h14M268 232h14" stroke="#ffd86b" strokeWidth="11" />
    <rect y="272" width="300" height="28" fill="#12163a" /><path d="M10 286h30M70 286h30M130 286h30M190 286h30M250 286h30" stroke="#fdf1c4" strokeWidth="4" /></> },
  { name: 'Mèo bên cửa sổ', art: <>
    <rect width="300" height="300" fill="#f7dcc0" /><rect x="50" y="26" width="200" height="190" rx="6" fill="#a9dcf0" /><path d="M50 170q50-36 100 0t100-8v54H50z" fill="#8cc48a" />
    <circle cx="208" cy="66" r="18" fill="#ffe08a" /><path d="M150 26v190M50 120h200" stroke="#fff" strokeWidth="9" /><rect x="50" y="26" width="200" height="190" rx="6" fill="none" stroke="#fff" strokeWidth="12" />
    <rect x="26" y="214" width="248" height="18" rx="5" fill="#b9794e" /><path d="M96 214q-4-66 38-66t38 66z" fill="#4c4148" /><circle cx="134" cy="138" r="27" fill="#4c4148" />
    <path d="M110 128l2-32 20 18zM158 128l-2-32-20 18z" fill="#4c4148" /><path d="M170 208q34 2 28 40" stroke="#4c4148" strokeWidth="11" fill="none" strokeLinecap="round" />
    <path d="M124 136h1M144 136h1" stroke="#ffe08a" strokeWidth="8" strokeLinecap="round" /><path d="M130 148l4 4 4-4" stroke="#f3a6a6" strokeWidth="3" fill="none" />
    <path d="M212 214v-26h34v26z" fill="#d9694a" /><path d="M229 188q-20-14-14-34 16 8 14 34 0-30 18-38 4 24-18 38" fill="#4f9a5d" /></> },
];

export function Picture({ rounds, className = '' }: { rounds: number; className?: string }) {
  const { picture, pieces } = pictureOf(rounds), scene = SCENES[picture % SCENES.length], side = Math.sqrt(PIECES), size = 300 / side;
  return (
    <svg className={`picture ${className}`} viewBox="0 0 300 300" role="img" aria-label={pieces === PIECES ? scene.name : `Tranh ${picture + 1}, đã mở ${pieces}/${PIECES} mảnh`}>
      {scene.art}
      {Array.from({ length: PIECES }, (_, i) => i).filter((i) => (i * 4) % PIECES >= pieces).map((i) => (
        <g key={i} transform={`translate(${(i % side) * size} ${Math.floor(i / side) * size})`}><rect width={size} height={size} className="cover" /><text x={size / 2} y={size / 2 + 12} textAnchor="middle">?</text></g>
      ))}
    </svg>
  );
}
export const pictureName = (rounds: number) => SCENES[pictureOf(rounds).picture % SCENES.length].name;
