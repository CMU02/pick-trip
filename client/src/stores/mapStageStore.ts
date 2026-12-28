import { create } from "zustand";

import type { DamiMapView } from "@/types/dami";
import type { MapScene } from "@/types/mapScene";

interface MapStageState {
  scene: MapScene | null;
  // 지금 지도에 보이는 범위. 지도가 없거나 읽지 못하면 null이다.
  bounds: DamiMapView | null;
  selectedId: string | null;
  hotId: string | null;
  // 대화 화면의 패널. 아직 모르면 null이고 그때는 html[data-talk]을 본다.
  panel: "open" | "floating" | null;
  // 지도에 보일 것이 없다고 알린 화면. 그 화면에서만 지도 자리를 없앤다.
  blankOwner: MapScene["owner"] | null;

  setScene: (scene: MapScene) => void;
  clearScene: (owner: MapScene["owner"]) => void;
  setBounds: (bounds: DamiMapView | null) => void;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  setPanel: (panel: MapStageState["panel"]) => void;
  setBlank: (owner: MapScene["owner"], isBlank: boolean) => void;
}

// 화면과 이어지는 지도 사이의 약속. 화면은 카카오 지도 객체를 직접 만지지 않는다.
export const useMapStageStore = create<MapStageState>((set) => ({
  scene: null,
  bounds: null,
  selectedId: null,
  hotId: null,
  panel: null,
  blankOwner: null,

  setScene: (scene) =>
    set((s) =>
      s.scene?.owner === scene.owner
        ? { scene }
        : { scene, selectedId: null, hotId: null },
    ),

  // 새 화면이 장면을 놓은 뒤에 앞 화면이 정리될 수 있어, 자기 장면일 때만 지운다.
  clearScene: (owner) =>
    set((s) =>
      s.scene?.owner === owner
        ? { scene: null, selectedId: null, hotId: null }
        : s,
    ),

  setBounds: (bounds) => set({ bounds }),
  select: (selectedId) => set({ selectedId }),
  hover: (hotId) => set({ hotId }),
  setPanel: (panel) => set({ panel }),

  // clearScene과 같은 까닭으로, 끌 때는 자기 표시일 때만 끈다.
  setBlank: (owner, isBlank) =>
    set((s) => {
      if (isBlank) return { blankOwner: owner };
      return s.blankOwner === owner ? { blankOwner: null } : s;
    }),
}));
