import { AccountConsole } from "@/components/AccountConsole";
import { getPublicApiBaseUrl } from "@/lib/config/env";

export default function AccountPage() {
  return <AccountConsole apiBaseUrl={getPublicApiBaseUrl()} />;
}
