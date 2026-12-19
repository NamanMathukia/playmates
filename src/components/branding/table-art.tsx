import { useId } from 'react';
type Seat = {
  x: number;
  y: number;
  color: string;
  ink: string;
  hair: string;
  shirt: string;
  kind: number;
};
const seats: Seat[] = [
  {
    x: 176,
    y: 147,
    color: '#ffb096',
    ink: '#87453c',
    hair: '#46203d',
    shirt: '#da75f3',
    kind: 0,
  },
  {
    x: 427,
    y: 142,
    color: '#efb37e',
    ink: '#704735',
    hair: '#241a35',
    shirt: '#96e8d9',
    kind: 1,
  },
  {
    x: 119,
    y: 322,
    color: '#bf8162',
    ink: '#553040',
    hair: '#24182e',
    shirt: '#ffd976',
    kind: 2,
  },
  {
    x: 486,
    y: 310,
    color: '#f4baa5',
    ink: '#87453c',
    hair: '#323253',
    shirt: '#8c9bff',
    kind: 3,
  },
];
function Friend({ x, y, color, ink, hair, shirt, kind }: Seat) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <circle cy="3" r="44" fill="#100c1a" stroke={shirt} strokeWidth="2" />
      <circle cy="3" r="38" fill={shirt} opacity=".32" />
      <path
        d="M-30 30Q-24 15 0 15Q24 15 30 30Q17 47 0 47Q-17 47-30 30"
        fill={shirt}
        stroke="#181024"
        strokeWidth="2"
      />
      {kind === 2 && (
        <path
          d="M-25 10Q-42-28-17-26Q-13-43 1-32Q20-43 26-20Q42-20 23 16Z"
          fill={hair}
        />
      )}
      <rect
        x="-20"
        y="-26"
        width="40"
        height="51"
        rx="18"
        fill={color}
        stroke="#251830"
        strokeWidth="2"
      />
      {kind === 0 ? (
        <path
          d="M-21 5Q-31-26-12-29Q9-39 24-24L24-8Q11-3 3-20Q-5-8-17-12Z"
          fill={hair}
        />
      ) : kind === 1 ? (
        <path
          d="M-23 1Q-31-38-7-29Q4-40 23-25Q32-18 19-5L15-17Q-3-7-18-14Z"
          fill={hair}
        />
      ) : kind === 3 ? (
        <path
          d="M-23 9Q-32-34-1-33Q30-35 23 5L17-11Q0-6-13-20L-17 7Z"
          fill={hair}
        />
      ) : (
        <path d="M-21-5Q-22-35 2-31Q23-29 22-8L13-16Q-3-8-21-14Z" fill={hair} />
      )}
      <path
        d="M-12 2h2m20 0h2M-4 12q4 5 8 0"
        stroke={ink}
        strokeWidth="2.8"
        strokeLinecap="round"
        fill="none"
      />
      {kind === 3 && (
        <path
          d="M-22-1h44M-17-3h12v9h-10zm22 0h12L15 6H5z"
          fill="none"
          stroke="#413354"
          strokeWidth="1.5"
        />
      )}
      <circle
        cx="32"
        cy="36"
        r="7"
        fill="#b7faab"
        stroke="#181024"
        strokeWidth="3"
      />
    </g>
  );
}
export function TableArt({ packed = false }: { packed?: boolean }) {
  const id = useId();
  return (
    <svg
      className="table-art"
      viewBox="0 0 600 440"
      role="img"
      aria-label={
        packed
          ? 'Four friends at a full game table, with a fifth friend waiting'
          : 'Four friends connected to a shared game table'
      }
    >
      <defs>
        <pattern
          id={id}
          x="0"
          y="0"
          width="21"
          height="21"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2" cy="2" r="1.2" fill="#9b78db" opacity=".26" />
        </pattern>
        <radialGradient id={id + 'glow'}>
          <stop stopColor="#463168" />
          <stop offset="1" stopColor="#191225" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse
        cx="301"
        cy="226"
        rx="295"
        ry="207"
        fill={'url(#' + id + 'glow)'}
      />
      <rect
        x="53"
        y="33"
        width="506"
        height="365"
        rx="56"
        fill={'url(#' + id + ')'}
      />
      <ellipse
        cx="302"
        cy="246"
        rx="222"
        ry="145"
        fill="none"
        stroke="#674d91"
        strokeDasharray="3 9"
      />
      <ellipse
        cx="302"
        cy="246"
        rx="185"
        ry="120"
        fill="none"
        stroke="#694c96"
        opacity=".55"
      />
      <path
        d="M176 147 300 234 427 142M119 322 300 234 486 310"
        stroke="#c2a1ff"
        strokeWidth="2.5"
        strokeDasharray="5 7"
        fill="none"
      />
      <ellipse cx="301" cy="275" rx="118" ry="34" fill="#100b19" opacity=".5" />
      <path
        d="M194 234v14c0 29 48 53 107 53s107-24 107-53v-14"
        fill="#53328f"
        stroke="#100b19"
        strokeWidth="4"
      />
      <ellipse
        cx="301"
        cy="232"
        rx="107"
        ry="52"
        fill="#ab85ff"
        stroke="#100b19"
        strokeWidth="4"
      />
      <ellipse
        cx="301"
        cy="231"
        rx="91"
        ry="38"
        fill="#7652c4"
        stroke="#e5d3ff"
        strokeWidth="2"
        strokeDasharray="6 6"
      />
      <g transform="translate(285 223) rotate(-19)">
        <rect
          x="-18"
          y="-26"
          width="36"
          height="50"
          rx="6"
          fill="#ffb097"
          stroke="#251437"
          strokeWidth="3"
        />
        <path d="M0-8 9 3 0 14-9 3Z" fill="#943841" />
      </g>
      <g transform="translate(315 217) rotate(14)">
        <rect
          x="-18"
          y="-26"
          width="36"
          height="50"
          rx="6"
          fill="#fff0db"
          stroke="#251437"
          strokeWidth="3"
        />
        <path d="M0 12C-24-3-8-16 0-6 8-16 24-3 0 12" fill="#be5878" />
      </g>
      <g className="float-a" transform="translate(313 91) rotate(15)">
        <rect
          x="-24"
          y="-24"
          width="48"
          height="48"
          rx="12"
          fill="#dcfa92"
          stroke="#20142c"
          strokeWidth="4"
        />
        <path
          d="M-11-11h1m20 0h1M0 0h1m-12 11h1m20 0h1"
          stroke="#302841"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </g>
      <g className="float-b" transform="translate(523 205) rotate(19)">
        <rect
          x="-17"
          y="-23"
          width="34"
          height="46"
          rx="6"
          fill="#ff936f"
          stroke="#20142c"
          strokeWidth="3"
        />
        <path d="M0-11 10 0 0 11-10 0Z" fill="#50213c" />
      </g>
      <g className="float-c" transform="translate(239 341) rotate(-19)">
        <ellipse
          rx="27"
          ry="12"
          fill="#51a995"
          stroke="#20142c"
          strokeWidth="3"
        />
        <ellipse
          cy="-5"
          rx="27"
          ry="12"
          fill="#a4f6dc"
          stroke="#20142c"
          strokeWidth="3"
        />
        <ellipse
          cy="-5"
          rx="13"
          ry="5"
          fill="none"
          stroke="#429b8b"
          strokeWidth="2"
        />
      </g>
      <path
        d="M86 218v27m-13-14h26m361-141v20m-10-10h20M379 346v26m-13-13h26"
        stroke="#ffd68b"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="m246 108 5 10 10 5-10 5-5 10-5-10-10-5 10-5zm182 223 4 8 8 4-8 4-4 8-4-8-8-4 8-4z"
        fill="#edacff"
      />
      <circle cx="121" cy="96" r="3" fill="#ffb292" />
      <circle cx="361" cy="128" r="3" fill="#b4a4fd" />
      <circle cx="540" cy="260" r="3" fill="#ffa18f" />
      <circle cx="171" cy="379" r="3" fill="#b4a4fd" />
      {seats.map((seat) => (
        <Friend key={seat.kind} {...seat} />
      ))}
      {packed && (
        <Friend
          x={433}
          y={391}
          color="#c98762"
          hair="#382745"
          ink="#613442"
          shirt="#ffa58e"
          kind={2}
        />
      )}
    </svg>
  );
}
