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
import { REGION_LABELS, type Region } from "@/types/region";

import styles from "./chat.module.css";

interface RegionDialogProps {
  request: { region: Region; dropCount: number } | null;
  onAnswer: (ok: boolean) => void;
}

// 한 여행은 한 지역이라, 지역을 바꾸면 다른 지역에서 담은 곳이 빠진다.
export function RegionDialog({ request, onAnswer }: RegionDialogProps) {
  if (!request) return null;
  const region = REGION_LABELS[request.region];

  return (
    <AlertDialog open onOpenChange={(open) => !open && onAnswer(false)}>
      <AlertDialogContent className={styles.theme}>
        <AlertDialogHeader>
          <AlertDialogTitle>{region} 여행으로 정할까요?</AlertDialogTitle>
          <AlertDialogDescription>
            한 일정에는 한 지역만 담을 수 있어요. 다른 지역에서 담은{" "}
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
            {region}만 남기기
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
