import { Logo } from '@/ui/components/Logo';
import { WinsScreen } from '@/ui/share/WinsScreen';

/** The share card composer on its own page, opened from the session window after a break. */
export function SharePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 p-6">
      <Logo />
      <WinsScreen />
    </main>
  );
}
