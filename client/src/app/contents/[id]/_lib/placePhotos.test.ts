import { describe, expect, it } from "vitest";

import { placePhotos } from "./placePhotos";

describe("placePhotos", () => {
  it("대표 사진을 맨 앞에 두고 나머지를 잇는다", () => {
    expect(
      placePhotos({ imageUrl: "https://a/1.jpg", imageUrls: ["https://a/2"] }),
    ).toEqual(["https://a/1.jpg", "https://a/2"]);
  });

  it("같은 사진은 http와 https만 달라도 한 번만 담는다", () => {
    expect(
      placePhotos({
        imageUrl: "https://a/1.jpg",
        imageUrls: ["http://a/1.jpg", "https://a/2.jpg", "https://a/2.jpg"],
      }),
    ).toEqual(["https://a/1.jpg", "https://a/2.jpg"]);
  });

  it("사진이 없으면 비어 있다", () => {
    expect(placePhotos({ imageUrl: null, imageUrls: ["", " "] })).toEqual([]);
  });
});
