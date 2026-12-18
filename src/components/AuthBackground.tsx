"use client";

interface AuthBackgroundProps {
  dark?: boolean;
}

export function AuthBackground({ dark = false }: AuthBackgroundProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Subtle ambient corner radial glows */}
      <div
        className={`absolute -left-24 -top-24 h-96 w-96 rounded-full blur-3xl ${
          dark
            ? "bg-blue-500/10"
            : "bg-sky-200/35 dark:bg-blue-500/10"
        }`}
      />
      <div
        className={`absolute -bottom-28 -right-24 h-96 w-96 rounded-full blur-3xl ${
          dark
            ? "bg-amber-400/8"
            : "bg-amber-200/25 dark:bg-amber-400/8"
        }`}
      />
      <div
        className={`absolute left-12 top-1/2 h-64 w-64 -translate-y-1/2 rounded-full blur-3xl ${
          dark
            ? "bg-amber-500/6"
            : "bg-amber-100/40 dark:bg-amber-500/6"
        }`}
      />

      {/* Topographic waves, organic corner layers, & halftone dots */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className={`h-full w-full transition-opacity duration-300 ${
          dark ? "opacity-55" : "opacity-85 dark:opacity-55"
        }`}
      >
        <defs>
          <pattern
            id="auth-halftone-dots"
            x="0"
            y="0"
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="3" cy="3" r="1.5" fill="#93C5FD" opacity="0.45" />
          </pattern>

          <radialGradient id="auth-dots-mask-tr" cx="76%" cy="24%" r="22%">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id="auth-mask-tr">
            <rect width="1440" height="900" fill="url(#auth-dots-mask-tr)" />
          </mask>

          <radialGradient id="auth-dots-mask-bl" cx="24%" cy="76%" r="22%">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id="auth-mask-bl">
            <rect width="1440" height="900" fill="url(#auth-dots-mask-bl)" />
          </mask>
        </defs>

        {/* Subtle halftone dot matrices along inner curves */}
        <rect
          width="1440"
          height="900"
          fill="url(#auth-halftone-dots)"
          mask="url(#auth-mask-tr)"
          opacity={dark ? 0.35 : 0.45}
        />
        <rect
          width="1440"
          height="900"
          fill="url(#auth-halftone-dots)"
          mask="url(#auth-mask-bl)"
          opacity={dark ? 0.35 : 0.45}
        />

        {/* Top-left soft mist wash & delicate contour lines */}
        <path
          d="M 0,0 L 420,0 C 390,95 315,155 245,215 C 175,275 80,295 0,340 Z"
          fill={dark ? "#1E3A8A" : "#DBEAFE"}
          opacity={dark ? 0.14 : 0.35}
        />
        <g
          fill="none"
          stroke={dark ? "#60A5FA" : "#94A3B8"}
          strokeWidth="1.2"
          opacity={dark ? 0.16 : 0.22}
        >
          <path d="M -20,255 C 85,235 165,205 225,135 C 275,75 305,25 360,-10" />
          <path d="M -20,295 C 105,270 195,235 260,155 C 315,90 350,35 415,-10" />
          <path d="M -20,335 C 125,305 225,260 295,175 C 355,105 395,45 470,-10" />
          <path d="M -20,375 C 145,340 255,285 330,195 C 395,120 440,55 525,-10" />
        </g>

        {/* Bottom-right soft mist wash & delicate contour lines */}
        <path
          d="M 1440,900 L 980,900 C 1020,805 1110,745 1195,690 C 1275,638 1365,610 1440,555 Z"
          fill={dark ? "#1E3A8A" : "#DBEAFE"}
          opacity={dark ? 0.14 : 0.35}
        />
        <g
          fill="none"
          stroke={dark ? "#60A5FA" : "#94A3B8"}
          strokeWidth="1.2"
          opacity={dark ? 0.16 : 0.22}
        >
          <path d="M 1460,620 C 1350,645 1265,680 1200,750 C 1145,810 1110,865 1050,910" />
          <path d="M 1460,580 C 1330,610 1235,650 1165,730 C 1105,795 1065,855 995,910" />
          <path d="M 1460,540 C 1310,575 1205,620 1130,710 C 1065,785 1020,845 940,910" />
          <path d="M 1460,500 C 1290,540 1175,590 1095,690 C 1025,775 975,835 885,910" />
        </g>

        {/* Top-right layered organic wave corner (subtle navy, blue, warm gold) */}
        <path
          d="M 920,-10 C 965,85 1045,155 1135,215 C 1220,272 1335,345 1450,395 L 1450,-10 Z"
          fill={dark ? "#1D4ED8" : "#BFDBFE"}
          opacity={dark ? 0.14 : 0.34}
        />
        <path
          d="M 1015,-10 C 1040,90 1105,175 1185,235 C 1265,295 1365,345 1450,365 L 1450,-10 Z"
          fill={dark ? "#F59E0B" : "#E5B46C"}
          opacity={dark ? 0.14 : 0.32}
        />
        <path
          d="M 1085,-10 C 1110,85 1165,165 1245,215 C 1315,260 1390,295 1450,310 L 1450,-10 Z"
          fill={dark ? "#2563EB" : "#2563EB"}
          opacity={dark ? 0.18 : 0.22}
        />
        <path
          d="M 1160,-10 C 1185,75 1235,140 1305,180 C 1360,212 1410,235 1450,245 L 1450,-10 Z"
          fill={dark ? "#0F172A" : "#0B1F3A"}
          opacity={dark ? 0.45 : 0.28}
        />
        <path
          d="M 870,-10 C 920,105 1010,195 1115,265 C 1215,332 1340,395 1450,435"
          fill="none"
          stroke={dark ? "#60A5FA" : "#1E3A8A"}
          strokeWidth="1.2"
          opacity={dark ? 0.22 : 0.18}
        />

        {/* Bottom-left layered organic wave corner */}
        <path
          d="M 520,910 C 475,815 395,745 305,685 C 220,628 105,555 -10,505 L -10,910 Z"
          fill={dark ? "#1D4ED8" : "#BFDBFE"}
          opacity={dark ? 0.14 : 0.34}
        />
        <path
          d="M 425,910 C 400,810 335,725 255,665 C 175,605 75,555 -10,535 L -10,910 Z"
          fill={dark ? "#F59E0B" : "#E5B46C"}
          opacity={dark ? 0.14 : 0.32}
        />
        <path
          d="M 355,910 C 330,815 275,735 195,685 C 125,640 50,605 -10,590 L -10,910 Z"
          fill={dark ? "#2563EB" : "#2563EB"}
          opacity={dark ? 0.18 : 0.22}
        />
        <path
          d="M 280,910 C 255,825 205,760 135,720 C 80,688 30,665 -10,655 L -10,910 Z"
          fill={dark ? "#0F172A" : "#0B1F3A"}
          opacity={dark ? 0.45 : 0.28}
        />
        <path
          d="M 570,910 C 520,795 430,705 325,635 C 225,568 100,505 -10,465"
          fill="none"
          stroke={dark ? "#60A5FA" : "#1E3A8A"}
          strokeWidth="1.2"
          opacity={dark ? 0.22 : 0.18}
        />

        {/* Delicate floating organic pebbles */}
        <path
          d="M 235,345 C 255,332 285,340 292,360 C 299,380 282,402 258,404 C 234,406 218,386 220,368 C 222,355 227,350 235,345 Z"
          fill={dark ? "#60A5FA" : "#BFDBFE"}
          opacity={dark ? 0.16 : 0.35}
        />
        <path
          d="M 1165,515 C 1185,502 1215,510 1222,530 C 1229,550 1212,572 1188,574 C 1164,576 1148,556 1150,538 C 1152,525 1157,520 1165,515 Z"
          fill={dark ? "#60A5FA" : "#BFDBFE"}
          opacity={dark ? 0.16 : 0.35}
        />
      </svg>
    </div>
  );
}
