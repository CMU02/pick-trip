import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiConsent } from '../services/aiConsent';
import { useStartItinerary } from './useStartItinerary';

const { app, navigate } = vi.hoisted(() => ({
  app: {
    isGuest: false,
    setInitialStops: vi.fn(),
    setInitialItineraryId: vi.fn(),
    setInitialItineraryTitle: vi.fn(),
    setSkipCompanion: vi.fn(),
    getDecided: () => ({ companion: false }),
    resetDamiChat: vi.fn(),
  },
  navigate: vi.fn(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate }) }));
vi.mock('../contexts/AppStateContext', () => ({ useAppState: () => app }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('일정 만들기 버튼', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    app.isGuest = false;
    await aiConsent.clear();
  });

  it('동의하면 일정 화면으로 한 번만 간다', async () => {
    const start = useStartItinerary();
    start('dami');
    start('dami');
    await settle();
    expect(aiConsent.getState().asking).toBe('itinerary');
    expect(navigate).not.toHaveBeenCalled();
    aiConsent.answer(true);
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(app.setSkipCompanion).toHaveBeenCalledWith(true);
  });

  it('거절하면 대화도 화면도 그대로 둔다', async () => {
    useStartItinerary()('basket');
    await settle();
    aiConsent.answer(false);
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(app.resetDamiChat).not.toHaveBeenCalled();
    expect(app.setInitialStops).not.toHaveBeenCalled();
  });

  it('비로그인은 앱이 규칙으로 만들어 묻지 않는다', async () => {
    app.isGuest = true;
    useStartItinerary()('basket');
    await settle();
    expect(aiConsent.getState().asking).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
