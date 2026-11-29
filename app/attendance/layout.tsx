import type { Metadata } from "next";
import { noIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = noIndexMetadata("My Attendance");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
