import type { ReactNode } from "react";
import { AdminShell } from "@/components/layouts/role-shells";

export default function AdminProtectedLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
