import {
  DEMO_BASE_MS,
  createDemoAuditLogs,
  createDemoCart,
  createDemoMaterials,
  createDemoNotifications,
  createDemoOrders,
  createDemoReports,
  createDemoTransactions,
  createDemoUsers,
} from "./fixtures";
import type {
  AuditLogVM,
  CartItemVM,
  CheckoutDraftVM,
  MaterialVM,
  NotificationVM,
  OrderVM,
  ReportVM,
  ReviewVM,
  TransactionVM,
  UserVM,
} from "../types/domain";

export type MockStoreState = {
  currentUserId: string | null;
  sellerSessionVerifiedForUserId: string | null;
  users: UserVM[];
  credentials: Record<string, string>;
  materials: MaterialVM[];
  cartByUser: Record<string, CartItemVM[]>;
  checkoutDrafts: Record<string, CheckoutDraftVM>;
  orders: OrderVM[];
  transactions: TransactionVM[];
  favoritesByUser: Record<string, string[]>;
  notifications: NotificationVM[];
  reports: ReportVM[];
  reviews: ReviewVM[];
  auditLogs: AuditLogVM[];
  idempotency: Record<string, string>;
};

export function createInitialMockStore(baseMs = DEMO_BASE_MS): MockStoreState {
  const users = createDemoUsers();
  const materials = createDemoMaterials(baseMs);
  const credentials: Record<string, string> = {};
  for (const user of users) {
    credentials[user.email.toLowerCase()] = "demo1234";
  }
  return {
    currentUserId: null,
    sellerSessionVerifiedForUserId: null,
    users,
    credentials,
    materials,
    cartByUser: createDemoCart(materials),
    checkoutDrafts: {},
    orders: createDemoOrders(materials, baseMs),
    transactions: createDemoTransactions(baseMs),
    favoritesByUser: {
      "buyer-1": ["mat-textile-1", "mat-expired-1", "mat-soldout-1"],
    },
    notifications: createDemoNotifications(baseMs),
    reports: createDemoReports(baseMs),
    reviews: [],
    auditLogs: createDemoAuditLogs(baseMs),
    idempotency: {},
  };
}

export type PersistedMockSnapshot = Omit<MockStoreState, "credentials">;

export function toPersistedSnapshot(state: MockStoreState): PersistedMockSnapshot {
  const { credentials: _ignored, ...rest } = state;
  void _ignored;
  return rest;
}

export function fromPersistedSnapshot(snapshot: PersistedMockSnapshot): MockStoreState {
  const base = createInitialMockStore();
  return {
    ...base,
    ...snapshot,
    reviews: snapshot.reviews ?? [],
    sellerSessionVerifiedForUserId: snapshot.sellerSessionVerifiedForUserId ?? null,
    credentials: base.credentials,
  };
}
