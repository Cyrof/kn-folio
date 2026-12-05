import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = process.argv[2] || "http://127.0.0.1:4173";
const publicOrigin = process.env.SITE_URL || "https://knfolio.cyrostack.dev";
const metricsToken = process.env.METRICS_TOKEN?.trim();
const data = JSON.parse(
    await readFile(new URL("../app/data/processed-data.json", import.meta.url)),
);
const assets = new Set();
const pages = ["/", "/about", "/myWork", "/skills", "/contact"];

for (const page of pages) {
    const response = await fetch(new URL(page, origin), {
        signal: AbortSignal.timeout(15000),
    });
    assert.equal(response.status, 200, page);
    const html = await response.text();
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    assert.ok(canonical, `${page}: canonical link exists`);
    assert.equal(
        new URL(canonical).href,
        new URL(page, publicOrigin).href,
        `${page}: canonical URL uses the public origin`,
    );
    assert.ok(
        html.includes(
            `content="${new URL("/opengraph-image", publicOrigin).href}`,
        ),
        `${page}: social image uses the public origin`,
    );
    assert.equal(
        (html.match(/<h1[\s>]/g) || []).length,
        1,
        `${page}: one main heading`,
    );
    assert.equal(
        (html.match(/<main[\s>]/g) || []).length,
        1,
        `${page}: one main landmark`,
    );
    assert.match(html, /href="#main-content"/, `${page}: skip link`);
    assert.match(html, /aria-current="page"/, `${page}: active navigation`);
    const resumeLink = html.match(
        /<a\b[^>]*\bhref="\/keith-neo-resume\.pdf"[^>]*>/,
    )?.[0];
    assert.match(
        resumeLink ?? "",
        /\sdownload="Keith-Neo-Resume\.pdf"/,
        `${page}: resume download link`,
    );
    assert.match(
        html,
        /<meta name="description" content="[^"]+"/,
        `${page}: description`,
    );
    assert.match(html, /<title>[^<]+<\/title>/, `${page}: title`);
    assert.doesNotMatch(
        html,
        /fonts\.googleapis\.com|img\.icons8\.com/,
        `${page}: no external font or skill-icon requests`,
    );
    if (page === "/") {
        assert.match(html, /id="experience"/);
        assert.match(html, /id="current-role-title">AI System Engineer/);
        assert.match(html, /datetime="2025-08"/i);
        for (const term of [
            "NCS Singapore",
            "Video Intelligence",
            "Kaisense",
            "RKE2",
            "NVIDIA H200",
            "Ansible",
            "Weka",
            "VAST",
            "Active Directory",
        ])
            assert.ok(
                html.includes(term),
                `Professional experience includes ${term}`,
            );
    }
    if (page === "/myWork") {
        assert.equal(
            (html.match(/<article class="project-card"/g) || []).length,
            data.projects.length,
            "Every project has a card",
        );
        assert.ok(
            html
                .replace(/<!--[\s\S]*?-->/g, "")
                .includes(`(${String(data.projects.length).padStart(2, "0")})`),
            "Project count matches the collection",
        );
        for (const project of data.projects)
            assert.ok(
                html.includes(project.github),
                `Project preserved: ${project.name}`,
            );
    }
    if (page === "/skills") {
        assert.equal(
            (html.match(/<summary[\s>]/g) || []).length,
            data.skills.length,
        );
        for (const skill of data.skills)
            assert.ok(
                html.includes(skill.description),
                `Skill preserved: ${skill.name}`,
            );
    }
    if (page === "/contact") {
        for (const field of ["name", "email", "message"]) {
            assert.ok(
                html.includes(`for="${field}"`),
                `Accessible label: ${field}`,
            );
            assert.ok(
                html.includes(`id="${field}"`),
                `Associated input: ${field}`,
            );
        }
        assert.match(html, /type="email"/);
        assert.match(html, /aria-live="polite"/);
        assert.match(html, /mailto:keithneo00@gmail.com/);
    }
    for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
        const url = match[1].replaceAll("&amp;", "&");
        if (url.startsWith("/")) assets.add(url);
    }
    console.log(
        `PASS ${page}: metadata, navigation, semantic structure, preserved content`,
    );
}

