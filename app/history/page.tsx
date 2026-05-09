import { HistoryConsole } from "@/components/HistoryConsole";
import { getPublicApiBaseUrl } from "@/lib/config/env";

export default function HistoryPage() {
  return <HistoryConsole apiBaseUrl={getPublicApiBaseUrl()} />;
}
