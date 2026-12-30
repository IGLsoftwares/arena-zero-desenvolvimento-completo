import { createContext, useContext } from 'react';
import type { ArcadeStage, CustomCharacter, Difficulty, FighterLoadout, MatchStart, SimState } from '@arena-zero/shared';
import type { Game } from '../game/Game';
import type { MatchKind, TrainingOptions } from '../game/match/MatchController';
import type { Settings } from '../services/settings';

export type SelectMode = 'arcade' | 'versus' | 'cpu' | 'training' | 'survival' | 'online';

export type Screen =
  | { id: 'menu' }
  | { id: 'select'; mode: SelectMode }
  | { id: 'vs' }
  | { id: 'fight' }
  | { id: 'results' }
  | { id: 'ending' }
  | { id: 'creator'; edit?: CustomCharacter }
  | { id: 'roster' }
  | { id: 'settings' }
  | { id: 'profile' }
  | { id: 'online' }
  | { id: 'tutorial' }
  | { id: 'exit' };

export interface FightSetup {
  kind: MatchKind;
  loadouts: [FighterLoadout, FighterLoadout];
  arenaId: string;
  difficulty: Difficulty;
  sides: ['human' | 'ai' | 'human2' | 'dummy', 'human' | 'ai' | 'human2' | 'dummy'];
  roundsToWin?: number;
  roundSeconds?: number;
  training?: TrainingOptions;
  online?: MatchStart;
}

export interface ArcadeRun {
  player: FighterLoadout;
  difficulty: Difficulty;
  ladder: ArcadeStage[];
  stage: number;
  score: number;
  lastScore?: number;
  continues: number;
}

export interface SurvivalRun {
  player: FighterLoadout;
  difficulty: Difficulty;
  wins: number;
  hp: number;
}

export interface LastResult {
  state: SimState;
  setup: FightSetup;
  xp: number;
  scoreTotal?: number;
  breakdown?: [string, number][];
  onlineReason?: string;
  ratingChange?: number;
}

export interface AppCtx {
  game: Game;
  settings: Settings;
  setSettings: (s: Settings) => void;
  go: (s: Screen) => void;
  toast: (msg: string) => void;
  sfx: (name: string) => void;
  beginFight: (setup: FightSetup) => void;
  arcade: ArcadeRun | null;
  setArcade: (a: ArcadeRun | null) => void;
  survival: SurvivalRun | null;
  setSurvival: (s: SurvivalRun | null) => void;
  setup: FightSetup | null;
  result: LastResult | null;
  setResult: (r: LastResult | null) => void;
  /** loadouts escolhidos por último (atalhos de "jogar de novo") */
  lastSelect: { p1?: FighterLoadout; p2?: FighterLoadout; arena?: string; difficulty?: Difficulty };
}

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('Contexto do app ausente');
  return c;
}
