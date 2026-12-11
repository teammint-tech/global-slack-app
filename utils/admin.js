// 관리자 여부: env ADMIN_EMAILS (쉼표 구분) 목록에 있는 이메일
export const isAdmin = (email) =>
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean)
    .includes(email);
