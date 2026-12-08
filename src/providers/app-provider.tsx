"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AppApi, DataMode } from "@/lib/api/contracts";
import {
  createRealApi,
  getStoredRealSellerVerifiedUserId,
} from "@/lib/api/real-adapter";
import { roleLabels } from "@/lib/utils/format";
import type { MockStoreState, PersistedMockSnapshot } from "@/mocks/store";
import type { UserVM } from "@/types/domain";

const STORAGE_KEY = "saber.dev.mock.v2";
const MODE_KEY = "saber.dev.mode.v1";

type MockModuleBundle = {
  createMockApi: typeof import("@/lib/api/mock-adapter").createMockApi;
  createInitialMockStore: typeof import("@/mocks/store").createInitialMockStore;
  fromPersistedSnapshot: typeof import("@/mocks/store").fromPersistedSnapshot;
  toPersistedSnapshot: typeof import("@/mocks/store").toPersistedSnapshot;
};

type AppContextValue = {
  canUseMock: boolean;
  mode: DataMode;
  isMock: boolean;
  setMode: (next: DataMode) => void;
  hydrated: boolean;
  revision: number;
  sessionUser: UserVM | null;
  sellerSessionVerified: boolean;
  api: AppApi;
  resetDemoData: () => void;
  bumpRevision: () => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  children,
  canUseMock,
  hasConvexBackend = false,
}: {
  children: ReactNode;
  canUseMock: boolean;
  hasConvexBackend?: boolean;
}) {
  const defaultMode: DataMode = hasConvexBackend
    ? "real"
    : canUseMock
      ? "mock"
      : "real";

  const [mockModules, setMockModules] = useState<MockModuleBundle | null>(null);
  const [store, setStore] = useState<MockStoreState | null>(null);
  const [mode, setModeState] = useState<DataMode>(defaultMode);
  const [mockHydrated, setMockHydrated] = useState(!canUseMock);
  const [realHydrated, setRealHydrated] = useState(!hasConvexBackend);
  const [realSessionUser, setRealSessionUser] = useState<UserVM | null>(null);
  const [realSellerVerifiedUserId, setRealSellerVerifiedUserId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [realRefreshTick, setRealRefreshTick] = useState(0);

  const persistSnapshot = useCallback(
    (targetStore: MockStoreState | null) => {
      if (!canUseMock || !targetStore || !mockModules || typeof window === "undefined") return;
      try {
        const snap = mockModules.toPersistedSnapshot(targetStore);
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
      } catch {
        // Ignore storage quota issues in restricted browser contexts.
      }
    },
    [canUseMock, mockModules],
  );

  const bumpRevision = useCallback(() => {
    persistSnapshot(store);
    setRevision((n) => n + 1);
  }, [persistSnapshot, store]);

  useEffect(() => {
    if (!canUseMock || typeof window === "undefined") return;
    let cancelled = false;
    void (async () => {
      try {
        const [adapterMod, storeMod] = await Promise.all([
          import("@/lib/api/mock-adapter"),
          import("@/mocks/store"),
        ]);
        if (cancelled) return;
        setMockModules({
          createMockApi: adapterMod.createMockApi,
          createInitialMockStore: storeMod.createInitialMockStore,
          fromPersistedSnapshot: storeMod.fromPersistedSnapshot,
          toPersistedSnapshot: storeMod.toPersistedSnapshot,
        });
        const savedMode = window.sessionStorage.getItem(MODE_KEY);
        if (savedMode === "real" || savedMode === "mock") {
          setModeState(savedMode);
        }
        try {
          const raw = window.sessionStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PersistedMockSnapshot;
            if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.materials)) {
              setStore(storeMod.fromPersistedSnapshot(parsed));
            } else {
              setStore(storeMod.createInitialMockStore(Date.now()));
            }
          } else {
            setStore(storeMod.createInitialMockStore(Date.now()));
          }
        } catch {
          setStore(storeMod.createInitialMockStore(Date.now()));
        }
      } catch {
        // Mock modules unavailable in restricted context.
      } finally {
        if (!cancelled) {
          setRevision((n) => n + 1);
          setMockHydrated(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canUseMock]);

  const setMode = useCallback(
    (next: DataMode) => {
      if (!canUseMock) return;
      setModeState(next);
      try {
        window.sessionStorage.setItem(MODE_KEY, next);
      } catch {
        // Ignore storage write failures.
      }
      setRevision((n) => n + 1);
      if (next === "real") {
        setRealRefreshTick((n) => n + 1);
      }
    },
    [canUseMock],
  );

  const resetDemoData = useCallback(() => {
    if (!canUseMock || !mockModules) return;
    setStore(mockModules.createInitialMockStore(Date.now()));
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
    setRevision((n) => n + 1);
  }, [canUseMock, mockModules]);

  const isMock = canUseMock && mode === "mock";

  const mockApi = useMemo(() => {
    if (!canUseMock || !store || !mockModules) return null;
    return mockModules.createMockApi({
      store,
      onMutate: () => {
        persistSnapshot(store);
        setRevision((n) => n + 1);
      },
    });
  }, [canUseMock, store, mockModules, persistSnapshot]);

  const realApi = useMemo(
    () =>
      createRealApi({
        onUserChange: (user) => {
          setRealSessionUser(user);
          setRealSellerVerifiedUserId(getStoredRealSellerVerifiedUserId());
          setRealHydrated(true);
        },
        onMutate: () => {
          setRealSellerVerifiedUserId(getStoredRealSellerVerifiedUserId());
          setRevision((n) => n + 1);
        },
      }),
    [],
  );

  useEffect(() => {
    if (isMock) return;
    let active = true;
    void (async () => {
      try {
        const user = await realApi.auth.me();
        if (!active) return;
        setRealSessionUser(user);
        setRealSellerVerifiedUserId(getStoredRealSellerVerifiedUserId());
      } catch {
        if (!active) return;
        setRealSessionUser(null);
      } finally {
        if (active) setRealHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [isMock, realApi, realRefreshTick]);

  const activeApi = isMock && mockApi ? mockApi : realApi;
  const hydrated = isMock ? mockHydrated : realHydrated && mockHydrated;

  const sessionUser = useMemo(() => {
    void revision;
    if (!hydrated) return null;
    if (!isMock) return realSessionUser;
    if (!store || !store.currentUserId) return null;
    return store.users.find((u) => u.id === store.currentUserId) ?? null;
  }, [isMock, hydrated, revision, store, realSessionUser]);

  const sellerSessionVerified = useMemo(() => {
    void revision;
    if (!hydrated || !sessionUser || sessionUser.role !== "seller") return false;
    if (!isMock) {
      return realSellerVerifiedUserId === sessionUser.id;
    }
    return store?.sellerSessionVerifiedForUserId === sessionUser.id;
  }, [isMock, hydrated, revision, sessionUser, store, realSellerVerifiedUserId]);

  const value = useMemo<AppContextValue>(
    () => ({
      canUseMock,
      mode: isMock ? "mock" : "real",
      isMock,
      setMode,
      hydrated,
      revision,
      sessionUser,
      sellerSessionVerified,
      api: activeApi,
      resetDemoData,
      bumpRevision,
    }),
    [
      canUseMock,
      isMock,
      setMode,
      hydrated,
      revision,
      sessionUser,
      sellerSessionVerified,
      activeApi,
      resetDemoData,
      bumpRevision,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      {canUseMock && (
        <Suspense fallback={null}>
          <DevModeBar />
        </Suspense>
      )}
      {children}
    </AppContext.Provider>
  );
}

function DevModeBar() {
  const pathname = usePathname();
  const ctx = useContext(AppContext);
  if (!ctx || !ctx.canUseMock || pathname === "/ai-test") return null;

  return (
    <div
      lang="id"
      className="border-b border-zinc-300 bg-zinc-100 px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-zinc-400 bg-white px-1.5 py-0.5 font-mono font-semibold dark:border-zinc-600 dark:bg-zinc-800">
            {ctx.isMock ? "DEMO / MOCK DATA" : "REAL / CONVEX LIVE"}
          </span>
          <span className="text-zinc-700 dark:text-zinc-300">
            {ctx.sessionUser
              ? `${ctx.sessionUser.name} (${roleLabels[ctx.sessionUser.role]})`
              : "Belum masuk"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => ctx.setMode(ctx.isMock ? "real" : "mock")}
            className="rounded border border-zinc-400 bg-white px-2 py-0.5 hover:bg-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:hover:bg-zinc-700"
          >
            {ctx.isMock ? "Pindah ke Mode Real (Convex)" : "Coba Mode Mock Demo"}
          </button>
          {ctx.isMock && (
            <button
              type="button"
              onClick={ctx.resetDemoData}
              className="rounded border border-zinc-400 bg-white px-2 py-0.5 hover:bg-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:hover:bg-zinc-700"
            >
              Reset Data Demo
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp harus dipanggil di dalam AppProvider.");
  return ctx;
}
