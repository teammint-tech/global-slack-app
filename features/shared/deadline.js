const OVERTIME_DEADLINE_DAYS = 3;
const OVERTIME_DEADLINE_MESSAGE = "초과근무일로부터 3일 이내에만 신청할 수 있습니다.";

// 베트남 시간(UTC+7) 기준 달력일로 계산. 월요일 초과근무는 목요일까지 신청 가능, 미래 날짜는 허용
// ponytail: 달력일 기준, 영업일(주말/공휴일 제외)이 필요하면 여기만 수정
const isWithinOvertimeDeadline = (dateStr, now = new Date()) => {
  const todayVn = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const daysAgo = (Date.parse(todayVn) - Date.parse(dateStr)) / (24 * 60 * 60 * 1000);
  return daysAgo <= OVERTIME_DEADLINE_DAYS;
};

export { isWithinOvertimeDeadline, OVERTIME_DEADLINE_MESSAGE };
