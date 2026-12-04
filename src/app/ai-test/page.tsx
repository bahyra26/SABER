import { notFound } from "next/navigation";
import { MaterialTest } from "./material-test";

export default function AiTestPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <MaterialTest />;
}
