import {
  type GamificationRules,
  GamificationRulesSchema,
  type SchedulerRules,
  SchedulerRulesSchema,
} from '@/core/schemas/rules';
import gamification from '../../data/rules/gamification.json';
import scheduler from '../../data/rules/scheduler.json';

export interface Rules {
  gamification: GamificationRules;
  scheduler: SchedulerRules;
}

let cached: Rules | undefined;

/** The bundled rules, checked in CI and parsed again here (once per worker lifetime). */
export function loadRules(): Rules {
  cached ??= {
    gamification: GamificationRulesSchema.parse(gamification),
    scheduler: SchedulerRulesSchema.parse(scheduler),
  };
  return cached;
}
