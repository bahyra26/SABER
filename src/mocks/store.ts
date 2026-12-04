import {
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
  TransactionVM,
  UserVM,
} from "../types/domain";

export type MockStoreState = {
  currentUserId: string | null;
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
  auditLogs: AuditLogVM[];
  idempotency: Record<string, string>;
};

export function createInitialMockStore(): MockStoreState {
  const users = createDemoUsers();
  const materials = createDemoMaterials();
  const credentials: Record<string, string> = {};
  for (const user of users) {
    credentials[user.email.toLowerCase()] = "demo1234";
  }
  return {
    currentUserId: null,
    users,
    credentials,
    materials,
    cartByUser: createDemoCart(materials),
    checkoutDrafts: {},
    orders: createDemoOrders(materials),
    transactions: createDemoTransactions(),
    favoritesByUser: {
      "buyer-1": ["mat-textile-1", "mat-expired-1", "mat-soldout-1"],
    },
    notifications: createDemoNotifications(),
    reports: createDemoReports(),
    auditLogs: createDemoAuditLogs(),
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
    credentials: base.credentials,
  };
}
