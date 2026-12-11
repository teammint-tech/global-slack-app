import { toHHMM, toMinutes } from '../../utils/sheetFormat.js';

export { toMinutes };

// [newStart, newEnd) 와 겹치는 기록만 반환
const _getOverlaps = (records, newStart, newEnd) => {
  const s = toMinutes(newStart);
  const e = toMinutes(newEnd);
  return records.filter(({ startTime, endTime }) => s < toMinutes(endTime) && e > toMinutes(startTime));
};

const _lines = (records) =>
  records.slice(-10).map((r) => `• ${toHHMM(r.startTime, '--:--')}~${toHHMM(r.endTime, '--:--')}  ${r.taskCode}`).join('\n');

// 겹침 에러 메시지 반환 (없으면 null)
// 시트에 저장된 기록과 겹치면 "이미 기록 있음", 이번 신청의 앞 항목과만 겹치면 시간 분배 안내
export const getOverlapError = ({ savedEntries = [], bufferedEntries = [], timeStart, timeEnd, createdDate }) => {
  const saved = _getOverlaps(savedEntries, timeStart, timeEnd);
  if (saved.length > 0) {
    return `이미 ${createdDate}에 겹치는 기록이 있습니다:\n${_lines(saved)}`;
  }
  const buffered = _getOverlaps(bufferedEntries, timeStart, timeEnd);
  if (buffered.length > 0) {
    return `이번 신청의 앞 항목과 시간이 겹칩니다:\n${_lines(buffered)}\n작업 코드별로 시간을 나눠 입력해주세요.`;
  }
  return null;
};