for (const asset of assets) {
    const response = await fetch(new URL(asset, origin), {
        signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, 200, `Local asset or link: ${asset}`);
    const bytes = (await response.arrayBuffer()).byteLength;
    if (asset.startsWith("/_next/image")) {
        assert.ok(
            bytes < 256 * 1024,
            `Responsive image stays below 256 kB: ${asset}`,
        );
        console.log(`PASS optimized image: ${Math.round(bytes / 1024)} kB`);
    }
}
const socialImage = await fetch(new URL("/opengraph-image", origin), {
    signal: AbortSignal.timeout(15000),
});
assert.equal(socialImage.status, 200);
assert.match(socialImage.headers.get("content-type"), /image\/png/);
const socialBytes = Buffer.from(await socialImage.arrayBuffer());
assert.equal(socialBytes.readUInt32BE(16), 1200);
assert.equal(socialBytes.readUInt32BE(20), 630);
console.log("PASS social sharing image: 1200 × 630 PNG");

async function scrapeMetrics() {
    const response = await fetch(new URL("/metrics", origin), {
        headers: { Authorization: `Bearer ${metricsToken}` },
        signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, 200);
    assert.match(
        response.headers.get("content-type"),
        /^text\/plain; version=0\.0\.4/,
    );
    assert.equal(response.headers.get("cache-control"), "no-store");
    return new Map(
        (await response.text())
            .split("\n")
            .filter((line) => line && !line.startsWith("#"))
            .map((line) => {
                const [name, value] = line.split(" ");
                return [name, Number(value)];
            }),
    );
}

const before = metricsToken ? await scrapeMetrics() : null;
const response = await fetch(new URL("/api/contact", origin), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(10000),
});
assert.equal(
    response.status,
    400,
    "Empty contact form is rejected before contacting Resend",
);
console.log(
    `PASS ${assets.size} local links/assets and contact validation; no email sent`,
);

if (before) {
    const endpoint = new URL("/metrics", origin);
    for (const headers of [
        {},
        { Authorization: `Bearer incorrect-${metricsToken}` },
    ]) {
        const response = await fetch(endpoint, {
            headers,
            signal: AbortSignal.timeout(10000),
        });
        assert.equal(response.status, 401);
    }

    function recordView(page, sessionStart, site = "same-origin") {
        return fetch(new URL("/api/page-view", origin), {
            method: "POST",
            headers: {
                "X-Knfolio-Page": page,
                "X-Knfolio-Session-Start": sessionStart,
                "Sec-Fetch-Site": site,
            },
            signal: AbortSignal.timeout(10000),
        });
    }

    assert.equal((await recordView("/about", "1")).status, 204);
    assert.equal((await recordView("/myWork", "0")).status, 204);
    assert.equal(
        (await recordView("/about?email=test@example.test", "1")).status,
        400,
    );
    assert.equal((await recordView("/about", "invalid")).status, 400);
    assert.equal((await recordView("/about", "1", "cross-site")).status, 403);

    const after = await scrapeMetrics();
    for (const [name, increase] of [
        ['knfolio_sessions_total{page="/about"}', 1],
        ['knfolio_sessions_total{page="/myWork"}', 0],
        ['knfolio_page_views_total{page="/about"}', 1],
        ['knfolio_page_views_total{page="/myWork"}', 1],
        ['knfolio_contact_requests_total{status="4xx"}', 1],
    ]) {
        assert.equal(after.get(name) - before.get(name), increase, name);
    }
    assert.ok(after.get("process_resident_memory_bytes") > 0);
    console.log(
        "PASS Prometheus scrape authentication, traffic and contact counters, and process metrics",
    );
}
