-- 같은 계정으로 여러 기기에 로그인할 수 있도록 리프레시 토큰을 회원당 한 행이 아니라 로그인마다 한 행으로 저장한다 (#308).
CREATE TABLE login_sessions (
    id binary(16) NOT NULL,
    user_id binary(16) NOT NULL,
    -- 로그인을 시작한 클라이언트. 아래에서 옮기는 행은 어디서 로그인했는지 알 수 없어 비워 둔다.
    client enum('APP','WEB') DEFAULT NULL,
    token varchar(512) NOT NULL,
    expires_at datetime(6) NOT NULL,
    previous_token varchar(512) DEFAULT NULL,
    rotated_at datetime(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_login_sessions_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 배포 전에 발급한 토큰에는 세션 id 가 없어 서버가 회원 id 를 세션 id 로 본다.
-- 그 토큰이 계속 통하도록 옮기는 행의 id 를 user_id 와 같게 둔다.
INSERT INTO login_sessions (id, user_id, client, token, expires_at, previous_token, rotated_at)
SELECT user_id, user_id, NULL, token, expires_at, previous_token, rotated_at
FROM refresh_tokens;

-- refresh_tokens 는 여기서 지우지 않는다. 배포에 실패해 이전 버전으로 되돌아가면 그 버전이 이 테이블을 읽는다.
-- 새 코드는 더 쓰지 않으며, 되돌릴 일이 없어지면 나중 마이그레이션에서 지운다.
