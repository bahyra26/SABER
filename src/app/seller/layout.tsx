import type { ReactNode } from "react";
import { SellerShell } from "@/components/layouts/role-shells";

export default function SellerLayout({ children }: { children: ReactNode }) {
  return <SellerShell>{children}</SellerShell>;
}
