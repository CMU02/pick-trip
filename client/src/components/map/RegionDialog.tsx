import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { withRo } from "@/lib/dami/conditions";
import { REGION_LABELS, type Region } from "@/types/region";

interface RegionDialogProps {
  request: { region: Region; dropCount: number; keepCount: number } | null;
  onAnswer: (ok: boolean) => void;
}

// 한 여행은 한 지역이라, 지역을 바꾸면 다른 지역에서 담은 곳이 빠진다.
export function RegionDialog({ request, onAnswer }: RegionDialogProps) {
  if (!request) return null;
  const region = REGION_LABELS[request.region];
  const { title, accept } =
    request.keepCount > 0
      ? { title: `${region}만 남길까요?`, accept: `${region}만 남기기` }
      : {
          title: `바구니를 비우고 ${withRo(region)} 바꿀까요?`,
          accept: "비우고 바꾸기",
        };

  return (
    <AlertDialog open onOpenChange={(open) => !open && onAnswer(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            한 여행에는 한 지역만 담을 수 있어요. 다른 지역에서 담은{" "}
            {request.dropCount}곳은 바구니에서 빠져요.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-lg">
            그대로 두기
          </AlertDialogCancel>
          <AlertDialogAction
            className="rounded-lg"
            onClick={() => onAnswer(true)}
          >
            {accept}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
