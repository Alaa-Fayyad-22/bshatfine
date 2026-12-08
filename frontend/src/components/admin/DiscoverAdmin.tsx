"use client";

import { useTranslations } from "next-intl";
import { isAdmin } from "@/lib/auth-api";
import { useAdminUser } from "./AdminGuard";
import { DiscoverHeaderForm } from "./DiscoverHeaderForm";
import { SpringsPanel } from "./SpringsPanel";

// The Discover page admin: the page header (Admins only: the API refuses
// Editors, so the form is not even shown to them, and nothing is fetched) and
// the springs (Admins and Editors).
export function DiscoverAdmin() {
  const t = useTranslations("Admin.discover");
  const admin = isAdmin(useAdminUser());

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-bold md:text-3xl">{t("title")}</h1>
      <p className="mt-2 max-w-prose text-ink/80">{t("intro")}</p>
      {admin && <DiscoverHeaderForm />}
      <SpringsPanel />
    </div>
  );
}
