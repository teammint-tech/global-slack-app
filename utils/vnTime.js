// 베트남 시간(UTC+7) 공용 함수: 서버 시간대와 상관없이 같은 결과
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

// VN 벽시계 시각을 UTC 필드로 담은 ISO 문자열 "YYYY-MM-DDTHH:MM:SS.sssZ"
export const vnIso = (date = new Date()) => new Date(date.getTime() + VN_OFFSET_MS).toISOString();

// VN 기준 오늘 "YYYY-MM-DD"
export const vnToday = (date = new Date()) => vnIso(date).slice(0, 10);

// VN 기준 이번 달 "YYYY-MM"
export const vnMonth = (date = new Date()) => vnIso(date).slice(0, 7);
