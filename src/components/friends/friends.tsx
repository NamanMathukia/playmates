'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { UserRoundPlus, Users } from 'lucide-react';
import { requestJson } from '@/core/multiplayer/http-client';
import { messageFor } from '@/components/feedback/state';

type Person = {
  id: string;
  username: string;
  status: 'friend' | 'received' | 'sent';
};
type Invite = { id: string; username: string; game: string; room: string };
type Snapshot = { code: string; people?: Person[]; invites?: Invite[] };
type Command =
  | { op: 'request'; username: string }
  | {
      op: 'accept' | 'remove' | 'join_invite' | 'dismiss_invite';
      target: string;
    }
  | { op: 'invite'; target: string; roomCode: string };
const FriendsContext = createContext<{
  open: (code?: string) => void;
  unread: number;
} | null>(null);

export function FriendsButton({ roomCode }: { roomCode?: string }) {
  const friends = useContext(FriendsContext);
  if (!friends) return null;
  const Icon = roomCode ? UserRoundPlus : Users;
  return (
    <button
      className="button outline compact"
      onClick={() => friends.open(roomCode)}
      aria-label={
        roomCode
          ? 'Invite friends'
          : 'Friends' +
            (friends.unread ? ', ' + friends.unread + ' pending' : '')
      }
    >
      <Icon size={16} aria-hidden="true" />
      {roomCode ? 'Invite Friends' : 'Friends'}
      {!roomCode && friends.unread > 0 && (
        <span aria-hidden="true">{friends.unread}</span>
      )}
    </button>
  );
}

