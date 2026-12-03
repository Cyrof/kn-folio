import { metricsToken, recordPageView } from "../../metrics";
import { isPortfolioPage } from "../../portfolio-pages";

export const runtime = "nodejs";

export function POST(request: Request) {
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin")
        return new Response(null, { status: 403 });

    // Custom headers require a CORS preflight for cross-origin browser requests.
    const page = request.headers.get("x-knfolio-page");
    const sessionStart = request.headers.get("x-knfolio-session-start");
    if (
        !isPortfolioPage(page) ||
        (sessionStart !== "0" && sessionStart !== "1")
    ) {
        return new Response(null, { status: 400 });
    }

    if (metricsToken()) recordPageView(page, sessionStart === "1");
    return new Response(null, { status: 204 });
}
