'use client';

import { MessageCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { requestJson } from '@/core/multiplayer/http-client';
import { messageFor } from '@/components/feedback/state';

type Message = { id: string; username: string; text: string };
type Response = { code: string; messages?: Message[] };

export function RoomChat({ code }: { code: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const generation = useRef(0);
  const sending = useRef(false);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = '/api/rooms/' + code + '/chat';
  useEffect(() => {
    if (!open) return;
    let stopped = false,
      reading = false;
    async function refresh() {
      if (reading || sending.current || document.visibilityState === 'hidden')
        return;
      reading = true;
      const version = generation.current;
      try {
        const data = await requestJson<Response>(url);
        if (!stopped && generation.current === version) {
          if (data.code === 'OK') {
            setMessages((previous) =>
              JSON.stringify(previous) === JSON.stringify(data.messages)
                ? previous
                : (data.messages ?? []),
            );
          } else {
            setError(messageFor(data.code));
          }
        }
      } catch {
        if (!stopped) setError(messageFor('UNAVAILABLE'));
      } finally {
        reading = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 2500);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [open, url]);
  useEffect(() => {
    if (open && list.current)
      list.current.scrollTop = list.current.scrollHeight;
  }, [open, messages]);
  return (
    <>
      <button
        type="button"
        className="button outline compact room-chat-button"
        onClick={() => {
          setError('');
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <MessageCircle size={16} aria-hidden="true" /> Chat
      </button>
      <dialog
        ref={dialog}
        className="form-panel room-chat-dialog"
        aria-label="Room chat"
        onClose={() => setOpen(false)}
      >
        <div className="section-top">
          <h2>Room chat</h2>
          <form method="dialog">
            <button className="button outline compact">Close</button>
          </form>
        </div>
        <p>
          Only players in this room can read messages. They disappear from chat
          after an hour.
        </p>
        <ol
          ref={list}
          className="room-chat-messages"
          role="log"
          aria-label="Messages"
        >
          {messages.map((message) => (
            <li key={message.id}>
              <strong>{message.username}</strong> {message.text}
            </li>
          ))}
        </ol>
        {error && <p role="alert">{error}</p>}
        <form
          className="actions"
          onSubmit={async (event) => {
            event.preventDefault();
            if (sending.current || !draft.trim()) return;
            sending.current = true;
            generation.current++;
            setBusy(true);
            setError('');
            try {
              const result = await requestJson<Response>(url, {
                message: draft.trim(),
              });
              if (result.code !== 'OK') setError(messageFor(result.code));
              else {
                setMessages(result.messages ?? []);
                setDraft('');
              }
            } catch {
              setError(messageFor('UNAVAILABLE'));
            } finally {
              sending.current = false;
              setBusy(false);
            }
          }}
        >
          <input
            aria-label="Message"
            placeholder="Message the table"
            value={draft}
            maxLength={240}
            onChange={(event) => setDraft(event.target.value)}
            required
          />
          <button
            className="button primary compact"
            disabled={busy || !draft.trim()}
          >
            Send
          </button>
        </form>
      </dialog>
    </>
  );
}
