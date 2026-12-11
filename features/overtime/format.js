// 초과근무 시트 값 표기 변환 (날짜, 시간, 표 셀, 인용)
// 시트 날짜 "2026-09-28", "2026. 9. 28", "2026.09.28" → "2026-09-28"
const _date = (d = "") => {
  const m = String(d).replace(/\s/g, "").match(/^(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : String(d);
};

// 시트 시간 "3:00", "18:00:00", "오후 6:00:00" → "03:00", "18:00", "18:00"
const _hhmm = (t = "") => {
  const m = String(t).match(/^(?:(오전|오후)\s+)?(\d{1,2}):(\d{2})/);
  if (!m) return t;
  let h = Number(m[2]);
  if (m[1]) h = (h % 12) + (m[1] === "오후" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${m[3]}`;
};

const _minutes = (t) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

// 여러 줄 사유도 줄마다 인용 처리
const _quote = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join("\n");

const _hours = (list) =>
  Number(
    (
      list.reduce(
        (sum, e) => sum + _minutes(e.endTime) - _minutes(e.startTime),
        0,
      ) / 60
    ).toFixed(2),
  );

// 표 셀: 줄바꿈/파이프가 표를 깨지 않도록 정리
const _cell = (v) =>
  String(v || "-")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|");

export { _date, _hhmm, _minutes, _quote, _hours, _cell };
