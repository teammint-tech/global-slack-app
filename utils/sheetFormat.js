import { vnIso } from "./vnTime.js";

// 시트 셀 값 변환 공용 함수 (셀 서식마다 표시 형식이 달라서 비교/표시 전에 통일)

// "3:00", "18:00:00", "오전 7:40:00", "오후 12:15:00" → 분, 형식이 아니면 null
const _parseTime = (t) => {
  const m = String(t).match(/^(?:(오전|오후)\s+)?(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = Number(m[2]);
  if (m[1]) h = (h % 12) + (m[1] === "오후" ? 12 : 0);
  return h * 60 + Number(m[3]);
};

// 시트 시간 → "HH:MM" (빈 값은 fallback, 모르는 형식은 그대로)
export const toHHMM = (t, fallback = "") => {
  if (!t) return fallback;
  const min = _parseTime(t);
  if (min === null) return t;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
};

// 시트 시간 → 분 단위 정수 (빈 값은 0)
export const toMinutes = (t) => {
  if (!t) return 0;
  const min = _parseTime(t);
  if (min !== null) return min;
  const [h, m] = String(t).split(":").map(Number);
  return h * 60 + m;
};

// 시트 날짜 "2026. 12. 9", "2026.09.28", "2026-6-1" → "2026-12-09" (빈 값은 "", 모르는 형식은 그대로)
export const toIsoDate = (d) => {
  if (!d) return "";
  const m = String(d).match(/^\s*(\d{4})\s*[.-]\s*(\d{1,2})\s*[.-]\s*(\d{1,2})(?!\d)/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : String(d);
};

// 시트 타임스탬프 (VN 시간) "'YYYY.MM.DD  HH:MM:SS" (' 접두: 시트에 텍스트로 저장)
export const vnTimestamp = (date = new Date()) => {
  const iso = vnIso(date);
  return `'${iso.slice(0, 10).replace(/-/g, ".")}  ${iso.slice(11, 19)}`;
};
