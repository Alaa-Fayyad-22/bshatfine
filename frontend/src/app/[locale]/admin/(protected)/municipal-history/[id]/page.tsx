import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { CouncilTermForm } from "@/components/admin/CouncilTermForm";
import { routing } from "@/i18n/routing";

// Cache Components needs at least one param to prerender the route shell. The
// term itself is loaded in the browser, so no real id is needed here.
// Behind AdminGuard (renders nothing until the session is confirmed).
export const instant = false;

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default async function EditCouncilTermPage({
  params,
}: PageProps<"/[locale]/admin/municipal-history/[id]">) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <CouncilTermForm key={id} id={id} />;
}
