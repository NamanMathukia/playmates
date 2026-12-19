'use server';
import { z } from 'zod';
import { identity } from './auth';
import { database } from '@/lib/supabase/server';
export async function sendFeedback(_: string, form: FormData) {
  const user = await identity();
  if (!user) return 'Sign in to send feedback.';
  const message = z
    .string()
    .trim()
    .min(10)
    .max(1500)
    .safeParse(form.get('message'));
  if (!message.success) return 'Enter a message of 10–1,500 characters.';
  const { data, error } = await database().rpc('submit_feedback', {
    p_actor: user.id,
    p_message: message.data,
  });
  if (error) return 'Feedback could not be saved. Please try again.';
  return data ? 'Thanks. Your feedback was saved.' : 'Try again in a minute.';
}
