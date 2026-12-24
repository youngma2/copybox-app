import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 상대 주소: 같은 빌드가 copybox.newdnp.com/ 과 youngma2.github.io/copybox-app/ 두 곳에서 모두 열립니다.
  // (화면 이동은 해시 주소만 써서 문서 위치가 늘 같습니다)
  base: './',
  // 글꼴 조각은 필요한 것만 받도록 CSS 안에 넣지 않습니다.
  build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  plugins: [
    react(),
    {
      // 요즘 브라우저는 모두 woff2 를 쓰므로 옛 woff 파일은 빌드에 넣지 않습니다 (한자 글꼴이 두 배가 됨).
      name: 'woff2-only',
      enforce: 'pre',
      transform: (code, id) => (/@fontsource.*\.css/.test(id) ? code.replace(/,\s*url\([^)]*\.woff\)\s*format\((['"])woff\1\)/g, '') : null),
    },
  ],
  server: { host: '127.0.0.1', port: 5175, strictPort: true },
  preview: { host: '127.0.0.1', port: 4175, strictPort: true },
});
