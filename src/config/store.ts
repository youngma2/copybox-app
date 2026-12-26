/**
 * 매장·사업자·공지·FAQ 문구 설정 (설정·규칙층)
 *
 * 매장·사업자 정보는 영민님이 2026-12-20 알려 준 실제 값입니다.
 *  - 사업자: 개인사업자 '뉴디앤피 (NEW D&P)'가 브랜드 '카피박스'를 운영 (상호 변경 없음)
 *  - 전화는 사이트 맨 아래 사업자 정보에만 적고, 문의는 주문별 1:1 문의(내 주문 이력)와 메일로 받습니다.
 *  - 매장에 늘 있지 않아 온라인 접수만 24시간입니다.
 *  - 카카오톡 채널: 2026-12-23 영민님이 만든 채널 https://pf.kakao.com/_GRgDX
 *    2026-12-23 영민님 결정: 자주 묻는 질문 맨 아래 한 곳에만 작게, 정한 시간에만 열기.
 */

import { GOODS_LEAD } from './goods';
import type { KakaoHours } from '../lib/kakao';
import { won } from '../lib/format';
import { CARD_SIZE_OPTIONS } from './business-card';
import { CARD_FAR_NOTE, FAR_FEE_NOTE, ECO_DISCOUNT_RATE, deliverySpeedOption } from './delivery';
import { A4_MONO_PRICE, BINDING_BOOK_MAX, BINDING_OPTIONS, bindingById, bindingTierText } from './pricing';

const COIL = bindingById('coil');
const WIRE = bindingById('wire');

export const STORE = {
  name: '카피박스',
  address: '경기도 고양시 일산동구 탄중로 346, 상가동 비102호 (중산동)',
  addressNote: '온라인 접수 · 택배 발송 위주',
  /** 카카오톡 채널 1:1 채팅 바로 열기 (채널 홈: https://pf.kakao.com/_GRgDX) */
  kakaoUrl: 'https://pf.kakao.com/_GRgDX/chat',
  /**
   * 카톡 문의를 받는 요일·시간(한국 시간). 아직 정하지 않아 null 이고, null 이면 카톡 링크가 사이트에 안 보입니다.
   * 모양: [{ days: [1, 2, 3, 4, 5], open: 'HH:MM', close: 'HH:MM' }] (0 일요일 … 6 토요일)
   * 카카오톡 채널 관리자센터의 채팅 가능 시간도 같은 값으로 맞춰 주세요.
   */
  kakaoHours: null as KakaoHours[] | null,
  /** 카톡 문의를 쉬는 날 ('2027-02-07' 처럼) */
  kakaoClosedDates: [] as string[],
  /** 고객센터 메일 (12-21 메일 체계). '+'를 막는 폼에는 CS_EMAIL_PLAIN */
  email: 'newdnp.cs+copybox@gmail.com',
  hoursNote: '온라인 접수 24시간 · 문의는 주문마다 글로 받고 순서대로 답글을 드려요',
};

/** 사이트 맨 아래 사업자 정보 (전자상거래법 제10조·제13조 표시 의무) */
export const BUSINESS = {
  brand: '카피박스',
  company: '뉴디앤피 / NEW D&P',
  ceo: '김영민',
  bizNo: '659-28-00335',
  mailOrderNo: '제2017-고양일산동-0280호',
  /** 통신판매업 신고를 받은 기관 (공정위 공개 화면 표기) */
  mailOrderAgency: '경기도 고양시 일산동구',
  /** 공정위 사업자정보 공개페이지 — 사업자등록번호 숫자만 (전자상거래법 시행규칙 제7조 제2항) */
  ftcUrl: 'https://www.ftc.go.kr/bizCommPop.do?wrkr_no=6592800335',
  /** 호스팅서비스 제공자 상호 (전자상거래법 시행령 제11조의4) — 호스팅을 옮기면 같이 고칩니다 */
  hosting: 'Cloudflare, Inc.',
  address: STORE.address,
  phone: '031-975-2781',
  email: STORE.email,
};

/** 컬러가 들어간 주문에만 보여 주는 짧은 안내 — 전체 글은 배송·취소·환불 화면(config/terms.ts) */
export const COLOR_NOTE = '화면과 인쇄물의 색은 조금 다를 수 있어요. 작은 색 차이는 불량으로 보지 않아요. 눈에 띄게 다르면 사진과 함께 알려 주세요.';

/** 여러 주문을 한 판에 모아 찍는 상품(명함·봉투·전단지)에 보여 줍니다 — 합판은 같은 파일도 ±5~10%가 정상(성원애드피아 공식 FAQ) */
export const RUN_COLOR_NOTE = '같은 파일도 인쇄할 때마다 색이 5~10%쯤 달라질 수 있어요.';

export const CS_EMAIL_PLAIN = 'newdnp.cs@gmail.com';

