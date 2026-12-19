'use client';
import { useActionState } from 'react';
import { sendFeedback } from '@/server/feedback';
import { Submit } from '@/components/ui/controls';
export function FeedbackForm() {
  const [status, action] = useActionState(sendFeedback, '');
  return (
    <form action={action} className="form-panel form-stack">
      <label htmlFor="feedback-message">Your message</label>
      <textarea
        id="feedback-message"
        name="message"
        rows={5}
        minLength={10}
        maxLength={1500}
        required
        className="rounded-lg border border-[#503e64] bg-[#17101f] p-3"
      />
      <Submit pending="Sending…">Send Feedback</Submit>
      {status && <p role="status">{status}</p>}
    </form>
  );
}
