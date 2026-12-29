import { getTranslations, setRequestLocale } from "next-intl/server";
import { DemoWidget } from "@/components/demo-widget";
import { FlowDiagram } from "@/components/flow-diagram";
import {
  IconArrow,
  IconCheck,
  IconChevron,
  IconCode,
  IconCookieOff,
  IconGithub,
  IconKeyOff,
  IconPuzzleOff,
  IconServer,
  IconShield,
  IconUserOff,
} from "@/components/icons";
import { Lattice } from "@/components/lattice";
import { Link } from "@/i18n/navigation";
import { QGATE_LINES, RECAPTCHA_LINES } from "@/lib/install";
import { REPO_URL } from "@/lib/site";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const NS = ["hero", "demo", "how", "pq", "alongside", "privacy", "open", "faq", "cta", "common"] as const;
  const loaded = await Promise.all(NS.map((ns) => getTranslations(ns)));
  const t = Object.fromEntries(NS.map((ns, i) => [ns, loaded[i] ?? loaded[0]])) as Record<
    (typeof NS)[number],
    Awaited<ReturnType<typeof getTranslations>>
  >;

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden" aria-labelledby="hero-title">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_85%_20%,#ffffff_0%,transparent_60%)]"
          aria-hidden="true"
        />
        <div className="wrap relative grid min-h-[100svh] items-center gap-10 pb-16 pt-28 lg:grid-cols-[1.25fr_1fr] lg:gap-6 lg:pb-10">
          <div>
            <p className="eyebrow enter" style={{ ["--i" as string]: 0 }}>
              <span className="h-1.5 w-1.5 rounded-full bg-copper" aria-hidden="true" />
              <span translate="no">{t.hero("eyebrow")}</span>
            </p>
            <h1
              id="hero-title"
              className="enter mt-6 font-display text-[clamp(2.6rem,5.4vw,4.75rem)] font-medium leading-[1.02] tracking-[-0.025em]"
              style={{ ["--i" as string]: 1 }}
            >
              {t.hero("title")}
            </h1>
            <p
              className="enter mt-7 max-w-[36rem] text-lg leading-relaxed text-ink/85 sm:text-xl"
              style={{ ["--i" as string]: 2 }}
            >
              {t.hero("lead")}
            </p>
            <div className="enter mt-9 flex flex-col gap-3 sm:flex-row" style={{ ["--i" as string]: 3 }}>
              <Link href="/docs" className="btn btn-primary px-7 text-base">
                {t.hero("primary")} <IconArrow className="h-4 w-4" />
              </Link>
              <a href={REPO_URL} rel="noopener noreferrer" className="btn btn-secondary px-7 text-base">
                <IconGithub className="h-4 w-4" /> {t.hero("secondary")}
              </a>
            </div>
            <p className="enter mt-7 flex items-start gap-2 text-sm text-muted" style={{ ["--i" as string]: 4 }}>
              <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-copper" />
              {t.hero("fact")}
            </p>
          </div>

          <div className="enter relative mx-auto aspect-square w-full max-w-[34rem]" style={{ ["--i" as string]: 2 }}>
            <Lattice className="absolute inset-0" />
            <div
              className="card absolute bottom-[8%] start-0 w-[min(82%,19rem)] p-4 shadow-[var(--shadow-lift)] sm:start-[2%]"
              aria-hidden="true"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">{t.hero("cardTitle")}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[0.7rem] font-semibold text-ok">
                  <IconCheck className="h-3 w-3" strokeWidth={3} /> {t.hero("cardStatus")}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-[0.7rem]">
                <div>
                  <dt className="text-muted">{t.hero("cardAlg")}</dt>
                  <dd className="mt-0.5 font-mono text-ink" translate="no">
                    ML-DSA-65
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{t.hero("cardScore")}</dt>
                  <dd className="mt-0.5 font-mono text-ink">0.94</dd>
                </div>
                <div>
                  <dt className="text-muted">{t.hero("cardExpires")}</dt>
                  <dd className="mt-0.5 font-mono text-ink">{t.hero("cardSeconds", { n: 120 })}</dd>
                </div>
              </dl>
              <p
                className="mt-3 truncate rounded-lg bg-bone px-2 py-1.5 font-mono text-[0.68rem] text-muted"
                translate="no"
              >
                qg1.eyJhbGciOiJNTC1EU0EtNjUi…
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* DEMO */}
      <section
        id="demo"
        className="scroll-mt-20 border-t border-line bg-paper py-24 sm:py-32"
        aria-labelledby="demo-title"
      >
        <div className="wrap grid items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <p className="eyebrow">{t.demo("eyebrow")}</p>
            <h2
              id="demo-title"
              className="mt-4 font-display text-[clamp(2rem,4vw,3.4rem)] leading-[1.05] tracking-[-0.02em]"
            >
              {t.demo("title")}
            </h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink/85">{t.demo("body")}</p>
          </div>
          <DemoWidget />
        </div>
      </section>

      {/* HOW */}
      <section id="how" className="scroll-mt-20 py-24 sm:py-32" aria-labelledby="how-title">
        <div className="wrap">
          <div className="max-w-2xl">
            <p className="eyebrow">{t.how("eyebrow")}</p>
            <h2
              id="how-title"
              className="mt-4 font-display text-[clamp(2rem,4vw,3.4rem)] leading-[1.05] tracking-[-0.02em]"
            >
              {t.how("title")}
            </h2>
          </div>
          <div className="mt-14 rounded-[1.75rem] border border-line bg-paper p-5 sm:p-10">
            <FlowDiagram visitor={t.how("visitor")} edge={t.how("edge")} server={t.how("server")} />
          </div>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <li key={n} className="card p-7">
                <span className="font-mono text-sm text-copper">0{n}</span>
                <h3 className="mt-3 text-xl font-semibold">{t.how(`step${n}Title` as "step1Title")}</h3>
                <p className="mt-3 leading-relaxed text-ink/80">{t.how(`step${n}Body` as "step1Body")}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* POST-QUANTUM (dark band) */}
      <section
        id="pq"
        className="relative overflow-hidden bg-night py-24 text-paper sm:py-32"
        aria-labelledby="pq-title"
      >
        <div className="wrap grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="eyebrow text-[#e08a5c]">{t.pq("eyebrow")}</p>
            <h2
              id="pq-title"
              className="mt-4 font-display text-[clamp(2rem,4.2vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-paper"
            >
              {t.pq("title")}
            </h2>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-paper/80">{t.pq("body")}</p>
            <dl className="mt-12 grid grid-cols-2 gap-x-6 gap-y-8 border-t border-white/15 pt-8 sm:grid-cols-4 lg:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <div key={n}>
                  <dt className="sr-only">{t.pq(`stat${n}Label` as "stat1Label")}</dt>
                  <dd>
                    <span
                      className="block whitespace-nowrap font-display text-2xl text-paper lg:text-3xl"
                      translate="no"
                    >
                      {t.pq(`stat${n}` as "stat1")}
                    </span>
                    <span className="mt-1 block text-sm text-paper/65" aria-hidden="true">
                      {t.pq(`stat${n}Label` as "stat1Label")}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <Lattice tone="dark" className="mx-auto aspect-square w-full max-w-md" />
        </div>
      </section>

      {/* ALONGSIDE RECAPTCHA */}
      <section className="py-24 sm:py-32" aria-labelledby="alongside-title">
        <div className="wrap grid items-center gap-12 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <p className="eyebrow">{t.alongside("eyebrow")}</p>
            <h2
              id="alongside-title"
              className="mt-4 font-display text-[clamp(2rem,4vw,3.4rem)] leading-[1.05] tracking-[-0.02em]"
            >
              {t.alongside("title")}
            </h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink/85">{t.alongside("body")}</p>
            <Link href="/docs" className="btn btn-secondary mt-8">
              {t.alongside("cta")} <IconArrow className="h-4 w-4" />
            </Link>
          </div>
          <CodeAdd kept={t.alongside("kept")} added={t.alongside("added")} />
        </div>
      </section>

      {/* PRIVACY */}
      <section className="border-y border-line bg-paper py-24 sm:py-28" aria-labelledby="privacy-title">
        <div className="wrap">
          <p className="eyebrow">{t.privacy("eyebrow")}</p>
          <h2
            id="privacy-title"
            className="mt-4 max-w-2xl font-display text-[clamp(2rem,4vw,3.4rem)] leading-[1.05] tracking-[-0.02em]"
          >
            {t.privacy("title")}
          </h2>
          <ul className="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {[IconCookieOff, IconPuzzleOff, IconServer, IconCode].map((Icon, i) => (
              <li key={i}>
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-copper-soft text-copper">
                  <Icon />
                </span>
                <h3 className="mt-5 text-lg font-semibold">{t.privacy(`item${i + 1}Title` as "item1Title")}</h3>
                <p className="mt-2 leading-relaxed text-ink/80">{t.privacy(`item${i + 1}Body` as "item1Body")}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FREE AND OPEN SOURCE */}
      <section id="open" className="scroll-mt-20 py-24 sm:py-32" aria-labelledby="open-title">
        <div className="wrap">
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow">{t.open("eyebrow")}</p>
            <h2
              id="open-title"
              className="mt-4 font-display text-[clamp(2rem,4vw,3.4rem)] leading-[1.05] tracking-[-0.02em]"
            >
              {t.open("title")}
            </h2>
            <p className="mt-5 text-lg text-ink/80">{t.open("body")}</p>
          </div>
          <ul className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[IconUserOff, IconKeyOff, IconGithub, IconServer].map((Icon, i) => (
              <li key={i} className="card p-7">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-sand text-navy">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-lg font-semibold">{t.open(`item${i + 1}Title` as "item1Title")}</h3>
                <p className="mt-2 leading-relaxed text-ink/80">{t.open(`item${i + 1}Body` as "item1Body")}</p>
              </li>
            ))}
          </ul>
          <div className="mt-10 text-center">
            <a href={REPO_URL} rel="noopener noreferrer" className="btn btn-secondary">
              <IconGithub className="h-4 w-4" /> {t.open("cta")}
            </a>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-line py-24 sm:py-32" aria-labelledby="faq-title">
        <div className="wrap grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">{t.faq("eyebrow")}</p>
            <h2
              id="faq-title"
              className="mt-4 font-display text-[clamp(2rem,4vw,3.4rem)] leading-[1.05] tracking-[-0.02em]"
            >
              {t.faq("title")}
            </h2>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <details key={n} className="group" name="faq">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-5 text-start text-lg font-medium text-navy [&::-webkit-details-marker]:hidden">
                  {t.faq(`q${n}` as "q1")}
                  <IconChevron className="h-5 w-5 shrink-0 text-muted transition-transform duration-300 group-open:rotate-180" />
                </summary>
                <p className="pb-6 pe-10 leading-relaxed text-ink/80">{t.faq(`a${n}` as "a1")}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CLOSE */}
      <section className="wrap pb-16 sm:pb-24" aria-labelledby="cta-title">
        <div className="relative overflow-hidden rounded-[2rem] bg-navy px-6 py-24 text-center text-paper sm:py-32">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_24rem_at_50%_120%,rgba(224,138,92,0.35),transparent_70%)]"
            aria-hidden="true"
          />
          <IconShield className="relative mx-auto h-8 w-8 text-[#e08a5c]" />
          <h2
            id="cta-title"
            className="relative mx-auto mt-6 max-w-3xl font-display text-[clamp(2.2rem,5vw,4.4rem)] leading-[1.04] tracking-[-0.02em] text-paper"
          >
            {t.cta("title")}
          </h2>
          <p className="relative mt-6 text-lg text-paper/75">{t.cta("body")}</p>
          <Link href="/docs" className="btn btn-light relative mt-10 px-8 text-base">
            {t.cta("button")} <IconArrow className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}

