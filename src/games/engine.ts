import 'server-only';
import { z } from 'zod';
import { doTeenPanch } from './do-teen-panch/definition';
import { sattiAtthi } from './satti-atthi/definition';
import { mendikot } from './mendikot/definition';
import { bluff } from './bluff/definition';
import { mangoose } from './mangoose/definition';
import { poker } from './poker/definition';
import { teenPatti } from './teen-patti/definition';
import { rummy } from './rummy/definition';
import { counter } from './multiplayer-test';
export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };
type Context = {
  actor: string;
  players: string[];
  host?: string;
  seats?: {
    id: string;
    seat: number;
    name?: string;
    inheritsStack?: boolean;
    botDifficulty?: string | null;
  }[];
  capacity?: number;
};
type Definition<C, S extends Json, A extends { type: string }> = {
  config: z.ZodType<C>;
  state: z.ZodType<S>;
  action: z.ZodType<A>;
  initial(config: C, context: Context): S;
  apply(state: S, action: A, context: Context): S | null;
  publicState(state: S): Json;
  privateState(state: S, player: string): Json;
  result(state: S): Json;
};
export function defineGame<C, S extends Json, A extends { type: string }>(
  definition: Definition<C, S, A>,
) {
  function project(state: S, context: Context) {
    return {
      state,
      publicState: definition.publicState(state),
      privateStates: Object.fromEntries(
        context.players.map((player) => [
          player,
          definition.privateState(state, player),
        ]),
      ),
      result: definition.result(state),
    };
  }
  return {
    config: definition.config,
    start(config: unknown, context: Context) {
      return project(
        definition.initial(definition.config.parse(config), context),
        context,
      );
    },
    transition(state: unknown, input: unknown, context: Context) {
      const action = definition.action.safeParse(input);
      if (!action.success) return null;
      const parsed = definition.state.parse(state);
      const next = definition.apply(parsed, action.data, context);
      return next === null
        ? null
        : { ...project(next, context), action: action.data };
    },
  };
}
export const gameEngines: Readonly<
  Record<string, ReturnType<typeof defineGame>>
> = {
  'multiplayer-test': defineGame(counter),
  'do-teen-panch': defineGame(doTeenPanch),
  'satti-atthi': defineGame(sattiAtthi),
  mendikot: defineGame(mendikot),
  bluff: defineGame(bluff),
  rummy: defineGame(rummy),
  'teen-patti': defineGame(teenPatti),
  poker: defineGame(poker),
  mangoose: defineGame(mangoose),
};
