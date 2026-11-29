import type { Metadata } from "next";
import { noIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = noIndexMetadata("Samskara Moderation");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
