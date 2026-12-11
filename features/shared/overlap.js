// "HH:MM" 또는 시트 형식 "오전 H:MM:SS" / "오후 H:MM:SS" -> 분 단위 정수
const _parseKo = (t) => {
  const ko = t.match(/^(오전|오후)\s+(\d{1,2}):(\d{2})/);
  if (!ko) return null;
  const isPm = ko[1] === '오후';
  let h = Number(ko[2]);
  if (isPm && h !== 12) h += 12;
  if (!isPm && h === 12) h = 0;
  return h * 60 + Number(ko[3]);
};

export const toMinutes = (t) => {
  if (!t) return 0;
  const ko = _parseKo(t);
  if (ko !== null) return ko;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

// 시트 시간 "오전/오후 H:MM:SS" -> "HH:MM"
const _fmtTime = (t) => {
  if (!t) return '--:--';
  const ko = _parseKo(t);
  if (ko === null) return t.substring(0, 5);
  return `${String(Math.floor(ko / 60)).padStart(2, '0')}:${String(ko % 60).padStart(2, '0')}`;
};

// [newStart, newEnd) 와 겹치는 기록만 반환
const _getOverlaps = (records, newStart, newEnd) => {
  const s = toMinutes(newStart);
  const e = toMinutes(newEnd);
  return records.filter(({ startTime, endTime }) => s < toMinutes(endTime) && e > toMinutes(startTime));
};

const _lines = (records) =>
  records.slice(-10).map((r) => `• ${_fmtTime(r.startTime)}~${_fmtTime(r.endTime)}  ${r.taskCode}`).join('\n');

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
