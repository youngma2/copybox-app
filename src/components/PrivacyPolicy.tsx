import type { ReactNode } from 'react';
import { BUSINESS } from '../config/store';
import { INFO_DROP_LABEL, INFO_KEEP_LABEL } from '../config/retention';
import { ORDERS_LIVE, OVERSEAS_RECIPIENTS, PRIVACY_EFFECTIVE_DATE, type OverseasRecipient } from '../config/privacy';

const RETENTION: [string, string][] = [
  ['이름·연락처·이메일·배송 주소·요청사항·주문 내역·명함 정보, 확정한 명함 시안', `${INFO_DROP_LABEL}까지`],
  ['위 정보의 보관에 따로 동의하신 경우', `${INFO_KEEP_LABEL} (다시 주문하시면 그날부터 다시 1년)`],
  ['취소한 주문, 결제하지 않고 멈춘 주문의 위 정보', '취소 14일 뒤까지, 결제하지 않은 주문은 30일 뒤까지'],
  ['인쇄 파일, 방문 수령 사진', '출고·배송 완료 14일 뒤까지'],
  ['고르지 않은 명함 시안', '그 주문의 마지막 시안 작업 14일 뒤까지'],
  ['재주문용 보관에 따로 동의하신 파일·시안', '삭제를 요청하실 때까지 (탈퇴해도 남으니 함께 요청해 주세요)'],
  ['백업 사본', '만든 날부터 최대 14일'],
  ['계약·청약철회, 대금 결제 기록 (주문번호·금액·일시)', '5년 (전자상거래법)'],
  ['주문 문의 글 등 소비자 불만·분쟁 처리 기록', '3년 (전자상거래법)'],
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-[16px] font-extrabold text-ink-900">{title}</h2>
      <div className="mt-2.5 space-y-2 break-words text-[13px] leading-relaxed text-ink-600">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

/** 개인정보 처리방침 (#/privacy) — 업체 목록은 config/privacy.ts */
export default function PrivacyPolicy() {
  return (
    <article className="container-page max-w-3xl py-10 sm:py-14" data-testid="page-privacy">
      <h1 className="text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">개인정보 처리방침</h1>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-600">
        {BUSINESS.brand}(운영: {BUSINESS.company})는 개인정보 보호법에 따라 손님의 개인정보를 아래와 같이 다룹니다.
      </p>
      <p className="mt-1 text-[12px] text-ink-400">시행일: {PRIVACY_EFFECTIVE_DATE}</p>

      {!ORDERS_LIVE && (
        <p
          data-testid="privacy-demo-note"
          className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900"
        >
          지금은 시험 운영 중입니다. 주문서에 적은 내용과 파일은 이 브라우저에만 저장되고 카피박스로 전송되지 않습니다. 아래 내용 중
          주문에 관한 부분은 정식으로 주문을 받기 시작할 때부터 적용됩니다.
        </p>
      )}

      <Section title="1. 처리 목적">
        <Bullets
          items={[
            '주문 접수, 인쇄·제본·명함 제작, 배송과 방문 수령',
            '결제 확인, 취소·환불, 재제작',
            '주문 이력 조회, 문의 답변, 시안·주문 안내',
            '홈페이지 제공과 보안 유지',
          ]}
        />
      </Section>

      <Section title="2. 처리하는 항목">
        <Bullets
          items={[
            '주문할 때: 이름, 연락처, 이메일, 배송 주소(택배일 때), 요청사항, 올리신 인쇄 파일',
            '명함 주문: 명함에 넣을 이름·연락처·회사 정보, 로고, 지금 쓰는 명함 사진',
            '방문 수령: 건네드릴 물건 사진과 [받았어요]를 누른 시각',
            '문의·후기: 남기신 글과 사진',
            '접속할 때 자동으로 생기는 정보: IP 주소, 브라우저·기기 정보, 접속 기록',
          ]}
        />
        <p>주민등록번호와 카드번호는 받거나 저장하지 않습니다. 인쇄 파일에는 꼭 필요하지 않은 개인정보를 넣지 말아 주세요.</p>
        <p>만 14세 미만 어린이의 주문은 받지 않으며, 보호자(법정대리인) 이름으로 주문해 주셔야 합니다.</p>
      </Section>

      <Section title="3. 보관 기간">
        <dl className="divide-y divide-ink-100 rounded-xl border border-ink-100 bg-white">
          {RETENTION.map(([item, period]) => (
            <div key={item} className="gap-4 px-4 py-2.5 sm:grid sm:grid-cols-2">
              <dt className="font-semibold text-ink-800">{item}</dt>
              <dd>{period}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="4. 파기 절차와 방법">
        <p>
          보관 기간이 끝나거나 탈퇴하시면 되살릴 수 없는 방법으로 지웁니다. 이름·연락처·주소는 매일 새벽에 기간이
          끝난 것을 자동으로 지우고, 보관에 동의하신 정보는 지우기 30일 전에 이메일로
          미리 알려 드립니다(이메일을 적으신 경우). 법에 따라 남겨야 하는 거래 기록은 이름·연락처·주소를 지운 채 보관합니다. 탈퇴는 언제든 하실 수
          있고, 그때는 보관 기간이 남았어도 바로 지웁니다.
        </p>
      </Section>

      <Section title="5. 제3자 제공">
        <p>손님이 동의하셨거나 법에 근거가 있는 경우가 아니면 개인정보를 제3자에게 제공하지 않습니다.</p>
      </Section>

      <Section title="6. 처리 위탁과 국외 이전">
        <p data-testid="privacy-toss">
          결제 처리는 토스페이먼츠 주식회사에 맡깁니다. 카피박스는 주문번호, 상품 이름, 결제 금액만 보냅니다. 카드번호 같은 결제 정보는
          손님이 토스페이먼츠 결제창에 직접 입력하며 카피박스는 받지 않습니다.
        </p>
        <p data-testid="privacy-postcode">
          주문서의 [우편번호 찾기]는 주식회사 카카오의 우편번호 서비스입니다. 이 버튼을 누르면 검색창에 적은 말과 접속 정보(IP 주소,
          브라우저 정보)가 카카오로 바로 전송되고, 카카오가 이용 통계나 광고를 위한 쿠키를 쓸 수 있습니다. 이름, 연락처, 상세 주소는
          보내지 않습니다. 버튼을 쓰지 않고 주소를 직접 적으셔도 됩니다.
        </p>
        <p>
          홈페이지 운영을 위해 아래 해외 회사에 업무를 맡기고 있습니다. 근거는 개인정보 보호법 제28조의8 제1항 제3호(계약 이행에
          필요한 처리위탁·보관)입니다.
        </p>
        {OVERSEAS_RECIPIENTS.map((row) => (
          <div key={row.id} data-testid={`privacy-recipient-${row.id}`} className="rounded-xl border border-ink-100 bg-white px-4 py-3">
            <h3 className="font-bold text-ink-900">{row.name}</h3>
            <dl className="mt-1.5 space-y-1">
              {RECIPIENT_ROWS.map(([label, key]) => (
                <div key={key} className="sm:flex sm:gap-3">
                  <dt className="shrink-0 font-semibold text-ink-800 sm:w-28">{label}</dt>
                  <dd className="min-w-0">{row[key]}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </Section>

      <Section title="7. 손님의 권리와 행사 방법">
        <p>
          손님과 법정대리인은 언제든 개인정보의 열람, 정정, 삭제, 처리 정지와 동의 철회를 요청하실 수 있습니다. [내 주문 이력]에서 직접
          탈퇴(내 정보 삭제)하시거나 고객센터 메일로 요청하시면 10일 안에 답해 드립니다.
        </p>
      </Section>

      <Section title="8. 브라우저에 저장하는 정보">
        <p>
          카피박스는 광고나 방문 분석을 위한 쿠키를 쓰지 않습니다. 로그인 유지, 보던 화면, 공지 닫기처럼 홈페이지 이용에 필요한 값만 브라우저
          저장소에 둡니다. 브라우저 설정에서 사이트 데이터를 지우거나 막을 수 있으며, 그러면 주문 이력이 이어지지 않을 수 있습니다.
        </p>
        <p>
          주문서에서 [내 주소로 저장]을 누르신 배송지도 이 브라우저에만 저장합니다. 주문서의 ✕로 하나씩 지울 수 있고, 로그아웃하거나
          탈퇴하시면 모두 지워집니다.
        </p>
      </Section>

      <Section title="9. 안전하게 지키는 방법">
        <Bullets
          items={[
            '홈페이지와 주고받는 정보는 암호화 통신(HTTPS)으로 전송합니다.',
            '손님은 자기 주문만, 매장은 권한이 있는 계정만 주문 정보를 볼 수 있게 막습니다.',
            '주문 파일은 잠시만 열리는 주소로 주고받고, 백업은 암호를 걸어 보관합니다.',
          ]}
        />
      </Section>

      <Section title="10. 개인정보 보호책임자와 문의">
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
        <Bullets
          items={[
            '개인정보침해 신고센터: 118 · privacy.kisa.or.kr',
            '개인정보 분쟁조정위원회: 1833-6972 · www.kopico.go.kr',
            '경찰청: 182 · ecrm.police.go.kr',
          ]}
        />
      </Section>

      <Section title="11. 방침이 바뀔 때">
        <p>내용이 바뀌면 시행 전에 홈페이지에 알리고, 이 화면의 시행일을 고칩니다.</p>
      </Section>
    </article>
  );
}
