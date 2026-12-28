import { setRequestLocale } from "next-intl/server";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

// Every segment sets the locale itself: layouts and pages render in parallel (needed for the static preview).
export default async function MarketingLayout({ children, params }: Props) {
  setRequestLocale((await params).locale);
  return (
    <>
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
