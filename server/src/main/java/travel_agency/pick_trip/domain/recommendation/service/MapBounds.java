package travel_agency.pick_trip.domain.recommendation.service;

/** 후보를 고를 지도 범위(위도·경도, 경계 포함). 만드는 쪽이 south &lt; north, west &lt; east 인 유한한 값을 보장한다. */
public record MapBounds(double south, double west, double north, double east) {}