function CodeAdd({ kept, added }: { kept: string; added: string }) {
  return (
    <div
      className="overflow-hidden rounded-[1.5rem] border border-line bg-[#0c1530] text-[0.8rem] shadow-[var(--shadow-lift)]"
      dir="ltr"
      translate="no"
    >
      <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3.5">
        <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
        <span className="ms-3 text-xs text-white/65">login.html</span>
      </div>
      <pre
        tabIndex={0}
        role="region"
        aria-label={`${kept} + ${added}`}
        className="overflow-x-auto whitespace-pre-wrap break-words rounded-b-[1.5rem] p-5 font-mono leading-7 sm:p-6"
      >
        <code>
          {RECAPTCHA_LINES.map((line, i) => (
            <span key={i} className="block">
              <span className="block ps-[2ch] -indent-[2ch] text-white/65">
                <span className="select-none text-white/40">{"  "}</span>
                {line}
              </span>
              <span className="block ps-[2ch] -indent-[2ch] text-white/90">
                <span className="select-none text-[#8fd6bd]">+ </span>
                <span className="rounded bg-[#e08a5c]/20 px-0.5 text-[#f0b48f] [box-decoration-break:clone]">
                  {QGATE_LINES[i]}
                </span>
              </span>
            </span>
          ))}
        </code>
      </pre>
      <div className="flex justify-between border-t border-white/10 px-5 py-3 text-xs text-white/65">
        <span>{kept}</span>
        <span className="text-[#f0b48f]">+ {added}</span>
      </div>
    </div>
  );
}
