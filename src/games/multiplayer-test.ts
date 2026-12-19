import { z } from 'zod';
const config = z
  .object({ target: z.number().int().min(5).max(100).default(20) })
  .strict();
export const counterState = z.object({
  count: z.number().int().nonnegative(),
  target: z.number().int().min(5).max(100),
  contributions: z.record(z.string(), z.number().int().positive()),
});
export const counterAction = z
  .object({ type: z.literal('increment') })
  .strict();
type State = z.infer<typeof counterState>;
export const counter = {
  config,
  state: counterState,
  action: counterAction,
  initial(settings: z.infer<typeof config>): State {
    return { count: 0, target: settings.target, contributions: {} };
  },
  apply(
    state: State,
    _action: z.infer<typeof counterAction>,
    { actor }: { actor: string },
  ): State {
    if (state.count >= state.target) return state;
    return {
      ...state,
      count: state.count + 1,
      contributions: {
        ...state.contributions,
        [actor]: (state.contributions[actor] ?? 0) + 1,
      },
    };
  },
  publicState: ({ count, target }: State) => ({
    count,
    target,
    complete: count === target,
  }),
  privateState: (state: State, player: string) => ({
    contribution: state.contributions[player] ?? 0,
  }),
  result: ({ count, target }: State) => (count === target ? { count } : null),
};
