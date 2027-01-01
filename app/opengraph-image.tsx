import { ImageResponse } from 'next/og';

export const alt = 'TERRA — Procedural World Generation Engine & 3D Atelier';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#231815',
          color: '#F5EFC6',
          padding: '56px 72px',
          position: 'relative',
          fontFamily: 'Georgia, serif',
        }}
      >
        {/* Subtle topographic contour backdrop */}
        <svg
          width="1200"
          height="630"
          viewBox="0 0 1200 630"
          fill="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
          }}
        >
          <defs>
            <radialGradient id="glow" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#4D0E12" stopOpacity="0.42" />
              <stop offset="55%" stopColor="#4A2E27" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#231815" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="1200" height="630" fill="url(#glow)" />
          <ellipse cx="600" cy="315" rx="460" ry="230" stroke="#A5BCD6" strokeOpacity="0.18" strokeWidth="1.2" />
          <ellipse cx="600" cy="315" rx="360" ry="178" stroke="#A5BCD6" strokeOpacity="0.24" strokeWidth="1.2" />
          <ellipse cx="600" cy="315" rx="265" ry="128" stroke="#F5EFC6" strokeOpacity="0.22" strokeWidth="1.2" />
          <ellipse cx="600" cy="315" rx="175" ry="84" stroke="#F5EFC6" strokeOpacity="0.28" strokeWidth="1.2" />
          <line x1="72" y1="96" x2="1128" y2="96" stroke="#F5EFC6" strokeOpacity="0.14" strokeWidth="1" />
          <line x1="72" y1="534" x2="1128" y2="534" stroke="#F5EFC6" strokeOpacity="0.14" strokeWidth="1" />
        </svg>

        {/* Top editorial header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 15,
            letterSpacing: '0.28em',
            textTransform: 'uppercase',
            color: '#A5BCD6',
            fontFamily: 'sans-serif',
          }}
        >
          <span>PROCEDURAL WORLD ENGINE</span>
          <span>LOCAL-FIRST · 3D ATELIER</span>
        </div>

        {/* Center brand lockup */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontSize: 132,
              fontWeight: 300,
              letterSpacing: '0.26em',
              color: '#F5EFC6',
              lineHeight: 1,
              marginLeft: '0.26em',
            }}
          >
            TERRA
          </div>
          <div
            style={{
              marginTop: 24,
              fontSize: 22,
              fontStyle: 'italic',
              color: '#A5BCD6',
              letterSpacing: '0.06em',
            }}
          >
            Deterministic geographies sculpted from pure mathematics.
          </div>
        </div>

        {/* Bottom Pantone palette bar & coordinates */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 14,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            color: 'rgba(245, 239, 198, 0.68)',
            fontFamily: 'sans-serif',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 14, height: 14, borderRadius: 999, backgroundColor: '#F5EFC6' }} />
            <div style={{ width: 14, height: 14, borderRadius: 999, backgroundColor: '#A5BCD6' }} />
            <div style={{ width: 14, height: 14, borderRadius: 999, backgroundColor: '#4D0E12' }} />
            <div style={{ width: 14, height: 14, borderRadius: 999, backgroundColor: '#4A2E27' }} />
          </div>
          <span>EROSION · HYDROLOGY · BIOMES · 3D EXPORT</span>
        </div>
      </div>
    ),
    size
  );
}
