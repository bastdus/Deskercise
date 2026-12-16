import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mascotStage } from '@/core/gamification/mascot';
import { mascotTree, svgString } from '@/core/mascot/svg-tree';
import { SHARE_FORMATS, type ShareFormat, TEXT_LIMITS } from '@/core/schemas/vocabulary';
import { finalText, intentUrl, normaliseInstance, SHARE_TARGETS, type ShareTarget } from '@/core/share/intents';
import { CARD_SIZES, CARD_THEMES, type CardStat, type CardTheme, layoutCard, THEME_LEVEL } from '@/core/share/layout';
import type { ShareView } from '@/db/read/wins';
import { canvasPng, drawCard } from '@/platform/canvas';
import { canCopyImage, canShareImage, copyImage, copyText, openShareTab, shareImage } from '@/platform/share';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { downloadBlob } from '@/ui/lib/download';
import { availableStats, cardStrings, suggestedText } from './card-strings';

const TARGET_NAMES: Record<ShareTarget, string> = {
  linkedin: 'LinkedIn',
  x: 'X',
  bluesky: 'Bluesky',
  threads: 'Threads',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
  reddit: 'Reddit',
  mastodon: 'Mastodon',
};

/**
 * "Today's wins": a card drawn on the fly (never stored), with what it shows and the text chosen
 * by the user. Nothing leaves the page until a share button is pressed (ARCHITECTURE §9).
 */
