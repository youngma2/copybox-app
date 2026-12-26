import { BUSINESS } from '../config/store';
import { INFO_DROP_LABEL, INFO_KEEP_LABEL, INFO_KEEP_YEARS } from '../config/retention';
import { ORDERS_LIVE, OVERSEAS_RECIPIENTS, SMS_ON, type OverseasRecipient } from '../config/privacy';
import { LEGAL_EFFECTIVE_DATE } from '../config/terms';
import type { LegalTab } from '../lib/routing';
import LegalPage, { LegalList, LegalSection, LegalTable } from './LegalPage';

const RETENTION: [string, string][] = [
  ['이름·연락처·이메일·배송 주소·요청사항·주문 내역·명함·봉투·전단지에 넣을 정보', `${INFO_DROP_LABEL}까지`],
  ['위 정보의 보관에 따로 동의하신 경우', `${INFO_KEEP_LABEL} (다시 주문하시면 그날부터 다시 ${INFO_KEEP_YEARS}년)`],
  ['취소한 주문, 결제하지 않고 멈춘 주문의 위 정보', '취소 14일 뒤까지, 결제하지 않은 주문은 30일 뒤까지'],
  ['올리신 인쇄 파일, 확정한 시안과 그 시안으로 만든 인쇄 파일·사진 명함용 그림, 완성 사진', `${INFO_DROP_LABEL}까지`],
  ['PC에서 QR로 휴대폰에 옮기는 사진 명함', '화면을 닫으면 바로, 닫지 않아도 20분 안'],
  ['QR로 휴대폰에서 보내신 파일 (받는 화면에 들어가기 전까지)', '들어가면 바로, 들어가지 않으면 보내신 날부터 최대 3일'],
  ['주문 전에 [보정해 보기]로 보내신 로고와 보정한 그림', '보내신 지 하루 뒤까지 (고르신 로고는 주문하실 때 주문 파일로 다시 받습니다)'],
  ['고르지 않은 시안', '그 주문의 마지막 시안 작업 14일 뒤까지'],
  ['재주문용 보관에 따로 동의하신 주문 파일, 확정한 시안과 그 시안으로 만든 인쇄 파일·사진 명함용 그림', `${INFO_KEEP_LABEL} (위 정보와 함께 지우고, 탈퇴하시면 바로 지웁니다)`],
  ['주문 정보 백업 사본', '만든 날부터 최대 14일'],
  ['계약·청약철회, 대금 결제, 상품 공급 기록 (이름·연락처·주소, 주문번호·상품·금액·일시)', '거래가 끝난 날부터 5년 (전자상거래법)'],
  ['주문 문의 글 등 소비자 불만·분쟁 처리 기록', '3년 (전자상거래법)'],
  ['비회원 주문 조회에 실패한 기록 (주문번호와 알아볼 수 없게 바꾼 연락처, 잠금에만 사용)', '하루'],
  ['후기 글과 사진', '탈퇴하시거나 삭제를 요청하실 때까지'],
];

const RECIPIENT_ROWS: [string, keyof OverseasRecipient][] = [
  ['맡기는 일', 'purpose'],
  ['이전 항목', 'items'],
  ['이전 국가', 'country'],
  ['시기와 방법', 'when'],
  ['보유 기간', 'period'],
  ['연락처', 'contact'],
  ['거부 방법과 효과', 'refuse'],
];

