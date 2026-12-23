import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 상대 주소: 같은 빌드가 copybox.newdnp.com/ 과 youngma2.github.io/copybox-app/ 두 곳에서 모두 열립니다.
  // (화면 이동은 해시 주소만 써서 문서 위치가 늘 같습니다)
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5175, strictPort: true },
  preview: { host: '127.0.0.1', port: 4175, strictPort: true },
});
