import { BriefingConsole } from "@/components/BriefingConsole";
import { getAppEnvironmentLabel, getPublicApiBaseUrl } from "@/lib/config/env";

export const dynamic = "force-dynamic";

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
      environmentLabel={getAppEnvironmentLabel()}
      dateLabel={dateLabel}
    />
  );
}
