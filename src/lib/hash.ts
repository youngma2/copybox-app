/** 해시 주소(#/a4?step=2) 읽기 */

/** '#/a4?step=2' → 'a4' */
export function hashPath(hash: string = window.location.hash): string {
  return hash.replace(/^#\/?/, '').split(/[?&]/)[0].trim().toLowerCase();
}

/** '#/a4?step=2' 에서 'step' → '2' */
export function hashParam(name: string, hash: string = window.location.hash): string | null {
  const query = hash.split('?')[1];
  return query ? new URLSearchParams(query).get(name) : null;
}

/** 주소에 값을 붙이거나(value) 뺍니다(null). 순서가 늘 같아 같은 화면은 같은 주소가 됩니다. */
export function withParam(hash: string, name: string, value: string | null): string {
  const [path, query] = hash.split('?');
  const params = new URLSearchParams(query ?? '');
  if (value === null) params.delete(name);
  else params.set(name, value);
  const next = params.toString();
  return next ? `${path}?${next}` : path;
}