/** 개인정보 처리방침 (#/privacy) — 업체 목록은 config/privacy.ts */
export default function PrivacyPolicy({ onChange }: { onChange: (tab: LegalTab) => void }) {
  return (
    <LegalPage
      tab="privacy"
      title="개인정보 처리방침"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      intro={`${BUSINESS.brand}(운영: ${BUSINESS.company})는 개인정보 보호법에 따라 손님의 개인정보를 아래와 같이 다룹니다.`}
      onChange={onChange}
    >
      {!ORDERS_LIVE && (
        <p
          data-testid="privacy-demo-note"
          className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900"
        >
          지금은 시험 운영 중입니다. 주문서에 적은 내용과 파일은 이 브라우저에만 저장되고 카피박스로 전송되지 않습니다. 아래 내용 중
          주문에 관한 부분은 정식으로 주문을 받기 시작할 때부터 적용됩니다.
        </p>
      )}

      <LegalSection no={1} title="처리 목적">
        <LegalList
          items={[
            '주문 접수, 인쇄·제본·명함·봉투·전단지 제작, 배송과 방문 수령, 완성 알림',
            '결제 확인, 취소·환불, 재제작',
            '주문 이력 조회, 문의 답변, 시안·주문 안내',
            '홈페이지 제공과 보안 유지',
          ]}
        />
      </LegalSection>

      <LegalSection no={2} title="처리하는 항목">
        <LegalList
          items={[
            '주문할 때: 이름, 연락처, 이메일, 배송 주소(택배일 때), 요청사항, 올리신 인쇄 파일, 저작권 확인에 표시한 시각',
            '명함 주문: 명함에 넣을 이름·연락처·회사 정보, 로고, 지금 쓰는 명함 사진',
            '봉투·전단지 주문: 넣을 회사(가게) 이름·전화번호·주소·알릴 내용, 로고나 사진, 전단지 업종',
            '로고 보정(주문 전, [보정해 보기]를 누르신 때만): 올리신 로고 그림',
            '완성 확인: 다 만든 물건 사진, 사진을 올리고 알려 드린 시각, [받았어요]를 누른 시각',
            '문의·후기: 남기신 글과 사진',
            '비회원 주문 조회: 주문번호, 연락처',
            '접속할 때 자동으로 생기는 정보: IP 주소, 브라우저·기기 정보, 접속 기록',
          ]}
        />
        <p>주민등록번호와 카드번호는 받거나 저장하지 않습니다. 인쇄 파일에는 꼭 필요하지 않은 개인정보를 넣지 말아 주세요.</p>
        <p>
          사진 명함은 손님이 [사진 명함 만들기]를 누를 때 손님의 기기 안에서 만들어집니다. AI로 만들었거나 정보만 바꾼 명함은 시안을 확정하실 때 만들어 둔 앞면 그림을 카피박스 서버에서 받아 만듭니다. PC에서 만들면 QR로 휴대폰에 옮기는 동안만 카피박스 서버에 잠시 두었다가 지웁니다.
          저장하신 사진은 카피박스가 지울 수 없습니다.
        </p>
        <p>만 14세 미만 어린이의 주문은 받지 않으며, 보호자(법정대리인) 이름으로 주문해 주셔야 합니다.</p>
      </LegalSection>

      <LegalSection no={3} title="보관 기간">
        <LegalTable rows={RETENTION} />
      </LegalSection>

      <LegalSection no={4} title="파기 절차와 방법">
        <p>
          보관 기간이 끝나거나 탈퇴하시면 되살릴 수 없는 방법으로 지웁니다. 이름·연락처·주소는 매일 새벽에 기간이
          끝난 것을 자동으로 지우고, 보관에 동의하신 정보는 지우기 30일 전에 이메일로
          미리 알려 드립니다. 결제한 주문의 거래 기록(이름·연락처·주소, 주문번호·상품·금액·일시)은 법에 따라 다른 정보와
          나눠 5년 보관하고, 재주문이나 광고에는 쓰지 않습니다. 탈퇴는 언제든 하실 수 있고, 그때는 보관 기간이 남았어도 이 거래 기록만 남기고
          바로 지웁니다.
        </p>
        <p data-testid="privacy-vault">
          결제하신 주문의 파일은 매장 컴퓨터와 매장 저장 장치(NAS)에 옮겨 보관하고, 명함 시안과 인쇄 파일도 매장 컴퓨터에서 만듭니다. 보관
          기간이 끝나거나 탈퇴하시면 두 곳에 있는 파일도 함께 지웁니다. 주문 전에 보정하려고 보내신 로고도 매장 컴퓨터에서 보정하고, 저장
          장치(NAS)에는 옮기지 않습니다.
        </p>
      </LegalSection>

      <LegalSection no={5} title="제3자 제공">
        <p>손님이 동의하셨거나 법에 근거가 있는 경우가 아니면 개인정보를 제3자에게 제공하지 않습니다.</p>
      </LegalSection>

      <LegalSection no={6} title="처리 위탁과 국외 이전">
        <p data-testid="privacy-toss">
          결제 처리는 토스페이먼츠 주식회사에 맡깁니다. 카피박스는 주문번호, 상품 이름, 결제 금액만 보냅니다. 카드번호 같은 결제 정보는
          손님이 토스페이먼츠 결제창에 직접 입력하며 카피박스는 받지 않습니다.
        </p>
        <p data-testid="privacy-postcode">
          주문서와 명함 정보의 [우편번호 찾기]는 주식회사 카카오의 우편번호 서비스입니다. 이 버튼을 누르면 검색창에 적은 말과 접속 정보(IP 주소,
          브라우저 정보)가 카카오로 바로 전송되고, 카카오가 이용 통계나 광고를 위한 쿠키를 쓸 수 있습니다. 이름, 연락처, 상세 주소는
          보내지 않습니다. 버튼을 쓰지 않고 주소를 직접 적으셔도 됩니다.
        </p>
        {SMS_ON && (
          <p data-testid="privacy-sms">
            매장에서 찾아가시는 주문의 완성 안내 문자는 엔에이치엔클라우드 주식회사(NHN Cloud)에 발송을 맡깁니다. 휴대폰 번호와
            문자 내용(이름, 주문번호, 찾는 방법, 주문 확인 주소)만 보냅니다.
          </p>
        )}
        <p>
          홈페이지 운영을 위해 아래 해외 회사에 업무를 맡기고 있습니다. 근거는 개인정보 보호법 제28조의8 제1항 제3호(계약 이행에
          필요한 처리위탁·보관)입니다.
        </p>
        {OVERSEAS_RECIPIENTS.map((row) => (
          <LegalTable
            key={row.id}
            testId={`privacy-recipient-${row.id}`}
            title={row.name}
            rows={RECIPIENT_ROWS.map(([label, key]) => [label, row[key]] as const)}
          />
        ))}
      </LegalSection>

      <LegalSection no={7} title="손님의 권리와 행사 방법">
        <p>
          손님과 법정대리인은 언제든 개인정보의 열람, 정정, 삭제, 처리 정지와 동의 철회를 요청하실 수 있습니다. [내 주문 이력]에서 직접
          탈퇴(내 정보 삭제)하시거나 고객센터 메일로 요청하시면 10일 안에 답해 드립니다.
        </p>
      </LegalSection>

      <LegalSection no={8} title="브라우저에 저장하는 정보">
        <p>
          카피박스는 광고나 방문 분석을 위한 쿠키를 쓰지 않습니다. 로그인 유지, 보던 화면, 공지 닫기처럼 홈페이지 이용에 필요한 값만 브라우저
          저장소에 둡니다. 브라우저 설정에서 사이트 데이터를 지우거나 막을 수 있으며, 그러면 주문 이력이 이어지지 않을 수 있습니다.
        </p>
        <p>
          주문서에서 [내 주소로 저장]을 누르신 배송지도 이 브라우저에만 저장합니다. 주문서의 ✕로 하나씩 지울 수 있고, 로그아웃하거나
          탈퇴하시면 모두 지워집니다.
        </p>
      </LegalSection>

      <LegalSection no={9} title="안전하게 지키는 방법">
        <LegalList
          items={[
            '홈페이지와 주고받는 정보는 암호화 통신(HTTPS)으로 전송합니다.',
            '손님은 자기 주문만, 매장은 권한이 있는 계정만 주문 정보를 볼 수 있게 막습니다.',
            '주문 파일은 잠시만 열리는 주소로 주고받고, 주문 정보 백업은 암호를 걸어 보관합니다.',
          ]}
        />
      </LegalSection>

      <LegalSection no={10} title="개인정보 보호책임자와 문의">
        <p>
          보호책임자: {BUSINESS.ceo} (대표)
          <br />
          메일:{' '}
          <a href={`mailto:${BUSINESS.email}`} className="break-all underline underline-offset-4">
            {BUSINESS.email}
          </a>
          <br />
          주소: {BUSINESS.address}
        </p>
        <p>개인정보 침해에 대한 상담은 아래 기관에서도 받으실 수 있습니다.</p>
        <LegalList
          items={[
            '개인정보침해 신고센터: 118 · privacy.kisa.or.kr',
            '개인정보 분쟁조정위원회: 1833-6972 · www.kopico.go.kr',
            '경찰청: 182 · ecrm.police.go.kr',
          ]}
        />
      </LegalSection>

      <LegalSection no={11} title="방침이 바뀔 때">
        <p>내용이 바뀌면 시행 전에 홈페이지에 알리고, 이 화면의 시행일을 고칩니다.</p>
      </LegalSection>
    </LegalPage>
  );
}
