import { describe, expect, it } from 'vitest';
import { parseRoute, type Route, routeHash } from './router';

const ID = '0199a8e0-0000-7000-8000-0000000000aa';

describe('options routes', () => {
  it('round-trips every screen', () => {
    const routes: Route[] = [
      { screen: 'home' },
      { screen: 'programs' },
      { screen: 'exercises' },
      { screen: 'settings' },
      { screen: 'settings', section: 'backup' },
      { screen: 'wins' },
      { screen: 'profile' },
      { screen: 'share' },
      { screen: 'share', program: ID },
      { screen: 'share', exercise: ID },
      { screen: 'exercise', id: ID },
      { screen: 'exercise', id: 'new', copyOf: ID },
      { screen: 'program', id: 'new' },
      { screen: 'program', id: ID },
    ];
    for (const route of routes) {
      expect(parseRoute(routeHash(route))).toEqual(route);
    }
  });

  it('falls back on unknown or malformed hashes', () => {
    expect(parseRoute('')).toEqual({ screen: 'home' });
    expect(parseRoute('#/nowhere')).toEqual({ screen: 'home' });
    expect(parseRoute('#/exercises/<script>')).toEqual({ screen: 'exercises' });
    expect(parseRoute(`#/programs/${ID}?copy=${ID}`)).toEqual({ screen: 'program', id: ID });
    expect(parseRoute('#/programs/new?copy=x')).toEqual({ screen: 'program', id: 'new' });
    expect(parseRoute('#/settings?section=nowhere')).toEqual({ screen: 'settings' });
  });
});
