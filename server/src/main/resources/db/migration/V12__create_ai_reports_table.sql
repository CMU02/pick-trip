-- AI 가 만든 답을 신고받아 저장한다 (#498). 누가 신고했는지는 남기지 않고 접수 1년 뒤 지운다.
CREATE TABLE ai_reports (
    id bigint NOT NULL AUTO_INCREMENT,
    target enum('DAMI_REPLY','ITINERARY') NOT NULL,
    reason enum('DANGEROUS','INACCURATE','OFFENSIVE','OTHER') NOT NULL,
    content varchar(4000) NOT NULL,
    question varchar(500) DEFAULT NULL,
    detail varchar(300) DEFAULT NULL,
    created_at datetime(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_ai_reports_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
