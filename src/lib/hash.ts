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
