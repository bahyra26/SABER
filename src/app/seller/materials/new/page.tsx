import type { Metadata } from "next";
import { SellerMaterialForm } from "./seller-material-form";

export const metadata: Metadata = { title: "Tambah material | SisaJadi" };

export default function NewMaterialPage() {
  return <SellerMaterialForm aiEnabled={process.env.NODE_ENV === "development"} />;
}
