import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
const copy: Record<string, [string, string]> = {
  ROOM_NOT_FOUND: [
    'We couldn’t find that table.',
    'Check the room code or ask your host for a fresh link.',
  ],
  INVALID_INVITE: [
    'That invite looks off.',
    'Check the room code or open the original link.',
  ],
  ROOM_EXPIRED: [
    'This invite has expired.',
    'Ask your host for a new invite or start a room of your own.',
  ],
  GAME_STARTED: [
    'This game is underway.',
    'Ask your mates to send a fresh invite once they return to the lobby.',
  ],
  ROOM_CLOSED: [
    'This table has closed.',
    'Join another table or host a new one.',
  ],
  ACCESS_DENIED: [
    'You don’t have a seat here.',
    'Open an invite from your host to join the room.',
  ],
  PLAYER_REMOVED: [
    'Your seat was removed.',
    'You can join another room or host your own table.',
  ],
  AUTH_REQUIRED: [
    'Your player session has ended.',
    'Your sign-in session has ended.',
  ],
  GAME_UNAVAILABLE: [
    'This game isn’t available.',
    'Explore the game shelf for more options.',
  ],
  NOT_READY: [
    'The table isn’t ready yet.',
    'Reach the minimum player count and have everyone ready up.',
  ],
  RATE_LIMITED: ['Give it a moment.', 'Try again in about a minute.'],
  ROOM_LIMIT: [
    'You’re already hosting several tables.',
    'Leave a room before you create another one.',
  ],
  INVALID_INPUT: [
    'Check your details.',
    'Some of the information you entered is outside the supported range.',
  ],
  INVALID_ACTION: [
    'That action isn’t valid.',
    'Check the session and try again.',
  ],
  GAME_COMPLETE: [
    'You reached the target.',
    'The host can return everyone to the lobby.',
  ],
  SESSION_CHANGED: [
    'The session has changed.',
    'Refresh your connection to load the current session.',
  ],
  MANGOOSE_EXPIRED: [
    'Mangoose call expired',
    'That accusation window has closed. No penalty was applied.',
  ],
  CONFLICT: [
    'The table changed while you were acting.',
    'Try again with the latest room state.',
  ],
  BOTS_SETUP_REQUIRED: [
    'Online bots need the room-bots database migration. Ask the app administrator to apply it.',
    'Try Add Bot again after the database update.',
  ],
  UNAVAILABLE: [
    'The table isn’t responding.',
    'Check your connection and try again.',
  ],
};
export const messageFor = (code: string) =>
  copy[code]?.[0] ?? 'Something went wrong.';
export function Loading({
  text = 'Getting the table ready…',
}: {
  text?: string;
}) {
  return (
    <div className="loading" role="status">
      <Image src="/branding/mark.svg" alt="" width={48} height={48} />
      <p>{text}</p>
    </div>
  );
}
export function RoomIssue({
  code,
  roomCode,
}: {
  code: string;
  roomCode?: string;
}) {
  const [title, body] = copy[code] ?? [
    'Something went wrong.',
    'Try again or head back to the game shelf.',
  ];
  return (
    <section className="center-stage wrap">
      <div className="state-mark">✦</div>
      <h1>{title}</h1>
      <p>{body}</p>
      <div className="actions">
        {code === 'AUTH_REQUIRED' ? (
          <Link
            className="button primary"
            href={'/login' + (roomCode ? '?next=/room/' + roomCode : '')}
          >
            Continue to PlayMates <ArrowRight size={17} />
          </Link>
        ) : (
          <Link className="button primary" href="/join">
            Join Another Room <ArrowRight size={17} />
          </Link>
        )}
        <Link className="button outline" href="/games">
          Explore Games
        </Link>
      </div>
    </section>
  );
}
