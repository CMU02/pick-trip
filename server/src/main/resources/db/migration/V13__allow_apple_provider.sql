-- Apple 로그인 회원을 저장할 수 있게 한다 (#505).
-- users 는 Flyway 를 넣기 전에 만들어져 provider 가 ENUM 일 수도 VARCHAR 일 수도 있다. VARCHAR 면 바꿀 것이 없다.
-- ENUM 이면 지금 목록 맨 뒤에 APPLE 만 붙인다. 기존 값의 순서가 그대로라 저장된 행은 바뀌지 않는다.
-- MODIFY 에 적지 않은 속성은 사라지므로 문자 집합, 정렬 규칙, NULL 허용 여부를 지금 값 그대로 다시 적는다.
SET @add_apple = (
    SELECT CONCAT(
        'ALTER TABLE users MODIFY COLUMN provider ',
        LEFT(COLUMN_TYPE, CHAR_LENGTH(COLUMN_TYPE) - 1), ',''APPLE'')',
        ' CHARACTER SET ', CHARACTER_SET_NAME,
        ' COLLATE ', COLLATION_NAME,
        IF(IS_NULLABLE = 'NO', ' NOT NULL', ' NULL'))
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'users'
      AND COLUMN_NAME = 'provider'
      AND DATA_TYPE = 'enum'
      AND LOCATE('''APPLE''', COLUMN_TYPE) = 0
);
-- 바꿀 것이 없으면 아무 일도 하지 않는 문장을 실행한다.
SET @add_apple = COALESCE(@add_apple, 'DO 0');
PREPARE add_apple FROM @add_apple;
EXECUTE add_apple;
DEALLOCATE PREPARE add_apple;
