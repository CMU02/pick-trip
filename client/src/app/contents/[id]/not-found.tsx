import NotFound from "@/app/not-found";
import { NoMap } from "@/components/map/NoMap";

export { metadata } from "@/app/not-found";

/** 없는 장소. 화면은 다른 404와 같고 지도 자리만 없앤다. */
export default function PlaceNotFound() {
  return (
    <>
      <NoMap />
      <NotFound />
    </>
  );
}
