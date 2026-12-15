import { localDateOf } from '@/core/time/local-date';
import { getMeta } from '@/db/meta';
import type { CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';

/** The one-time "First share" badge (0 XP: sharing is never paid in XP, GAMIFICATION §1). */
export function shareHandlers({
  db,
  clock,
  commit,
  writable,
}: BackgroundContext): Pick<CommandHandlers, 'share.recorded'> {
  return {
    'share.recorded': async (_payload, { opId }) => {
      await writable();
      const now = clock.now();
      const { result, writeSeq } = await commit(
        ['meta', 'milestones', 'achievements'],
        async () => {
          if (await db.milestones.get('first-share')) {
            return false;
          }
          const deviceId = (await getMeta(db, 'deviceId')) ?? '';
          await db.milestones.put({ id: 'first-share', at: now });
          if (!(await db.achievements.get('first-share'))) {
            await db.achievements.put({
              id: 'first-share',
              unlockedAt: now,
              localDate: localDateOf(now, clock.timeZone()),
              deviceId,
            });
          }
          return true;
        },
        opId,
      );
      return { firstShare: result, writeSeq };
    },
  };
}
