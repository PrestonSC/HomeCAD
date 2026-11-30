export type Route = { name: 'lists' } | { name: 'list'; id: string };

export const parseRoute = (hash: string): Route => {
  const m = /^#\/lists\/([\w-]+)$/.exec(hash);
  return m ? { name: 'list', id: m[1]! } : { name: 'lists' };
};

export const goTo = (r: Route): void => {
  window.location.hash = r.name === 'list' ? `#/lists/${r.id}` : '#/';
};
