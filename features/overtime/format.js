// 초과근무 시트 값 표기 변환 (날짜, 시간, 표 셀, 인용)
import { toHHMM, toIsoDate, toMinutes } from "../../utils/sheetFormat.js";

// 날짜/시간 변환은 utils/sheetFormat.js 공용 함수 (초과근무 모듈의 기존 이름 유지)
const _date = toIsoDate;
const _hhmm = (t) => toHHMM(t);
const _minutes = toMinutes;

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
