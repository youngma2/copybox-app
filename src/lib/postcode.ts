/**
 * 카카오 우편번호 서비스 (무료, 키 없음, 회사에서도 사용 가능 — github.com/kakao-postcode/kakao-postcode-QnA)
 *
 * - 스크립트는 손님이 [우편번호 찾기]를 누를 때만 불러옵니다. 예전 주소(t1.daumcdn.net)는 쓰지 않습니다.
 * - 아래쪽 'Powered by kakao' 표기는 무료 사용 조건이므로 가리지 않습니다.
 * - 검색어는 손님 브라우저에서 카카오로 바로 갑니다. 상세 주소·이름·연락처는 보내지 않습니다 (처리방침 6번).
 */

const SCRIPT_URL = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

interface PostcodeData {
  zonecode: string;
  address: string;
  roadAddress: string;
  jibunAddress: string;
  /** 공동주택이면 'Y' */
  apartment: 'Y' | 'N';
}

interface PostcodeApi {
  Postcode: new (options: {
    oncomplete: (data: PostcodeData) => void;
    width: string;
    height: string;
    submitMode: boolean;
  }) => { embed: (element: HTMLElement, options: { autoClose: boolean }) => void };
}

export interface FoundAddress {
  zonecode: string;
  base: string;
  apartment: boolean;
}

let loading: Promise<PostcodeApi> | null = null;
let cancelLoading: (() => void) | null = null;

/** [다시 열기] — 멈춘 불러오기를 버리고 처음부터 다시 받게 합니다. 이미 받은 것은 그대로 씁니다. */
export function retryPostcode() {
  cancelLoading?.();
}

function loadPostcode(): Promise<PostcodeApi> {
  loading ??= new Promise<PostcodeApi>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      window.clearTimeout(timer);
      script.remove();
      cancelLoading = null;
      loading = null; // 다음에 누르면 다시 시도
      reject(new Error('우편번호 서비스를 불러오지 못했습니다.'));
    };
    const timer = window.setTimeout(fail, 30000);
    cancelLoading = fail;
    script.src = SCRIPT_URL;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const api = (window as unknown as { kakao?: PostcodeApi }).kakao;
      if (!api?.Postcode) {
        fail();
        return;
      }
      window.clearTimeout(timer);
      cancelLoading = null;
      resolve(api);
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * element 안에 검색 화면을 그리고, 화면이 다 뜨면 onReady 를 부릅니다.
 * 팝업은 폰·앱 안 브라우저에서 막히는 일이 있어 쓰지 않습니다.
 */
export async function embedPostcode(
  element: HTMLElement,
  onFound: (found: FoundAddress) => void,
  onReady: () => void,
  isCurrent: () => boolean,
): Promise<void> {
  const api = await loadPostcode();
  if (!isCurrent()) return;
  new api.Postcode({
    // 지번을 골라도 도로명으로 맞춰, 같은 집은 늘 같은 주소가 되게 합니다 (첫 주문 할인 비교).
    oncomplete: (data) =>
      onFound({
        zonecode: data.zonecode,
        base: data.roadAddress || data.jibunAddress || data.address,
        apartment: data.apartment === 'Y',
      }),
    width: '100%',
    height: '100%',
    // 검색할 때마다 방문 기록이 쌓이면 뒤로가기와 닫기가 막히므로 쌓지 않게 합니다.
    submitMode: false,
    // 닫기는 우리 화면이 합니다. 카카오가 먼저 지우면 빈칸이 남습니다.
  }).embed(element, { autoClose: false });
  element.querySelector('iframe')?.addEventListener('load', onReady, { once: true });
}
