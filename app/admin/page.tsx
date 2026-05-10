import { AdminConsole } from "@/components/AdminConsole";
import { getPublicApiBaseUrl } from "@/lib/config/env";

export default function AdminPage() {
  return <AdminConsole apiBaseUrl={getPublicApiBaseUrl()} />;
}
