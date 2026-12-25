/** 쪽 번호 목록을 짧게 — 이어진 쪽은 묶고 max 묶음까지만: "3, 5, 8~10…" */
export function pageListText(pages: number[], max = 6): string {
  const groups: [number, number][] = [];
  for (const page of pages) {
    const last = groups[groups.length - 1];
    if (last && page === last[1] + 1) last[1] = page;
    else groups.push([page, page]);
  }
  const text = groups.slice(0, max).map(([from, to]) => (from === to ? `${from}` : `${from}~${to}`));
  return `${text.join(', ')}${groups.length > max ? '…' : ''}`;
}
