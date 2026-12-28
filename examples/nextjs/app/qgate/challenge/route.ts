// GET /qgate/challenge: issues a proof-of-work challenge (no CORS, same origin only).
import { qgate } from "../../../lib/qgate";

export const dynamic = "force-dynamic";
export const GET = (req: Request) => qgate.challengeHandler(req);