/** 처음 열 때 나오는 안내 — 금액·날짜는 단가 설정에서 가져옵니다 */
export const ANNOUNCEMENT = {
  title: 'PDF만 올리면,\n출력해서 집으로',
  body: `한 부도 괜찮아요.\n가격은 바로 확인, 출고는 ${deliverySpeedOption('normal').sub.replace(' 내 출고', '')}.`,
  points: [
    { text: 'A4 흑백 양면', price: `한 쪽 ${won(A4_MONO_PRICE.double)}` },
    { text: '제본', price: `한 권 ${won(Math.min(...BINDING_OPTIONS.filter((option) => option.tiers.length > 0).map((option) => option.price)))}부터` },
    { text: '알뜰 출고', price: `출력·제본비 ${ECO_DISCOUNT_RATE * 100}% 할인` },
  ],
  cta: '주문하러 가기',
  closeOnce: '오늘 하루 보지 않기',
} as const;

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'lead-time',
    question: '제작 기간은 얼마나 걸리나요?',
    answer:
      `A4 흑백 출력과 안료 잉크는 일반 출고 영업일 1~2일, 알뜰 출고는 영업일 4일 이내입니다. 명함은 고객님이 시안을 확정(OK)한 날부터 영업일 2~3일 내 출고됩니다. 봉투는 시안 확정 뒤 영업일 ${GOODS_LEAD.envelope.text}, 전단지는 영업일 ${GOODS_LEAD.flyer.text} 안에 출고합니다. 출고는 택배 접수 완료 또는 방문 수령 준비 완료를 뜻하며, 배송 도착일이 아닙니다.`,
  },
  {
    id: 'card-proof',
    question: '시안은 어떻게 확인하고 확정하나요?',
    answer:
      '명함 시안은 AI가 만들고, 매장에서 확인한 뒤 보내 드립니다. 내 주문 이력에서 마음에 드는 시안을 고르시면 됩니다. 시안은 주문 하나에 총 3번까지 받을 수 있고, 시안을 확정(OK)한 뒤에 인쇄가 시작됩니다. 봉투와 전단지는 고르신 디자인이나 올리신 파일로 시안을 만들어 보내 드리고, 고칠 곳은 2번까지 알려 주실 수 있어요. 확정 후에는 즉시 인쇄가 진행되어 수정·취소·환불이 불가합니다. 확정 시각과 확정한 시안은 덮어쓰지 않고 그대로 보관됩니다.',
  },
  {
    id: 'file-format',
    question: '어떤 파일을 올리면 되나요?',
    answer:
      `PDF를 권장합니다. HWP·DOCX·이미지도 접수할 수 있지만, PDF가 아닌 파일은 페이지 수를 직접 입력해 주세요. 인쇄는 A4 규격으로 진행되며, 여백·재단이 중요한 파일은 PDF로 저장해 주시면 가장 정확합니다. 명함 파일을 직접 만드실 때는 사방 1mm씩 크게(${CARD_SIZE_OPTIONS.map((size) => `${size.widthMm}×${size.heightMm}mm는 ${size.workWidthMm}×${size.workHeightMm}mm`).join(', ')}), CMYK 색으로 만들어 주세요. 글자와 로고는 가장자리에서 조금 안쪽에 두세요.`,
  },
  {
    id: 'shipping',
    question: '택배비는 얼마인가요?',
    answer:
      `A4 흑백·안료 잉크는 우체국 택배(집 앞, 보통 다음 날)가 기본이고, GS25 반값택배(고르신 GS25 편의점에서 찾기, 접수 후 약 4일, 5kg까지)도 고를 수 있어요. 택배비는 무게별 실제 요금 그대로 받고(우체국 3kg까지 4,000원 · 5kg까지 4,500원 …, 반값택배 500g까지 1,900원 · 1kg까지 2,300원 · 5kg까지 2,700원), 포장비는 따로 받습니다(안전봉투로 보내면 800원, 상자로 보내면 상자마다 1,000원 · A4 2,500장이 넘으면 상자를 나눠 보내요). 매장에서 직접 찾아가시면(방문 수령) 택배비가 없고, 포장은 원하실 때만 같은 포장비로 해 드려요. 다 되면 알려 드리니, 그 뒤 아무 때나 매장 앞 캐비닛에서 찾아가세요. ${FAR_FEE_NOTE} 명함은 택배비 3,000원이고, 봉투와 전단지는 종류와 수량에 따라 다르며 주문 화면과 가격표에 나와요. ${CARD_FAR_NOTE} 퀵은 착불입니다. 반값택배 기간은 택배사 사정에 따라 바뀔 수 있어요.`,
  },
  {
    id: 'binding',
    question: '제본은 얼마이고, 두꺼우면 어떻게 되나요?',
    answer:
      `크리스탈링(투명 링)과 와이어링(금속 링) 중에서 고르실 수 있고, 앞(반투명 백색)·뒤(검정) PP 커버가 포함된 1권 금액입니다. 크리스탈링은 ${bindingTierText(COIL)}, 와이어링은 ${bindingTierText(WIRE)}입니다. 양면은 2쪽이 1장입니다. 한 권이 ${BINDING_BOOK_MAX}장을 넘으면 두껍고 무거워서 여러 권으로 고르게 나눠 제본하고, 제본비는 권마다 받습니다. 그래도 한 권이 좋으시면 주문할 때 [한 권으로 만들기]를 체크해 주세요. 크리스탈링은 ${COIL.ringMax}장, 와이어링은 ${WIRE.ringMax}장까지 한 권으로 만들 수 있어요.`,
  },
  {
    id: 'privacy',
    question: '개인정보와 파일은 어떻게 관리하나요?',
    answer:
      '이름·연락처·이메일·(택배일 때) 주소만 받고, 주민번호·카드번호는 저장하지 않습니다. 주문 정보와 인쇄 파일 원본은 출고·배송 완료 4개월 뒤 지웁니다. 주문할 때 보관에 동의하시면 정보와 재주문용 파일을 마지막 주문일부터 3년 동안 두었다가 지웁니다. 결제한 주문의 거래 기록(이름·연락처·주소, 주문번호·상품·금액·날짜)은 전자상거래법에 따라 다른 정보와 나눠 5년 보관하고 재주문이나 광고에는 쓰지 않습니다. 명함 시안을 만들 때는 명함에 넣을 글자·로고·지금 쓰는 명함 사진만 매장 컴퓨터로 보내고 외부로 내보내지 않으며, 시안 안내 메일은 사장님이 시안을 확인해 보낼 때만 발송합니다. 이메일로는 주문 접수, 주문번호 다시 보내기, 문의 답글, 시안, 보관 기간 안내만 보내고 광고는 보내지 않습니다. 내 주문 이력에서 언제든 탈퇴(내 정보 삭제)할 수 있습니다.',
  },
  {
    id: 'payment',
    question: '결제는 어떻게 하나요?',
    answer:
      '신용·체크카드와 간편결제(카카오페이·네이버페이·토스페이)로 결제합니다. 계좌이체·무통장입금은 받지 않아요. 사업자·기관의 세금계산서·계좌이체 주문은 메일로 문의해 주세요. 만 14세 미만은 보호자(법정대리인) 명의로 주문·결제해 주세요.',
  },
  {
    id: 'refund',
    question: '주문을 취소하거나 환불받을 수 있나요?',
    answer:
      '인쇄물은 고객님 파일·시안에 따라 하나씩 만드는 주문 제작 상품이라, 시안 확정(명함·봉투·전단지) 또는 인쇄 시작 뒤에는 단순 변심에 의한 환불은 안 됩니다(주문할 때 따로 동의를 받습니다). 그 전에는 전액 취소·환불됩니다. 불량·오타·누락 등 카피박스 잘못은 무상 재제작하거나 전액 환불해 드립니다. 받으시면 14일 안에 확인하고 알려 주세요(늦어도 받은 날부터 3개월 안이면 처리해 드립니다).',
  },
  {
    id: 'contact',
    question: '문의는 어떻게 하나요?',
    answer:
      '전화 대신 글로 받습니다. 주문하신 뒤에는 [문의 게시판]에 남겨 주세요. 글은 본인과 사장님만 볼 수 있고, 순서대로 답글을 드리며 답글이 달리면 메일로 알려 드려요. 취소·환불·불량도 같은 곳에 남겨 주세요. 주문 전 문의는 newdnp.cs+copybox@gmail.com 으로 보내 주세요.',
  },
];

/** 완성 사진 — 주문 하나에 올릴 수 있는 장수 (DB schema_batch24.sql copybox_limit_pickup_photos() 와 같은 숫자) */
export const PICKUP_PHOTO_MAX = 5;

export const PHOTO_POLICY =
  '완성 사진은 그 주문을 한 손님의 내 주문 이력에서만 보입니다. 인쇄 파일과 같이 출고·배송 완료 4개월 뒤 지워지고, 사진을 올린 시각과 [받았어요] 시각만 남습니다.';

/** 사장님께 — 완성 사진 찍는 법 */
export const PICKUP_PHOTO_GUIDE =
  '완성품만 찍어 주세요. 서류 속 이름·글자, 다른 주문 물건, 사람 얼굴은 나오지 않게 해 주세요. 표지에 이름이 있으면 가리거나 옆면을 찍어 주세요.';

export const REVIEW_POLICY =
  '리뷰는 배송 완료된 주문에 한해 별점(1~5점)·한줄 후기·사진(선택)으로 남길 수 있습니다. 사장님 답글과 숨김 관리가 가능합니다. 명함 주문은 별점과 상관없이 후기를 남기시면 사진 명함을 드리며, 받고 쓴 후기에는 그 사실을 표시합니다.';
