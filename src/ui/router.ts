import { useEffect, useState } from 'react';

/** The options page's screens, addressed by the URL hash so they can be bookmarked and reloaded. */
export type Route =
  | { screen: 'home' }
  | { screen: 'programs' }
  | { screen: 'exercises' }
  | { screen: 'program'; id: string | 'new'; copyOf?: string }
  | { screen: 'exercise'; id: string | 'new'; copyOf?: string }
  | { screen: 'share'; program?: string; exercise?: string }
  | { screen: 'wins' }
  | { screen: 'profile' }
  | { screen: 'settings'; section?: 'backup' };

const ID = /^[0-9a-f-]{36}$/i;

const EDITORS = { programs: 'program', exercises: 'exercise' } as const;

export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [first, id] = path.split('/').filter(Boolean);
  const params = new URLSearchParams(query);
  const idParam = (name: string) => {
    const value = params.get(name);
    return value && ID.test(value) ? value : undefined;
  };
  switch (first) {
    case 'programs':
    case 'exercises': {
      if (id === undefined || (id !== 'new' && !ID.test(id))) {
        return { screen: first };
      }
      const copyOf = id === 'new' ? idParam('copy') : undefined;
      return copyOf ? { screen: EDITORS[first], id, copyOf } : { screen: EDITORS[first], id };
    }
    case 'share': {
      const program = idParam('program');
      const exercise = idParam('exercise');
      return program ? { screen: 'share', program } : exercise ? { screen: 'share', exercise } : { screen: 'share' };
    }
    case 'settings':
      return params.get('section') === 'backup' ? { screen: 'settings', section: 'backup' } : { screen: 'settings' };
    case 'wins':
      return { screen: 'wins' };
    case 'profile':
      return { screen: 'profile' };
    default:
      return { screen: 'home' };
  }
}

export function routeHash(route: Route): string {
  switch (route.screen) {
    case 'home':
      return '#/';
    case 'programs':
    case 'exercises':
    case 'wins':
    case 'profile':
      return `#/${route.screen}`;
    case 'settings':
      return route.section ? `#/settings?section=${route.section}` : '#/settings';
    case 'share':
      return route.program
        ? `#/share?program=${route.program}`
        : route.exercise
          ? `#/share?exercise=${route.exercise}`
          : '#/share';
    default:
      return `#/${route.screen}s/${route.id}${route.copyOf ? `?copy=${route.copyOf}` : ''}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = routeHash(route);
}

/** The current route, updated when the hash changes. */
export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const update = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}
