import type { Game } from '@/games/catalogue';

const palettes = {
  mangoose: ['#482938', '#ffb480', '#fff2d7', '#522137', '♣'],
  bluff: ['#321c53', '#ad81fa', '#f3d3ff', '#180e32', '♠'],
  mendikot: ['#153c3a', '#8ce6ba', '#dcf9a4', '#133e39', '♦'],
  poker: ['#154039', '#91e3ad', '#fff0bb', '#163c38', '♠'],
  rummy: ['#612a49', '#ffa283', '#ffe5ae', '#772c49', '♥'],
  judgement: ['#322950', '#a4a3fd', '#ece0ff', '#39276e', '♣'],
  panch: ['#1c4136', '#a4e0a2', '#fff0cc', '#642d54', '♥'],
  lab: ['#433527', '#f6cb72', '#fff1a4', '#4b3831', '✦'],
} as const;
export function GameArt({ art }: { art: Game['art'] }) {
  if (art === 'panch' || art === 'satti')
    return (
      <svg className="game-art" aria-hidden="true" viewBox="0 0 320 166">
        <rect width="320" height="166" fill="#163b33" />
        <ellipse
          cx="160"
          cy="84"
          rx="137"
          ry="64"
          fill="none"
          stroke="#85bd91"
          strokeDasharray="4 7"
        />
        <text x="24" y="104" fill="#b5e5a9" fontSize="34" fontWeight="800">
          {art === 'satti' ? '7' : '2'}
        </text>
        <text x="269" y="84" fill="#d7b5fa" fontSize="34" fontWeight="800">
          {art === 'satti' ? '8' : '5'}
        </text>
        {art === 'panch' && (
          <text x="153" y="149" fill="#ffd891" fontSize="23" fontWeight="800">
            3
          </text>
        )}
        <g transform="translate(105 32) rotate(-15)">
          <rect width="72" height="95" rx="10" fill="#fff3dc" />
          <text x="15" y="60" fontSize="33" fill="#a83154">
            7♥
          </text>
        </g>
        <g transform="translate(163 16) rotate(15)">
          <rect width="72" height="95" rx="10" fill="#ebdcff" />
          <text x="15" y="60" fontSize="33" fill="#281639">
            7♠
          </text>
        </g>
      </svg>
    );
  const [background, pop, paper, ink, suit] = palettes[art];
  return (
    <svg viewBox="0 0 320 166" aria-hidden="true" className="game-art">
      <rect width="320" height="166" fill={background} />
      {[29, 48, 67, 86, 105, 124].map((radius) => (
        <circle
          key={radius}
          cx="160"
          cy="89"
          r={radius}
          fill="none"
          stroke={pop}
          opacity=".19"
        />
      ))}
      <path
        d="M30 43h25m-12-12v25M267 122h20m-10-10v20"
        stroke={pop}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="m264 36 4 8 8 4-8 4-4 8-4-8-8-4 8-4zM68 104l4 8 8 4-8 4-4 8-4-8-8-4 8-4z"
        fill={pop}
      />
      <g transform="translate(119 87) rotate(-20)">
        <rect
          x="-33"
          y="-47"
          width="66"
          height="94"
          rx="8"
          fill={pop}
          stroke={ink}
          strokeWidth="3"
        />
        <rect
          x="-25"
          y="-39"
          width="50"
          height="78"
          rx="4"
          fill="none"
          stroke={ink}
          opacity=".65"
        />
        <text textAnchor="middle" y="12" fontSize="38" fill={ink}>
          ✧
        </text>
      </g>
      <g transform="translate(184 80) rotate(15)">
        <rect
          x="-35"
          y="-49"
          width="70"
          height="98"
          rx="8"
          fill={paper}
          stroke={ink}
          strokeWidth="3"
        />
        <text x="-25" y="-26" fill={ink} fontSize="16" fontWeight="700">
          {suit}
        </text>
        <text textAnchor="middle" y="21" fontSize="66" fill={ink}>
          {suit}
        </text>
        <text x="22" y="41" fill={ink} fontSize="12">
          {suit}
        </text>
      </g>
      <circle cx="228" cy="42" r="3" fill={pop} />
      <circle cx="90" cy="136" r="3" fill={paper} />
    </svg>
  );
}