export function ShareComposer({ view }: { view: ShareView }) {
  const { t, i18n } = useTranslation();
  const { wins, share } = view;
  const { run, error } = useCommand();
  const available = useMemo(() => availableStats(wins), [wins]);

  const [format, setFormat] = useState<ShareFormat>(share.defaultFormat);
  const [theme, setTheme] = useState<CardTheme>('classic');
  const [stats, setStats] = useState<ReadonlySet<CardStat>>(() => new Set(available));
  const [showNickname, setShowNickname] = useState(share.showNickname && share.nickname !== undefined);
  const [nickname, setNickname] = useState(share.nickname ?? '');
  const [instance, setInstance] = useState(share.mastodonInstance ?? '');
  const [instanceError, setInstanceError] = useState(false);
  const [offset, setOffset] = useState(0);
  const [text, setText] = useState(() => suggestedText(t, wins, 0));
  const [status, setStatus] = useState('');

  const canvas = useRef<HTMLCanvasElement>(null);
  // The PNG is made after each drawing, so share buttons act at once (clipboard and share sheet
  // need the click's user activation).
  const [png, setPng] = useState<Blob>();

  const byline = showNickname && nickname.trim() ? nickname.trim() : undefined;
  const strings = useMemo(() => cardStrings(t, i18n.language, wins, byline), [t, i18n.language, wins, byline]);
  const ops = useMemo(
    () =>
      layoutCard({
        format,
        theme,
        stats: available.filter((stat) => stats.has(stat)),
        progress: wins.counted / Math.max(1, wins.goal),
        celebrate: wins.goalReached,
        mascot: svgString(mascotTree(mascotStage(wins.level), wins.goalReached ? 'radiant' : 'happy'), 360),
        seed: wins.date,
        strings,
      }),
    [format, theme, stats, available, wins, strings],
  );

  useEffect(() => {
    const element = canvas.current;
    if (!element) {
      return;
    }
    let current = true;
    setPng(undefined);
    const { width, height } = CARD_SIZES[format];
    void drawCard(element, ops, width, height)
      .then(() => canvasPng(element))
      .then((blob) => {
        if (current) {
          setPng(blob);
        }
      });
    return () => {
      current = false;
    };
  }, [ops, format]);

  const saveShare = (fields: Record<string, unknown>) => void run('settings.update', { share: fields });

  const done = useCallback(
    async (message: string) => {
      const recorded = await run('share.recorded', {});
      setStatus(recorded?.firstShare ? `${message} ${t('shareCard.firstShare')}` : message);
    },
    [run, t],
  );

  const fileName = `deskercise-${wins.date}-${format}.png`;
  const post = finalText(text);

  async function withImage(action: (blob: Blob) => Promise<void>) {
    const blob = png ?? (canvas.current ? await canvasPng(canvas.current) : undefined);
    if (!blob) {
      return;
    }
    try {
      await action(blob);
    } catch {
      setStatus(t('shareCard.failed'));
    }
  }

  const file = useMemo(() => (png ? new File([png], fileName, { type: 'image/png' }) : undefined), [png, fileName]);
  const nativeShare = file !== undefined && canShareImage(file);
  const mastodonReady = normaliseInstance(instance) !== undefined;

  async function openTarget(target: ShareTarget) {
    const url = intentUrl(target, text, instance);
    if (!url) {
      setInstanceError(true);
      return;
    }
    let copied = false;
    if (canCopyImage() && png) {
      copied = await copyImage(png).then(
        () => true,
        () => false,
      );
    }
    await openShareTab(url);
    await done(copied ? t('shareCard.pasteImage', { network: TARGET_NAMES[target] }) : t('shareCard.opened'));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col items-center gap-3 self-start lg:sticky lg:top-6">
        <canvas
          ref={canvas}
          role="img"
          aria-label={[strings.title, strings.date, `${strings.ringValue} ${strings.ringCaption}`]
            .concat(
              available
                .filter((stat) => stats.has(stat) && stat !== 'breaks')
                .map((stat) => {
                  const value = strings.stats[stat as Exclude<CardStat, 'breaks'>];
                  return value ? `${value.value} ${value.label}` : '';
                }),
            )
            .filter(Boolean)
            .join(', ')}
          className="h-auto max-h-[72vh] w-auto max-w-full rounded-xl shadow-md"
        />
        <p className="text-muted-foreground text-xs">{t('shareCard.private')}</p>
      </div>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{t('shareCard.cardTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 font-medium text-sm">{t('shareCard.format')}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {SHARE_FORMATS.map((option) => (
                  <label key={option} className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="format"
                      className="accent-primary"
                      checked={format === option}
                      onChange={() => {
                        setFormat(option);
                        saveShare({ defaultFormat: option });
                      }}
                    />
                    {t(`shareCard.formats.${option}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 font-medium text-sm">{t('shareCard.theme')}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {CARD_THEMES.map((option) => {
                  const locked = wins.level < THEME_LEVEL[option];
                  return (
                    <label key={option} className="inline-flex items-center gap-2 text-sm has-disabled:opacity-60">
                      <input
                        type="radio"
                        name="theme"
                        className="accent-primary"
                        checked={theme === option}
                        disabled={locked}
                        onChange={() => setTheme(option)}
                      />
                      {t(`shareCard.themes.${option}`)}
                      {locked && (
                        <span className="text-muted-foreground text-xs">
                          {t('shareCard.fromLevel', { level: THEME_LEVEL[option] })}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 font-medium text-sm">{t('shareCard.show')}</legend>
              {available.map((stat) => (
                <Checkbox
                  key={stat}
                  label={t(`shareCard.stats.${stat}`)}
                  checked={stats.has(stat)}
                  onChange={(event) => {
                    const next = new Set(stats);
                    if (event.target.checked) {
                      next.add(stat);
                    } else {
                      next.delete(stat);
                    }
                    setStats(next);
                  }}
                />
              ))}
              <Checkbox
                label={t('shareCard.showNickname')}
                checked={showNickname}
                onChange={(event) => {
                  setShowNickname(event.target.checked);
                  saveShare({ showNickname: event.target.checked });
                }}
              />
              {showNickname && (
                <Input
                  aria-label={t('shareCard.nickname')}
                  placeholder={t('shareCard.nickname')}
                  maxLength={TEXT_LIMITS.nickname}
                  value={nickname}
                  onChange={(event) => setNickname(event.target.value)}
                  onBlur={() => saveShare({ nickname: nickname.trim() })}
                />
              )}
            </fieldset>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('shareCard.postTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Field id="share-text" label={t('shareCard.text')} hint={t('shareCard.textHint')}>
              <Textarea
                id="share-text"
                value={text}
                maxLength={500}
                onChange={(event) => setText(event.target.value)}
              />
            </Field>
            <Button
              variant="ghost"
              size="sm"
              className="-mt-2 self-start"
              onClick={() => {
                setOffset(offset + 1);
                setText(suggestedText(t, wins, offset + 1));
              }}
            >
              {t('shareCard.another')}
            </Button>

            <div className="flex flex-wrap gap-2">
              {nativeShare && file && (
                <Button
                  onClick={() =>
                    void withImage(async () => {
                      if (await shareImage(file, post)) {
                        await done(t('shareCard.shared'));
                      }
                    })
                  }
                >
                  {t('shareCard.share')}
                </Button>
              )}
              {canCopyImage() && (
                <Button
                  variant={nativeShare ? 'outline' : 'default'}
                  onClick={() =>
                    void withImage(async (blob) => {
                      await copyImage(blob);
                      await done(t('shareCard.copied'));
                    })
                  }
                >
                  {t('shareCard.copyImage')}
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() =>
                  void withImage(async (blob) => {
                    await downloadBlob(fileName, blob);
                    await done(t('shareCard.downloaded'));
                  })
                }
              >
                {t('shareCard.download')}
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  void copyText(post).then(
                    () => setStatus(t('shareCard.textCopied')),
                    () => setStatus(t('shareCard.failed')),
                  )
                }
              >
                {t('shareCard.copyText')}
              </Button>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-medium text-sm">{t('shareCard.postOn')}</legend>
              <p className="text-muted-foreground text-xs">{t('shareCard.postOnHint')}</p>
              <div className="flex flex-wrap gap-2">
                {SHARE_TARGETS.map((target) => (
                  <Button
                    key={target}
                    variant="outline"
                    size="sm"
                    disabled={target === 'mastodon' && !mastodonReady}
                    onClick={() => void openTarget(target).catch(() => setStatus(t('shareCard.failed')))}
                  >
                    {TARGET_NAMES[target]}
                  </Button>
                ))}
              </div>
              <Field id="share-mastodon" label={t('shareCard.mastodon')} hint={t('shareCard.mastodonHint')}>
                <Input
                  id="share-mastodon"
                  placeholder="mastodon.social"
                  value={instance}
                  aria-invalid={instanceError}
                  onChange={(event) => {
                    setInstance(event.target.value);
                    setInstanceError(false);
                  }}
                  onBlur={() => {
                    const host = normaliseInstance(instance);
                    if (instance.trim() && !host) {
                      setInstanceError(true);
                      return;
                    }
                    if (host) {
                      setInstance(host);
                    }
                    saveShare({ mastodonInstance: host ?? '' });
                  }}
                />
              </Field>
              {instanceError && (
                <p role="alert" className="text-destructive text-sm">
                  {t('shareCard.mastodonInvalid')}
                </p>
              )}
            </fieldset>

            <p role="status" className="min-h-5 text-sm">
              {status}
            </p>
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
