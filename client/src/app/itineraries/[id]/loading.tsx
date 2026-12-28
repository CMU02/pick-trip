import { ItinerarySkeleton } from "@/app/itinerary/_components/ItinerarySkeleton";

export default function Loading() {
  return (
    <main className="member-only flex flex-1 flex-col">
      <ItinerarySkeleton />
    </main>
  );
}
