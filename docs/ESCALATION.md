# Making farms pay: escalating work and limits

Two options of `createQgate`, both off by default:

- **`escalation`**: the exercise keeps getting heavier for every address or network that keeps asking, then it is
  refused. One address goes from 72,000 passes an hour to 110.
- **`limits`**: how often the same e-mail, account or card may pass, whatever address it comes from. This is for
  farms that take a new residential address for every request: to `escalation` those always look like first-time
  visitors, and no exercise a person can wait for makes them unprofitable.

Nothing is stored on the visitor's device: no cookies, no fingerprinting.

## Escalation

`createQgate({ escalation: {} })` replaces the per-minute limits. Defaults:

| Counted per | Requests per hour at the base work | Then the work doubles every | Refused (429) after |
|---|---|---|---|
| address (IPv4, IPv6 /64) | 30 | 10 requests | 110 |
| network (IPv4 /24, IPv6 /48) | 120 | 40 | 440 |

- The strictest count wins. Counts restart every hour (`windowSeconds`), not every minute.
- A response that scores as automated, or a reCAPTCHA answer that Google rejects, counts as 20 more requests
  (two doublings) for that address, if the site passes the client IP. Expired or missing answers and
  configuration errors do not count.
- The work stops doubling at 26 bits (about 29 s in a desktop browser). Beyond that the request is refused.
- Clearing browser data resets nothing: a "new" device shares the count of its address.
- Options: `free` (30), `step` (10), `maxDifficulty` (26, at most 28), `windowSeconds` (3600). A network gets four
  times the allowance of an address.
- Challenges live 10 minutes instead of 2, so that heavy ones can be solved and open pages ask less often.

What uses the allowance: a form that is filled in and sent asks for one challenge. A page left open renews its value
about every 10 minutes, and stops after half an hour without activity or when the tab is hidden. A form sent with
JavaScript that stays on the page asks for a new one after each submit. A refused visitor's form gets the event
`qgate:error` with `detail.code` `"rate-limited"` and `detail.retryAfter` in seconds: use it to show a message.

## Limits

```js
const qgate = createQgate({
  // ...
  limits: { email: { max: 3, windowSeconds: 86400 } },
});
await qgate.verifyWithRecaptcha({ /* ... */ limitBy: { email: body.email } }); // or verify(response, { limitBy })
```

- The fourth submission with the same e-mail within a day fails with `limit-exceeded`.
- Only submissions that pass everything else count. With `verify()` alone, call Google first.
- Spellings of the same mailbox count as one: case, `+tag`, and dots in Gmail addresses.
- Values are stored only as a keyed hash until the window ends. Empty values are skipped, so check required
  fields yourself.
- Good for sign-ups, trials, coupons, card attempts. Be careful with sign-in: somebody who passes both checks could use
  up another person's attempts. A farm with a new mailbox for each request is not stopped either, but it has to get
  one mailbox per `max` passes.

## Farms

`node packages/server/bench/escalation.ts` runs these against the real challenge handler with a simulated
clock. Each farm tries 80,000 requests in one hour.

| Farm | Granted |
|---|---|
| today, one address | 72,000 |
| escalation, one address | 110 |
| escalation, a whole /24 (256 addresses) | 440 |
| escalation, a new residential address every time | **80,000, all at the base work**: use `limits` |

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
for the server. Prices: RTX 4090 at $0.33/h and 22 GH/s, cloud core at $0.0035/h (sources in pull request 17).

**Rotating addresses escape this.** Residential proxies list at about $0.5 to $8 per GB
([comparison, November-December 2026](https://www.proxycorner.com/blog/cheapest-residential-proxies-2026-prices-compared)). We
assume, without having measured it, 10 KB per pass for a script: that is $0.005 to $0.08 per 1,000. This is the
extra cost escalation really imposes on a careful farm.

## Real people on a shared address

Everyone sends one form in the same hour. Waits are desktop averages; phones are unmeasured and slower.

| Shared address | Up to 1 s | 1 to 30 s | Refused |
|---|---|---|---|
| 50 people | 100% | 0% | 0% |
| 100 people | 60% | 40% | 0% |
| 300 people | 20% | 17% | 63% |
| 300 people, `free: 150, step: 50` | 100% | 0% | 0% |
| 30 people and a farm | 0% | 0% | 100% |

The price of the larger allowance: a farm on one address then gets 550 passes an hour instead of 110.

Mobile operators can put hundreds or thousands of customers behind one IPv4 address
([Cloudflare](https://blog.cloudflare.com/detecting-cgn-to-reduce-collateral-damage/)). What matters is how many use
the same form in the same hour: few on a small site, many on a large one, which must raise `free` and `step`.
Someone on a shared address can also use up its allowance on purpose.

## Privacy

Nothing is stored on the visitor's device. On the server, addresses and `limits` values are kept only as a keyed hash:
addresses for up to one window after the first request (with the per-minute limits it is two minutes), `limits` values
for their window. The adopter should mention it in its privacy policy.

## Known gaps

- The defaults were tried in simulation only, not on real traffic, and phones are unmeasured. Start with a high `free`
  and lower it while watching `rate-limited` answers.
- Without a client IP (`{ ip }` or `trustProxy`) escalation is off, and a warning is logged once.
- `memoryStore()` counts per process: with more than one instance use Redis or SQL.
