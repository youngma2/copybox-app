import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** pdf.js 글꼴표(cMap)·기본 글꼴을 사이트 안 pdfjs/ 에 둡니다. 필요한 PDF를 열 때만 하나씩 내려받습니다. */
function pdfjsAssets(): Plugin {
  const folders = ['cmaps', 'standard_fonts'];
  const root = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url));
  return {
      name: 'pdfjs-assets',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const match = /^\/pdfjs\/(cmaps|standard_fonts)\/([\w.-]+)(\?|$)/.exec(request.url ?? '');
          if (!match) return next();
          try {
            response.end(readFileSync(`${root}${match[1]}/${match[2]}`));
          } catch {
            next();
          }
        });
      },
      generateBundle() {
        for (const folder of folders) {
          for (const name of readdirSync(`${root}${folder}`)) {
            this.emitFile({ type: 'asset', fileName: `pdfjs/${folder}/${name}`, source: readFileSync(`${root}${folder}/${name}`) });
          }
        }
        // 인쇄용 파일을 만드는 PDFium 의 사용 조건(저작권 표시)을 같이 둡니다.
        const notices = fileURLToPath(new URL('./node_modules/@hyzyla/pdfium/THIRD_PARTY_NOTICES.md', import.meta.url));
        this.emitFile({ type: 'asset', fileName: 'licenses/pdfium.md', source: readFileSync(notices) });
      },
    };
  }

  /** VITE_ 값은 공개 사이트에 그대로 실립니다. 비밀 키를 잘못 넣으면 빌드를 멈춥니다. */
  function refuseSecrets(mode: string) {
    for (const [name, value] of Object.entries(loadEnv(mode, process.cwd(), 'VITE_'))) {
      if (/^(test|live)_g?sk_|^sb_secret_/.test(value.trim())) throw new Error(`${name} 에 비밀 키가 들어 있어요. 비밀 키는 Worker에만 넣고, 넣었던 키는 새로 발급받으세요.`);
    }
  }

  export default defineConfig(({ mode }) => {
    refuseSecrets(mode);
    return {
    // 상대 주소: 같은 빌드가 copybox.newdnp.com/ 과 youngma2.github.io/copybox-app/ 두 곳에서 모두 열립니다.
    // (화면 이동은 해시 주소만 써서 문서 위치가 늘 같습니다)
    base: './',
    // 글꼴 조각은 필요한 것만 받도록 CSS 안에 넣지 않습니다.
    build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
    plugins: [
      react(),
      pdfjsAssets(),
      {
        // 요즘 브라우저는 모두 woff2 를 쓰므로 옛 woff 파일은 빌드에 넣지 않습니다 (한자 글꼴이 두 배가 됨).
        name: 'woff2-only',
        enforce: 'pre',
        transform: (code, id) => (/@fontsource.*\.css/.test(id) ? code.replace(/,\s*url\([^)]*\.woff\)\s*format\((['"])woff\1\)/g, '') : null),
      },
    ],
    worker: { format: 'es' },
    server: { host: '127.0.0.1', port: 5175, strictPort: true },
    preview: { host: '127.0.0.1', port: 4175, strictPort: true },
  };
});
