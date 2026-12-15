import { useEffect, useState } from 'react';

/** The options page's screens, addressed by the URL hash so they can be bookmarked and reloaded. */
export type Route =
  | { screen: 'settings' }
  | { screen: 'library' }
  | { screen: 'exercise'; id: string | 'new'; copyOf?: string }
  | { screen: 'program'; id: string | 'new'; copyOf?: string }
  | { screen: 'share'; program?: string; exercise?: string };

const ID = /^[0-9a-f-]{36}$/i;

export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(query);
  const idParam = (name: string) => {
    const value = params.get(name);
    return value && ID.test(value) ? value : undefined;
  };
  const copyOf = idParam('copy');
  const [first, kind, id] = parts;
  if (first === 'library') {
    if ((kind === 'exercise' || kind === 'program') && id && (id === 'new' || ID.test(id))) {
      return id === 'new' && copyOf ? { screen: kind, id, copyOf } : { screen: kind, id };
    }
    return { screen: 'library' };
  }
  if (first === 'share') {
    const program = idParam('program');
    const exercise = idParam('exercise');
    return program ? { screen: 'share', program } : exercise ? { screen: 'share', exercise } : { screen: 'share' };
  }
  return { screen: 'settings' };
}

export function routeHash(route: Route): string {
  switch (route.screen) {
    case 'settings':
      return '#/';
    case 'library':
      return '#/library';
    case 'share':
      return route.program
        ? `#/share?program=${route.program}`
        : route.exercise
          ? `#/share?exercise=${route.exercise}`
          : '#/share';
    default:
      return `#/library/${route.screen}/${route.id}${route.copyOf ? `?copy=${route.copyOf}` : ''}`;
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
