import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CopyButton } from "@/components/copy-button";
import { widgetFiles, widgetRelease } from "@/lib/widget";
import {
  ERROR_CODES,
  SNIPPET_EARLY_AJAX,
  SNIPPET_EARLY_HTML,
  SNIPPET_EARLY_JS,
  SNIPPET_EARLY_LOAD,
  SNIPPET_ENDPOINT,
  SNIPPET_FAILMODE,
  SNIPPET_HTML,
  SNIPPET_INSTALL,
  SNIPPET_KEYGEN,
  SNIPPET_PHP,
  SNIPPET_PYTHON,
  SNIPPET_RESULT,
  SNIPPET_SCALE,
  SNIPPET_SIDECAR,
  SNIPPET_VERIFY,
} from "@/lib/install";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "docs" });
  return { title: t("title"), description: t("lead"), alternates: { canonical: `/${locale}/docs/` } };
}

function Code({ code, label }: { code: string; label: string }) {
  return (
    <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-[#0c1530]" dir="ltr" translate="no">
      <div className="flex items-center justify-between border-b border-white/10 py-1 ps-4 pe-1">
        <span className="text-xs text-white/65">{label}</span>
        <span className="rounded-full bg-white/90">
          <CopyButton value={code} label={label} />
        </span>
      </div>
      <pre
        tabIndex={0}
        role="region"
        aria-label={label}
        className="overflow-x-auto p-4 font-mono text-[0.8rem] leading-6 text-white/85"
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default async function DocsPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("docs");
  const steps = [
    { id: "secret", title: t("step1"), body: t("step1Body"), code: <Code code={SNIPPET_KEYGEN} label="Terminal" /> },
    {
      id: "endpoint",
      title: t("step2"),
      body: t("step2Body"),
      code: (
        <>
          <Code code={SNIPPET_INSTALL} label="Terminal" />
          <Code code={SNIPPET_ENDPOINT} label="JavaScript" />
        </>
      ),
    },
    { id: "form", title: t("step3"), body: t("step3Body"), code: <Code code={SNIPPET_HTML} label="HTML" /> },
    {
      id: "verify",
      title: t("step4"),
      body: t("step4Body"),
      code: (
        <>
          <Code code={SNIPPET_VERIFY} label="JavaScript" />
          <Code code={SNIPPET_RESULT} label={t("result")} />
        </>
      ),
    },
  ];
  const more = [
    {
      id: "other",
      title: t("other"),
      body: t("otherBody"),
      code: (
        <>
          <Code code={SNIPPET_SIDECAR} label="Terminal" />
          <Code code={SNIPPET_PHP} label="PHP" />
          <Code code={SNIPPET_PYTHON} label="Python" />
        </>
      ),
    },
    {
      id: "self-host",
      title: t("selfHost"),
      body: t("selfHostBody"),
      code: (
        <Code
          code={widgetFiles()
            .map((f) => `${f.path}\n${f.sri}`)
            .join("\n\n")}
          label={`Subresource Integrity · ${widgetRelease()}`}
        />
      ),
    },
    { id: "scale", title: t("scale"), body: t("scaleBody"), code: <Code code={SNIPPET_SCALE} label="JavaScript" /> },
    {
      id: "early-submit",
      title: t("early"),
      body: t("earlyBody"),
      code: (
        <>
          <Code code={SNIPPET_EARLY_HTML} label="HTML" />
          <Code code={SNIPPET_EARLY_JS} label="JavaScript" />
          <Code code={SNIPPET_EARLY_AJAX} label="JavaScript" />
          <p className="mt-5 leading-relaxed text-ink/85">{t("earlyLoad")}</p>
          <Code code={SNIPPET_EARLY_LOAD} label="HTML" />
        </>
      ),
    },
    {
      id: "fail-mode",
      title: t("failMode"),
      body: t("failModeBody"),
      code: <Code code={SNIPPET_FAILMODE} label="JavaScript" />,
    },
  ];
  return (
    <article className="wrap max-w-3xl pb-24 pt-32">
      <h1 className="font-display text-[clamp(2.4rem,5vw,3.8rem)] leading-tight tracking-[-0.02em]">{t("title")}</h1>
      <p className="mt-5 text-lg leading-relaxed text-ink/85">{t("lead")}</p>
      <p className="mt-6 rounded-2xl bg-copper-soft px-4 py-3 text-sm text-copper">{t("beta")}</p>
      <ol className="mt-14 space-y-14">
        {steps.map((s, i) => (
          <li key={s.id} id={s.id} className="scroll-mt-28">
            <span className="font-mono text-sm text-copper">0{i + 1}</span>
            <h2 className="mt-2 text-2xl font-semibold">{s.title}</h2>
            <p className="mt-3 leading-relaxed text-ink/85">{s.body}</p>
            {s.code}
          </li>
        ))}
      </ol>
      {more.map((s) => (
        <section key={s.id} id={s.id} className="mt-16 scroll-mt-28 border-t border-line pt-12">
          <h2 className="text-2xl font-semibold">{s.title}</h2>
          <p className="mt-3 leading-relaxed text-ink/85">{s.body}</p>
          {s.code}
        </section>
      ))}
      <section id="errors" className="mt-16 scroll-mt-28 border-t border-line pt-12">
        <h2 className="text-2xl font-semibold">{t("errors")}</h2>
        <ul className="mt-4 flex flex-wrap gap-2" translate="no">
          {ERROR_CODES.map((c) => (
            <li key={c} className="rounded-full border border-line bg-white px-3 py-1 font-mono text-xs">
              {c}
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
