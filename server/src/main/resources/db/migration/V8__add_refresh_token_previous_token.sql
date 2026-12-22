-- 토큰 교체 응답을 받지 못한 브라우저가 직전 토큰으로 다시 와도 잠깐 받아 주기 위해 직전 토큰과 교체 시각을 남긴다 (#306).
-- 아직 교체된 적 없는 행과 새로 로그인한 행에는 값이 없으므로 nullable 로 추가한다.
ALTER TABLE refresh_tokens
    ADD COLUMN previous_token VARCHAR(512) NULL,
    ADD COLUMN rotated_at DATETIME(6) NULL;
