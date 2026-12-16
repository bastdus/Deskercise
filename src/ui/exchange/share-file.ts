import type { Exercise, Program } from '@/core/schemas/library';
import { appVersion } from '@/platform/runtime';
import { downloadText } from '@/ui/lib/download';

/**
 * Save one program (with its exercises) or one exercise as a share file, from a row's menu. The
 * export code carries the schemas (Zod): it loads only when someone shares.
 */
export async function shareFile(
  item: { program: Program; exercisesById: ReadonlyMap<string, Exercise> } | { exercise: Exercise },
): Promise<string> {
  const { exportExercises, exportPrograms } = await import('@/core/exchange/export');
  const options = { appVersion: appVersion(), now: Date.now() };
  const file =
    'program' in item
      ? exportPrograms([item.program], item.exercisesById, options)
      : exportExercises([item.exercise], options);
  await downloadText(file.fileName, file.text);
  return file.fileName;
}
