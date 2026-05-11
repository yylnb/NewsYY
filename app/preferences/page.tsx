import { PreferenceWizard } from "@/components/PreferenceWizard";
import { getPublicApiBaseUrl } from "@/lib/config/env";

export default function PreferencesPage() {
  return <PreferenceWizard apiBaseUrl={getPublicApiBaseUrl()} />;
}
