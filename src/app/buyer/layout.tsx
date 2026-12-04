import type { ReactNode } from "react";
import { BuyerShell } from "@/components/layouts/role-shells";

export default function BuyerLayout({ children }: { children: ReactNode }) {
  return <BuyerShell>{children}</BuyerShell>;
}
