/**
 * 개인정보 처리방침 · 위탁/국외 이전 설정 (설정·규칙층)
 *
 * 실제로 쓰는 업체만 손님에게 보입니다. 새 업체를 켜면 여기도 같이 켜 주세요.
 *  - Supabase·R2: 운영 저장소(VITE_SUPABASE_URL)를 켜면 자동으로 보입니다. DB를 만든 뒤 DB_REGION 을 꼭 채웁니다.
 *  - 주문 사본(D1)·메일(Resend): 실제로 켤 때 아래 값을 true 로 바꿉니다.
 *  - 국내 업체(토스페이먼츠, 카카오 우편번호 서비스, NHN Cloud 문자)는 components/PrivacyPolicy.tsx 6번에 적습니다.
 *  - 아직 없는 것(출시 전에 추가): 토스페이먼츠, 택배사, 명함·봉투·전단지 인쇄소, 카카오·네이버·구글 로그인
 * 내용이 바뀌면 config/terms.ts 의 LEGAL_EFFECTIVE_DATE 도 고칩니다.
 *
 * 근거: 개인정보 보호법 제26조·제28조의8·제30조, 시행령 제31조
 * 업체 이름·주소·연락처: 각 업체의 개인정보 처리방침·약관·DPA (2026-12-24 확인)
 */

import { storeMode } from '../lib/storage';


/** 운영 저장소를 켜서 주문이 실제로 서버에 저장되는 상태 */
export const ORDERS_LIVE = storeMode === 'supabase';
/** Supabase 프로젝트를 만들 때 고른 보관 지역 (예: '대한민국 서울') */
const DB_REGION = '';
/** 주문 사본 Worker(D1)를 켰을 때 true */
const ORDER_COPY_ON = false;
/** Resend 로 손님에게 메일을 보내기 시작할 때 true */
export const MAIL_ON = false;
/** [찾으러 오세요] 문자(NHN Cloud)를 켤 때 true — Worker 의 READY_SMS 와 같이 켭니다. 국내 회사라 국외 이전 표에는 넣지 않습니다 */
export const SMS_ON = false;

export interface OverseasRecipient {
  id: string;
  name: string;
  country: string;
  contact: string;
  purpose: string;
  items: string;
  when: string;
  period: string;
  refuse: string;
}

const RECIPIENTS: (OverseasRecipient & { on: boolean })[] = [
  {
    id: 'cloudflare-pages',
    on: true,
    name: 'Cloudflare, Inc.',
    country: '미국',
    contact: 'dpo@cloudflare.com · 101 Townsend St., San Francisco, CA 94107',
    purpose: '홈페이지 호스팅',
    items: 'IP 주소, 브라우저·기기 정보, 접속 기록',
    when: '홈페이지에 접속할 때 암호화 통신으로 전송',
    period: '호스팅 이용 계약이 끝나거나 처리에 필요 없어질 때까지 (Cloudflare 정책에 따름)',
    refuse: '홈페이지에 접속하지 않으면 이전되지 않습니다. 이 경우 온라인 주문은 이용할 수 없습니다.',
  },
  {
    id: 'google-mail',
    on: true,
    name: 'Google LLC',
    country: '미국',
    contact: 'googlekrsupport@google.com · 1600 Amphitheatre Parkway, Mountain View, CA 94043',
    purpose: '고객센터 메일(Gmail) 받기·보관',
    items: '보낸 분의 메일 주소, 이름, 메일 내용과 첨부 파일',
    when: '고객센터로 메일을 보내실 때 메일로 전송',
    period: '문의 처리를 마치고 3년 뒤까지',
    refuse: '메일을 보내지 않으면 이전되지 않습니다. 문의는 다른 방법으로도 하실 수 있습니다.',
  },
  {
    id: 'supabase',
    on: ORDERS_LIVE,
    name: 'Supabase Pte. Ltd.',
    country: `싱가포르 (운영 지원: 미국 Supabase, Inc.)${DB_REGION ? ` · 데이터베이스 보관 지역: ${DB_REGION}` : ''}`,
    contact: 'privacy@supabase.io · 65 Chulia Street #38-02/03, OCBC Centre, Singapore 049513',
    purpose: '주문 데이터베이스 운영',
    items: '이름, 연락처, 이메일, 배송 주소, 주문 내용, 요청사항·문의 글, 명함·봉투·전단지에 넣을 정보',
    when: '주문하거나 문의 글을 남길 때 암호화 통신으로 전송',
    period: '3번의 보관 기간과 같음',
    refuse: '고객센터로 거부하실 수 있습니다. 주문 처리에 꼭 필요해 거부하시면 온라인 주문은 이용할 수 없습니다.',
  },
  {
    id: 'cloudflare-r2',
    on: ORDERS_LIVE,
    name: 'Cloudflare, Inc.',
    country: '미국',
    contact: 'dpo@cloudflare.com · 101 Townsend St., San Francisco, CA 94107',
    purpose: '주문 파일을 받아 작업하는 동안 보관, 시안 보관, QR로 보내신 파일 전달, 주문 전 로고 보정, 사진 명함을 휴대폰으로 옮기는 동안 잠시 보관',
    items: '올리신 인쇄 파일, 명함·봉투·전단지 자료, 시안 그림, 보정하려고 보내신 로고, 사진 명함과 그 그림',
    when: '파일을 올리거나 시안을 만들고 확정할 때, [보정해 보기]를 누를 때, PC에서 사진 명함을 만들 때, 보관한 파일을 다시 열 때 암호화 통신으로 전송',
    period: '주문 파일은 제작이 끝나고 매장 저장 장치로 옮긴 것을 확인할 때까지(다시 열면 하루 더). 옮기지 못한 파일과 시안, QR로 보내신 파일, 보정하려고 보내신 로고, 사진 명함은 3번의 보관 기간까지',
    refuse: '고객센터로 거부하실 수 있습니다. 파일을 받을 수 없어 온라인 주문은 이용할 수 없습니다.',
  },
  {
    id: 'cloudflare-d1',
    on: ORDER_COPY_ON,
    name: 'Cloudflare, Inc.',
    country: '미국',
    contact: 'dpo@cloudflare.com · 101 Townsend St., San Francisco, CA 94107',
    purpose: '장애에 대비한 주문 사본 보관',
    items: '이름, 연락처, 이메일, 배송 주소, 주문·결제 기록',
    when: '주문이 생기거나 바뀔 때 암호화 통신으로 전송',
    period: '개인정보가 든 사본은 최대 14일, 주문번호·금액 등 거래 기록은 5년',
    refuse: '고객센터로 거부하실 수 있습니다. 거부하시면 온라인 주문은 이용할 수 없습니다.',
  },
  {
    id: 'resend',
    on: MAIL_ON,
    name: 'Plus Five Five, Inc. (Resend)',
    country: '미국',
    contact: 'privacy@resend.com · 2261 Market Street #5039, San Francisco, CA 94114',
    purpose: '주문 접수·주문번호 다시 보내기·시안·문의 답글·보관 기간 안내 메일 발송',
    items: '이메일 주소, 이름, 메일에 담긴 주문 안내 내용',
    when: '안내 메일을 보낼 때 암호화 통신으로 전송',
    period: '발송 뒤 30일 (백업은 7일 더)',
    refuse: '고객센터로 거부하실 수 있습니다. 거부하시면 메일 안내를 받으실 수 없습니다.',
  },
];

export const OVERSEAS_RECIPIENTS: OverseasRecipient[] = RECIPIENTS.filter((row) => row.on);
