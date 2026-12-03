import { timingSafeEqual } from "node:crypto";

import { metricsToken, renderMetrics } from "../metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
    const headers = { "Cache-Control": "no-store" };
    const token = metricsToken();
    if (!token) return new Response(null, { status: 404, headers });

    const authorization = request.headers.get("authorization") ?? "";
    const supplied = Buffer.from(authorization.replace(/^Bearer /i, ""));
    const expected = Buffer.from(token);
    if (
        !/^Bearer /i.test(authorization) ||
        supplied.length !== expected.length ||
        !timingSafeEqual(supplied, expected)
    ) {
        return new Response(null, {
            status: 401,
            headers: { ...headers, "WWW-Authenticate": "Bearer" },
        });
    }

    return new Response(renderMetrics(), {
        headers: {
            ...headers,
            "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
        },
    });
}
