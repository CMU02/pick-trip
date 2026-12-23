-- 휴무일 판단에 쓰는 공휴일 (#307). 한국천문연구원 특일 정보 API 를 매일 받아 채운다.
CREATE TABLE public_holidays (
    holiday_date date NOT NULL,
    name varchar(100) NOT NULL,
    PRIMARY KEY (holiday_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
