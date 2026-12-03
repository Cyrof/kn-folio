import { portfolioPages, type PortfolioPage } from "./portfolio-pages";

function createCounters() {
    return {
        pages: new Map(
            portfolioPages.map((page) => [page, { views: 0, sessions: 0 }]),
        ),
        contact: { "2xx": 0, "4xx": 0, "5xx": 0 },
    };
}

// Next.js bundles route handlers separately. Keep one set of counters per process.
const processScope = globalThis as typeof globalThis & {
    knFolioCounters?: ReturnType<typeof createCounters>;
};
const counters = (processScope.knFolioCounters ??= createCounters());

export function metricsToken() {
    return process.env.METRICS_TOKEN?.trim();
}

export function recordPageView(page: PortfolioPage, sessionStart: boolean) {
    const counts = counters.pages.get(page);
    if (!counts) return;
    counts.views++;
    if (sessionStart) counts.sessions++;
}

export function recordContactResponse(status: number) {
    if (!metricsToken()) return;
    const outcome = status >= 500 ? "5xx" : status >= 400 ? "4xx" : "2xx";
    counters.contact[outcome]++;
}

export function renderMetrics() {
    const cpu = process.cpuUsage();
    const memory = process.memoryUsage();

    // All label values come from the fixed route list or status classes above.
    return [
        "# HELP knfolio_page_views_total Portfolio page views reported by browsers.",
        "# TYPE knfolio_page_views_total counter",
        ...Array.from(
            counters.pages,
            ([page, { views }]) =>
                `knfolio_page_views_total{page="${page}"} ${views}`,
        ),
        "# HELP knfolio_sessions_total Browser-tab sessions started, by landing page.",
        "# TYPE knfolio_sessions_total counter",
        ...Array.from(
            counters.pages,
            ([page, { sessions }]) =>
                `knfolio_sessions_total{page="${page}"} ${sessions}`,
        ),
        "# HELP knfolio_contact_requests_total Contact form requests by HTTP status class.",
        "# TYPE knfolio_contact_requests_total counter",
        ...Object.entries(counters.contact).map(
            ([status, count]) =>
                `knfolio_contact_requests_total{status="${status}"} ${count}`,
        ),
        "# HELP process_cpu_seconds_total Total user and system CPU time in seconds.",
        "# TYPE process_cpu_seconds_total counter",
        `process_cpu_seconds_total ${(cpu.user + cpu.system) / 1_000_000}`,
        "# HELP process_resident_memory_bytes Resident memory size in bytes.",
        "# TYPE process_resident_memory_bytes gauge",
        `process_resident_memory_bytes ${memory.rss}`,
        "# HELP nodejs_heap_size_used_bytes Used JavaScript heap size in bytes.",
        "# TYPE nodejs_heap_size_used_bytes gauge",
        `nodejs_heap_size_used_bytes ${memory.heapUsed}`,
        "# HELP process_start_time_seconds Process start time in Unix seconds.",
        "# TYPE process_start_time_seconds gauge",
        `process_start_time_seconds ${Math.round(Date.now() / 1000 - process.uptime())}`,
        "",
    ].join("\n");
}
