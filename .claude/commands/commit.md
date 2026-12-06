---
description: git-convention 스킬 규칙에 따라 현재 변경사항을 논리적 단위로 분류하고 커밋합니다 (server·app·client 공통).
---

`.claude/skills/git-convention/SKILL.md`의 규칙에 따라 현재 변경사항을 커밋해 주세요.

1. `git status`와 `git diff`로 staged/unstaged 변경사항을 모두 파악합니다.
2. 변경사항을 스킬의 커밋 타입 기준으로 논리적 단위로 묶습니다. 관련 없는 변경은 반드시 별도 커밋으로 나눕니다.
3. 변경된 파일이 속한 스택(server·app·client)의 커밋 전 확인 명령을 실행합니다.
4. 각 단위를 `git add <관련 파일>`로 골라 스테이징하고 스킬의 메시지 형식으로 커밋합니다.
   - 브랜치는 `<type>/<issue_number>`(worktree면 `<type>/<issue_number>-work`) 형식이므로, 브랜치명의 이슈 번호를 푸터에 `#<issue_number>`로 참조합니다.
   - 훅이 커밋을 막으면 `--no-verify`로 우회하지 말고 원인을 고친 뒤 다시 커밋합니다.
5. `git log --oneline -10`으로 이력을, `git status`로 남은 변경이 없는지 확인합니다.

$ARGUMENTS