export function FriendsProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const generation = useRef(0);
  const [snapshot, setSnapshot] = useState<Snapshot>({ code: 'LOADING' });
  const [roomCode, setRoomCode] = useState<string>();
  const [username, setUsername] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const people = snapshot.people ?? [];
  const invites = snapshot.invites ?? [];
  const incoming = people.filter((person) => person.status === 'received');
  const popup = invites.find((invite) => !hidden.includes(invite.id));

  useEffect(() => {
    let stopped = false;
    let reading = false;
    async function refresh() {
      if (reading || pending.current || document.visibilityState === 'hidden')
        return;
      reading = true;
      const version = generation.current;
      try {
        const data = await requestJson<Snapshot>('/api/friends');
        if (!stopped && version === generation.current)
          setSnapshot((previous) =>
            data.code === 'OK' || previous.code !== 'OK' ? data : previous,
          );
      } catch {
        if (!stopped && version === generation.current)
          setSnapshot((previous) =>
            previous.code === 'OK' ? previous : { code: 'UNAVAILABLE' },
          );
      } finally {
        reading = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  async function send(command: Command) {
    if (pending.current) return;
    pending.current = true;
    generation.current++;
    setBusy(true);
    setNotice('');
    try {
      const result = await requestJson<{
        code: string;
        roomCode?: string;
        status?: string;
      }>('/api/friends', command);
      if (command.op === 'join_invite' && result.roomCode) {
        if (result.code === 'JOINED' || result.code === 'ALREADY_MEMBER') {
          setSnapshot((previous) => ({
            ...previous,
            invites: previous.invites?.filter(
              (invite) => invite.id !== command.target,
            ),
          }));
          dialog.current?.close();
          router.push(
            '/room/' +
              result.roomCode +
              (result.status === 'playing' ? '/play' : '/lobby'),
          );
          return;
        }
      }
      if (result.code === 'OK') {
        if (command.op === 'request') {
          setUsername('');
          setNotice('Friend request saved.');
        }
        if (command.op === 'invite') setNotice('Invite sent.');
        const next = await requestJson<Snapshot>('/api/friends');
        if (next.code === 'OK') setSnapshot(next);
      } else {
        setNotice(
          command.op === 'request' && result.code === 'INVALID_INPUT'
            ? 'Use the exact username of another PlayMates player.'
            : messageFor(result.code),
        );
      }
    } catch {
      setNotice(messageFor('UNAVAILABLE'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function open(code?: string) {
    setRoomCode(code);
    setNotice('');
    dialog.current?.showModal();
  }

  return (
    <FriendsContext.Provider
      value={{ open, unread: incoming.length + invites.length }}
    >
      {children}
      {popup && (
        <aside
          className="friend-invite-popup form-panel"
          aria-label="Game invitation"
        >
          <p role="status">
            <strong>{popup.username}</strong> invited you to play {popup.game}{' '}
            in {popup.room}.
          </p>
          {notice && <p role="status">{notice}</p>}
          <div className="actions">
            <button
              className="button primary compact"
              disabled={busy}
              onClick={() => void send({ op: 'join_invite', target: popup.id })}
            >
              Join Game
            </button>
            <button
              className="button outline compact"
              onClick={() => {
                setHidden([...hidden, popup.id]);
                setNotice('');
              }}
            >
              Later
            </button>
          </div>
        </aside>
      )}
      <dialog
        ref={dialog}
        className="friend-dialog form-panel"
        aria-labelledby="friends-title"
      >
        <header className="section-top">
          <h2 id="friends-title">{roomCode ? 'Invite friends' : 'Friends'}</h2>
          <form method="dialog">
            <button className="button outline compact">Close</button>
          </form>
        </header>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            void send({ op: 'request', username });
          }}
        >
          <label>
            Friend’s username{' '}
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              minLength={3}
              maxLength={20}
              pattern="[A-Za-z0-9_]+"
            />
          </label>
          <button
            className="button outline compact"
            type="submit"
            disabled={busy}
          >
            Send Friend Request
          </button>
        </form>
        <p role="status">
          {notice ||
            (snapshot.code === 'LOADING'
              ? 'Loading friends…'
              : snapshot.code !== 'OK'
                ? 'Friends are currently unavailable.'
                : '')}
        </p>
        <h3>Friends list</h3>
        {snapshot.code === 'OK' && !people.length && (
          <p>Add a friend using their PlayMates username.</p>
        )}
        <ul className="friend-rows">
          {people.map((person) => (
            <li key={person.id}>
              <div>
                <strong>{person.username}</strong>
                {person.status === 'sent' && <small>Request sent</small>}
                {person.status === 'received' && <small>Friend request</small>}
              </div>
              <div className="actions">
                {person.status === 'received' && (
                  <button
                    className="button primary compact"
                    disabled={busy}
                    onClick={() =>
                      void send({ op: 'accept', target: person.id })
                    }
                  >
                    Accept
                  </button>
                )}
                {person.status === 'friend' && roomCode && (
                  <button
                    className="button primary compact"
                    disabled={busy}
                    onClick={() =>
                      void send({ op: 'invite', target: person.id, roomCode })
                    }
                  >
                    Invite
                  </button>
                )}
                <button
                  className="button outline compact"
                  disabled={busy}
                  onClick={() => void send({ op: 'remove', target: person.id })}
                >
                  {person.status === 'received'
                    ? 'Decline'
                    : person.status === 'sent'
                      ? 'Cancel'
                      : 'Remove'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {invites.length > 0 && (
          <>
            <h3>Game invites</h3>
            <ul className="friend-rows">
              {invites.map((invite) => (
                <li key={invite.id}>
                  <div>
                    <strong>{invite.game}</strong>
                    <small>
                      {invite.room} · from {invite.username}
                    </small>
                  </div>
                  <div className="actions">
                    <button
                      className="button primary compact"
                      disabled={busy}
                      onClick={() =>
                        void send({ op: 'join_invite', target: invite.id })
                      }
                    >
                      Join
                    </button>
                    <button
                      className="button outline compact"
                      disabled={busy}
                      onClick={() =>
                        void send({ op: 'dismiss_invite', target: invite.id })
                      }
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </dialog>
    </FriendsContext.Provider>
  );
}
