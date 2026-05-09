import { BriefingConsole } from "@/components/BriefingConsole";
import {
  getAppEnvironmentLabel,
  getDefaultRecipientEmail,
  getPublicApiBaseUrl,
} from "@/lib/config/env";

export default function HomePage() {
  const dateLabel = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).format(new Date());

  return (
    <BriefingConsole
      apiBaseUrl={getPublicApiBaseUrl()}
      defaultRecipientEmail={getDefaultRecipientEmail()}
      environmentLabel={getAppEnvironmentLabel()}
      dateLabel={dateLabel}
    />
  );
}
