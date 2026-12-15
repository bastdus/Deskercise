import { describe, expect, it } from 'vitest';
import { parseRoute, type Route, routeHash } from './router';

const ID = '0199a8e0-0000-7000-8000-0000000000aa';

describe('options routes', () => {
  it('round-trips every screen', () => {
    const routes: Route[] = [
      { screen: 'settings' },
      { screen: 'library' },
      { screen: 'share' },
      { screen: 'share', program: ID },
      { screen: 'share', exercise: ID },
      { screen: 'exercise', id: ID },
      { screen: 'exercise', id: 'new', copyOf: ID },
      { screen: 'program', id: 'new' },
    ];
    for (const route of routes) {
      expect(parseRoute(routeHash(route))).toEqual(route);
    }
  });

  it('falls back on unknown or malformed hashes', () => {
    expect(parseRoute('')).toEqual({ screen: 'settings' });
    expect(parseRoute('#/nowhere')).toEqual({ screen: 'settings' });
    expect(parseRoute('#/library/exercise/<script>')).toEqual({ screen: 'library' });
    expect(parseRoute(`#/library/program/${ID}?copy=x`)).toEqual({ screen: 'program', id: ID });
  });
});
