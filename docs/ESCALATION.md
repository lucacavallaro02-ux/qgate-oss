# Escalating work for farms: prototype and result

**Status: experiment, off by default.** The goal is that a farm stops being profitable: the exercise keeps
getting heavier for every address, network or device the system recognises as part of one.

**Result.** It works against farms that reuse addresses or devices: one address goes from 72,000 passes an hour
to 110. It does not work against a farm that takes a new residential address for every request: that one always
looks like a first-time visitor, and no exercise a person can wait for makes it unprofitable.

## How it works

`createQgate({ escalation: {} })` replaces the per-minute limits. Defaults:

| Counted per | Requests per hour at the base work | Then the work doubles every | Refused (429) after |
|---|---|---|---|
| address (IPv4, IPv6 /64) | 30 | 10 requests | 110 |
| network (IPv4 /24, IPv6 /48) | 120 | 40 | 440 |
| known device (`devices: true`) | 30 | 10 | 110 |
| address, known devices only | 240 | 80 | 880 |
| network, known devices only | 960 | 320 | 3,520 |

- The strictest count wins. Counts restart every hour (`windowSeconds`), not every minute.
- A response that scores as automated, or a reCAPTCHA answer that Google rejects, counts as 20 more requests
  (two doublings) for that address, if the site passes the client IP. Expired or missing answers and
  configuration errors do not count.
- The work stops doubling at 26 bits (about 29 s in a desktop browser). Beyond that the request is refused.

### Recognising devices without rewarding clean ones

A farm can always look new by clearing its data, so a new device gets no advantage: it shares the count of its
address. With `devices: true` the challenge response sets a random, signed, first-party cookie
(`__Host-`, HttpOnly, SameSite=Strict, 30 days). Only after a day does it count as a known device, with its own
count and a separate, larger allowance on a shared address. Copying one cookie to many machines makes them one
device; collecting many is capped by the "known devices only" rows. No browser fingerprinting: it is easy to
fake for a farm and invasive for everyone else.

## Farms

`node packages/server/bench/escalation.ts` runs these against the real challenge handler with a simulated
clock. Each farm tries 80,000 requests in one hour.

| Farm | Granted |
|---|---|
| today, one address | 72,000 |
| escalation, one address | 110 |
| escalation, a whole /24 (256 addresses) | 440 |
| escalation + devices, one address, cookies cleared | 110 |
| escalation + devices, one address, 5,000 cookies collected earlier | 880 |
| escalation, a new residential address every time | **80,000, all at the base work** |

A million passes a day takes 1 address today and at least 379 addresses in 95 different /24 networks with escalation.

## When does the farm lose money?

We take "loses money" as: the exercise alone costs as much as the cheapest listed reCAPTCHA solving,
$0.50 per 1,000 ([source](https://ucaptcha.net/blog/cheapest-captcha-services/), a vendor's page). What a pass is
worth to a farm depends on the site, and we do not know it.

| Request in the hour, same address | Bits | Desktop browser | 1,000 like it, native solver on a GPU | 1,000 like it, farm of browsers |
|---|---|---|---|---|
| 30 | 18 | 0.1 s | $0.000001 | $0.0001 |
| 80 | 23 | 3.7 s | $0.00004 | $0.004 |
| 110 | 26 | 29 s | $0.0003 | $0.03 |
| 150 | 30 | 8 min | $0.005 | **$0.46** |
| 220 | 37 | 17 h | **$0.57** | $59 |

So exponential work does make a farm lose money, around the 150th request for a farm of browsers and the 220th
for a GPU. No person waits that long, so from the 111th we refuse instead: it is stricter for the farm, and free
for the server. Prices: RTX 4090 at $0.33/h and 22 GH/s, cloud core at $0.0035/h (sources in PR 17, `MEMORY_HARD.md`).

**Rotating addresses escape this.** Residential proxies list at about $0.5 to $8 per GB
([comparison, November-December 2026](https://www.proxycorner.com/blog/cheapest-residential-proxies-2026-prices-compared)). We
assume, without having measured it, 10 KB per pass for a script: that is $0.005 to $0.08 per 1,000. This is the
extra cost escalation really imposes on a careful farm.

## Real people on a shared address

Everyone sends one form in the same hour. "Seen before" (60%) is an assumption. Waits are desktop averages; phones
are unmeasured and slower.

| Shared address | Up to 1 s | 1 to 30 s | Refused |
|---|---|---|---|
| 30 people | 100% | 0% | 0% |
| 100 people | 60% | 40% | 0% |
| 100 people, devices, 60% seen before | 100% | 0% | 0% |
| 300 people | 20% | 17% | 63% |
| 300 people, devices, 60% seen before | 80% | 17% | 3% |
| 1,000 people, devices, 60% seen before | 54% | 17% | 29% |
| 30 people and a farm | 0% | 0% | 100% |
| 30 people and a farm, devices, 60% seen before | 60% | 0% | 40% |

Mobile operators can put hundreds or thousands of customers behind one IPv4 address
([Cloudflare](https://blog.cloudflare.com/detecting-cgn-to-reduce-collateral-damage/)). What matters is how many use
the same form in the same hour: few on a small site, many on a large one, which must raise `free` and `step`.
Someone on a shared address can also use up its allowance on purpose.

## Privacy

- Without `devices`: nothing is stored on the visitor's device. Addresses are kept only as a keyed hash, for up to
  one window after the first request (they were kept for two minutes).
- With `devices`: the cookie is an identifier on the visitor's device. In the EU this falls under Article 5(3) of the
  ePrivacy Directive. Whether it is "strictly necessary", and so exempt from consent, depends on the case and on
  national law: the adopter must check it and list the cookie in its policy. qGATE today promises "no cookies", so
  that text would have to say "unless you turn on device recognition".

## Before enabling it anywhere

- Try the defaults on real traffic, and measure phones.
- Show people who are refused what to do: today `qgate.js` only emits `qgate:error` and leaves the field empty.
- Add the options to the sidecar and decide the wording on cookies.
- For rotating farms, limit what the farm wants (sign-ups per email domain, attempts per account, orders per
  card). Only the site knows those values, so qGATE could offer a counter for them but not guess them.
