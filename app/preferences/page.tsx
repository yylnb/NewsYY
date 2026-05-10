import { PreferencesConsole } from "@/components/PreferencesConsole";
import { getDefaultRecipientEmail, getPublicApiBaseUrl } from "@/lib/config/env";

export default function PreferencesPage() {
  return (
    <PreferencesConsole
      apiBaseUrl={getPublicApiBaseUrl()}
      defaultRecipientEmail={getDefaultRecipientEmail()}
    />
  );
}
