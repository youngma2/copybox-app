/**
 * 미리 뽑아 둔 AI 로고 그림 내주기 — 그림은 깃허브에 두지 않고 비공개 R2 `logo-library/` 아래에만 둡니다(12-25).
 * 누구나 볼 수 있는 것은 이 폴더의 {id}.png 와 list.json 뿐입니다. 손님 파일 주소는 만들 수 없습니다.
 */
const FILE = /^\/logo-library\/([a-z0-9-]{1,80}\.png|list\.json)$/;

/** 이 주소가 아니면 null */
export async function handleLogoLibrary(path: string, request: Request, bucket: R2Bucket): Promise<Response | null> {
  const file = FILE.exec(path)?.[1];
  if (!file || request.method !== 'GET') return null;
  const list = file === 'list.json';
  const headers: Record<string, string> = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
  const object = await bucket.get(`logo-library/${file}`);
  // 아직 올린 그림이 없으면 빈 목록 — 앱이 이 칸을 숨깁니다
  if (!object) return list ? Response.json([], { headers }) : new Response(null, { status: 404, headers });
  return new Response(object.body, {
    headers: {
      ...headers,
      'Content-Type': list ? 'application/json; charset=utf-8' : 'image/png',
      // 고른 목록은 금방 바뀔 수 있게, 그림은 하루
      'Cache-Control': `public, max-age=${list ? 300 : 86400}`,
      ETag: object.httpEtag,
    },
  });
}
