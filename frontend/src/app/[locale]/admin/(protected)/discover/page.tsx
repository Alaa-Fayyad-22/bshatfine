import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { DiscoverAdmin } from "@/components/admin/DiscoverAdmin";
import { routing } from "@/i18n/routing";

// Behind AdminGuard (renders nothing until the session is confirmed).
export const instant = false;

// Admins and Editors: the springs. The page header form inside is Admin only.
export default async function AdminDiscoverPage({ params }: PageProps<"/[locale]/admin/discover">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return <DiscoverAdmin />;
}
