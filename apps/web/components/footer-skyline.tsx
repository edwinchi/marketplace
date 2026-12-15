// Original silhouette drawn for MarketitNow: a mix of African and European city shapes (palms, a
// baobab, a domed mosque with minaret, office towers, stepped canal-house gables, a windmill).
// Purely decorative, so it is hidden from screen readers. fill="currentColor" lets the footer set
// the colour so the skyline flows straight into the green band below it.
export function FooterSkyline({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 110"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
      className={className}
      fill="currentColor"
    >
      {/* ground */}
      <rect x="0" y="104" width="1200" height="6" />

      {/* palm */}
      <path d="M38 104 L41 62 L44 62 L46 104 Z" />
      <path d="M42 62 C30 52 20 54 12 60 C22 52 34 52 42 60 C36 46 26 42 18 44 C30 38 40 46 43 58 C46 44 56 38 68 40 C58 42 50 48 45 59 C54 52 66 52 74 58 C64 54 52 54 42 62 Z" />

      {/* low market stalls */}
      <path d="M60 104 V88 H110 V104 Z M56 88 L85 78 L114 88 Z" />

      {/* towers */}
      <rect x="120" y="46" width="34" height="58" />
      <rect x="128" y="38" width="18" height="8" />
      <rect x="158" y="62" width="26" height="42" />
      <rect x="188" y="30" width="30" height="74" />
      <rect x="201" y="18" width="4" height="12" />

      {/* domed mosque with minaret */}
      <rect x="232" y="74" width="70" height="30" />
      <path d="M244 74 C244 50 290 50 290 74 Z" />
      <rect x="265" y="44" width="3" height="10" />
      <rect x="308" y="36" width="12" height="68" />
      <path d="M306 36 L314 22 L322 36 Z" />
      <rect x="306" y="56" width="16" height="3" />

      {/* baobab */}
      <path d="M352 104 C356 88 356 74 352 62 L372 62 C368 74 368 88 372 104 Z" />
      <path d="M340 62 C338 52 346 46 354 50 C356 40 368 40 370 50 C378 46 386 52 384 62 Z" />

      {/* mid-rise block */}
      <rect x="398" y="58" width="44" height="46" />
      <rect x="446" y="70" width="30" height="34" />

      {/* stepped canal-house gables */}
      <path d="M486 104 V64 H492 V58 H498 V52 H508 V58 H514 V64 H520 V104 Z" />
      <path d="M522 104 V60 H528 V54 H534 V48 H544 V54 H550 V60 H556 V104 Z" />
      <path d="M558 104 V66 L575 50 L592 66 V104 Z" />
      <path d="M594 104 V62 H600 V56 H606 V50 H616 V56 H622 V62 H628 V104 Z" />

      {/* windmill */}
      <path d="M660 104 L666 62 L680 62 L686 104 Z" />
      <path d="M664 62 L673 52 L682 62 Z" />
      <g transform="translate(673 58)">
        <rect x="-2" y="-40" width="4" height="40" transform="rotate(20)" />
        <rect x="-2" y="-40" width="4" height="40" transform="rotate(110)" />
        <rect x="-2" y="-40" width="4" height="40" transform="rotate(200)" />
        <rect x="-2" y="-40" width="4" height="40" transform="rotate(290)" />
      </g>

      {/* tall towers */}
      <rect x="712" y="24" width="28" height="80" />
      <path d="M712 24 L726 10 L740 24 Z" />
      <rect x="744" y="50" width="36" height="54" />
      <rect x="784" y="38" width="24" height="66" />

      {/* round tower */}
      <rect x="820" y="56" width="22" height="48" />
      <circle cx="831" cy="52" r="12" />
      <rect x="829" y="30" width="4" height="12" />

      {/* market stalls */}
      <path d="M856 104 V86 H904 V104 Z M852 86 L880 76 L908 86 Z" />

      {/* towers */}
      <rect x="918" y="44" width="30" height="60" />
      <rect x="952" y="60" width="38" height="44" />
      <rect x="994" y="34" width="22" height="70" />
      <rect x="1003" y="22" width="4" height="12" />

      {/* gables */}
      <path d="M1026 104 V64 H1032 V58 H1038 V52 H1048 V58 H1054 V64 H1060 V104 Z" />
      <path d="M1062 104 V68 L1078 54 L1094 68 V104 Z" />

      {/* palms */}
      <path d="M1120 104 L1123 60 L1126 60 L1128 104 Z" />
      <path d="M1124 60 C1112 50 1102 52 1094 58 C1104 50 1116 50 1124 58 C1118 44 1108 40 1100 42 C1112 36 1122 44 1125 56 C1128 42 1138 36 1150 38 C1140 40 1132 46 1127 57 C1136 50 1148 50 1156 56 C1146 52 1134 52 1124 60 Z" />
      <path d="M1170 104 L1172 74 L1174 74 L1176 104 Z" />
      <path d="M1173 74 C1165 68 1158 69 1153 73 C1160 67 1168 67 1173 72 C1176 64 1184 61 1192 63 C1184 65 1178 69 1174 73 Z" />
    </svg>
  );
}
