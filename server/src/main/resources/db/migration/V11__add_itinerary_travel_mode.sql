-- 저장한 일정을 다시 열었을 때 어떤 이동 수단으로 만든 일정인지 알 수 있도록 함께 저장한다 (#481).
-- 기존 행은 어느 쪽으로 만들었는지 알 수 없어 NULL 로 둔다.
ALTER TABLE itineraries
    ADD COLUMN travel_mode enum('CAR','TRANSIT') NULL;
