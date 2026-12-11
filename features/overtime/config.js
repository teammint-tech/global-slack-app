import debugLog from "../../utils/debugLogger.js";
import { createClient } from "@vercel/flags-core";
// dotenv 로드 순서 유지: 시트 클라이언트(dotenv.config)를 flags 클라이언트 생성보다 먼저 불러옴
import "../../utils/googleSheetsClient.js";

// 운영 중인 초과근무 탭 (하드코딩)
const OVERTIME_SPREADSHEET_ID = "18dzqO31_ozzh0-AEuTx_ffcqnTWtC3nQxTgP5-YQhus";
const OVERTIME_TAB = "'Overtime_260929'";
// 승인자 이메일 → 이름 (시트/메시지 표기용)
const APPROVER_NAMES = {
  "jyj6070@team-mint.io": "윤지윤",
  "sykwon@team-mint.io": "권세영",
  "hoan@team-mint.io": "호안",
};
// 승인 요청 DM(버튼) 수신자
const DEFAULT_APPROVERS = ["jyj6070@team-mint.io", "sykwon@team-mint.io"];
// 승인/반려 확정 알림 수신자 (클릭한 승인자 포함)
const OT_REQUEST_RECEIVERS = [...DEFAULT_APPROVERS, "ghjoe@team-mint.io"];
// 테스트 모드에서는 모든 승인자용 DM을 호안에게만 발송
const TEST_RECEIVERS = ["hoan@team-mint.io"];

// Vercel Flags 클라이언트 (Vercel에서는 OIDC 인증, 첫 evaluate 때 연결)
const flags = createClient();

// Vercel Flags `overtime-test-mode`. 요청마다 평가하므로 대시보드에서 바꾸면 재배포 없이 반영
// 평가 실패 시 false (실제 수신자에게 발송)
const _isTestMode = async () => {
  // node --test: 네트워크 연결 없이 실제 수신자
  if (process.env.NODE_TEST_CONTEXT) return false;
  try {
    const { value } = await flags.evaluate("overtime-test-mode", false);
    return value === true;
  } catch (error) {
    debugLog("overtime-test-mode flag evaluation failed", { error: error.message });
    return false;
  }
};

const getApprovers = async () => ((await _isTestMode()) ? TEST_RECEIVERS : DEFAULT_APPROVERS);
const getRequestReceivers = async () => ((await _isTestMode()) ? TEST_RECEIVERS : OT_REQUEST_RECEIVERS);

// O열 저장 값 (한국어)
const STATUS = {
  PENDING: "대기",
  APPROVED: "승인",
  REJECTED: "반려",
  ARCHIVED: "보관", // 48시간 내 미처리 시 크론이 기록
  DUPLICATE: "중복", // 동시에 두 번 제출된 신청의 나중 행 (승인 요청 안 함, my-hour에서 제외)
};
// ponytail: 이전에 영어로 저장된 행 호환용, 기존 행 정리 후 삭제
const LEGACY_STATUS = {
  PENDING: STATUS.PENDING,
  APPROVED: STATUS.APPROVED,
  REJECTED: STATUS.REJECTED,
  ARCHIVED: STATUS.ARCHIVED,
};
const _status = (value = "") =>
  LEGACY_STATUS[value.toUpperCase()] || value;

// N열: Approver (이름), O열: Approval Status, P열: Rejection Reason, R열: Request ID
const approvalRange = (row) => `${OVERTIME_TAB}!N${row}:P${row}`;
const requestIdRange = (row) => `${OVERTIME_TAB}!R${row}:R${row}`;

export {
  OVERTIME_SPREADSHEET_ID,
  OVERTIME_TAB,
  APPROVER_NAMES,
  OT_REQUEST_RECEIVERS,
  getApprovers,
  getRequestReceivers,
  STATUS,
  _status,
  approvalRange,
  requestIdRange,
};
