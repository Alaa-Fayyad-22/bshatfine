import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { CouncilTermsPanel } from "@/components/admin/CouncilTermsPanel";
import { routing } from "@/i18n/routing";

// Municipal history (council terms): Admins and Editors.
// Behind AdminGuard (renders nothing until the session is confirmed).
export const instant = false;

export default async function AdminMunicipalHistoryPage({
  params,
}: PageProps<"/[locale]/admin/municipal-history">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <CouncilTermsPanel />;
}
