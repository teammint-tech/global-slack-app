# Incidents

Past production problems, newest first. Search here first when a user reports a problem; add an entry after resolving one.

Each entry: symptom, cause, fix, how to check, open items. Keep out staff names, emails and secret values (the repo goes public during deploy windows).

## 2026-12-22 - Task code step skipped for 메리츠화재

- Symptom: `/request-overtime` with project 메리츠화재 went straight to the time entry modal with an empty 작업 코드. No error shown. Shared modals, so `/part-time` takes the same path
- Cause: project names differed between two sheets. `PJ CODE` column D had `메리츠화재`; row 87 of the task-code tab had `메리츠` in column B, so its code was `메리츠_소재 제작_기타`. `groupTaskCodes` (`utils/sheets/projects.js`) only matches the `<Project>_` prefix and silently drops codes that match no project. A project with zero codes is treated as one that has none, so `features/shared/project-selection.js` skips the step
- Fix: sheet only, no code change or deploy. B87 and C87 changed to `메리츠화재`; column A is a formula (`=B&"_"&D&"_"&E`), so the code became `메리츠화재_소재 제작_기타`. Confirmed in the sheet on 2026-12-22; not yet confirmed in Slack
- Check when it happens again:
  1. The project name in `PJ CODE` column D and the task-code tab column B must be identical
  2. `Slack Bot 노출` must be TRUE on the row
  3. If every project is affected, compare `GOOGLE_TASK_CODES_TAB_NAME` with the actual tab name
- Timing: task codes are read on every request (no cache), so a code fix shows at once. `PJ CODE` changes take up to 5 minutes
- Open:
  - Overtime rows already submitted with an empty task code for this project were not checked
  - The mismatch is still silent. Possible follow-up: log a warning for visible codes that match no project
