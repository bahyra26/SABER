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
import { createMockApi } from "@/lib/api/mock-adapter";
import { createRealApi } from "@/lib/api/real-adapter";
import { roleLabels } from "@/lib/utils/format";
import {
  createInitialMockStore,
  fromPersistedSnapshot,
  toPersistedSnapshot,
  type MockStoreState,
  type PersistedMockSnapshot,
} from "@/mocks/store";
import type { UserVM } from "@/types/domain";

const STORAGE_KEY = "saber.dev.mock.v2";
const MODE_KEY = "saber.dev.mode.v1";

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
}: {
  children: ReactNode;
  canUseMock: boolean;
}) {
  const [store, setStore] = useState<MockStoreState>(() => createInitialMockStore());
  const [mode, setModeState] = useState<DataMode>(canUseMock ? "mock" : "real");
  const [hydrated, setHydrated] = useState(!canUseMock);
  const [revision, setRevision] = useState(0);

  const persistSnapshot = useCallback(
    (targetStore: MockStoreState) => {
      if (!canUseMock || typeof window === "undefined") return;
      try {
        const snap = toPersistedSnapshot(targetStore);
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
      } catch {
        // Ignore storage quota issues in restricted browser contexts.
      }
    },
    [canUseMock],
  );

  const bumpRevision = useCallback(() => {
    persistSnapshot(store);
    setRevision((n) => n + 1);
  }, [persistSnapshot, store]);

  useEffect(() => {
    if (!canUseMock || typeof window === "undefined") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedMode = window.sessionStorage.getItem(MODE_KEY);
        if (savedMode === "real" || savedMode === "mock") {
          setModeState(savedMode);
        }
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedMockSnapshot;
          if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.materials)) {
            setStore(fromPersistedSnapshot(parsed));
          }
        } else {
          setStore(createInitialMockStore(Date.now()));
        }
      } catch {
        setStore(createInitialMockStore());
      }
      setRevision((n) => n + 1);
      setHydrated(true);
    });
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
    },
    [canUseMock],
  );

  const resetDemoData = useCallback(() => {
    if (!canUseMock) return;
    setStore(createInitialMockStore(Date.now()));
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
    setRevision((n) => n + 1);
  }, [canUseMock]);

  const isMock = canUseMock && mode === "mock";

  const mockApi = useMemo(() => {
    if (!canUseMock) return null;
    return createMockApi({
      store,
      onMutate: () => {
        persistSnapshot(store);
        setRevision((n) => n + 1);
      },
    });
  }, [canUseMock, store, persistSnapshot]);

  const realApi = useMemo(() => createRealApi(), []);
  const activeApi = isMock && mockApi ? mockApi : realApi;

  const sessionUser = useMemo(() => {
    void revision;
    if (!isMock || !hydrated) return null;
    if (!store.currentUserId) return null;
    return store.users.find((u) => u.id === store.currentUserId) ?? null;
  }, [isMock, hydrated, revision, store]);

  const sellerSessionVerified = useMemo(() => {
    void revision;
    if (!isMock || !hydrated || !sessionUser) return false;
    return (
      sessionUser.role === "seller" &&
      store.sellerSessionVerifiedForUserId === sessionUser.id
    );
  }, [isMock, hydrated, revision, sessionUser, store]);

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
            {ctx.isMock ? "DEMO / MOCK DATA" : "REAL / CONVEX MODE"}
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
            {ctx.isMock ? "Pindah ke Mode Real" : "Kembali ke Mock Demo"}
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
