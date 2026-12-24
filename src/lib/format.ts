const wonFormatter = new Intl.NumberFormat('ko-KR');

/** 12345 -> "12,345원" */
export function won(value: number): string {
  return `${wonFormatter.format(Math.round(value))}원`;
}

/** 부가세 포함 총액을 "공급가액 11,223원 + 부가세 1,122원"으로 나눕니다. 합은 늘 총액과 같습니다. */
export function vatSplitText(total: number): string {
  const supply = Math.round(total / 1.1);
  return `공급가액 ${won(supply)} + 부가세 ${won(total - supply)}`;
}

/** 12345 -> "12,345" */
export function number(value: number): string {
  return wonFormatter.format(Math.round(value));
}

/** 1536000 -> "1.5MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

export function fileExtension(name: string): string {
  const parts = name.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : 'FILE';
}

export function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 날짜 -> "2026-12-04" (이 기기의 현지 날짜 기준) */
export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayCode(date: Date): string {
  const pad = pad2;
  return `${String(date.getFullYear()).slice(2)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}
