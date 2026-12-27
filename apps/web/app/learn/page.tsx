import type { Metadata } from "next";
import { LearnScreen } from "../../features/learn/learn-screen.tsx";

export const metadata: Metadata = { title: "Learn Go-Stop" };

export default function LearnPage() {
  return <LearnScreen />;
}
