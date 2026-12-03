"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { isPortfolioPage } from "../portfolio-pages";

const lastViewKey = "knfolio:last-page-view";
const sessionTimeout = 30 * 60 * 1000;

function markPageView() {
    try {
        const lastView = sessionStorage.getItem(lastViewKey);
        const now = Date.now();
        sessionStorage.setItem(lastViewKey, String(now));
        return lastView === null || now - Number(lastView) >= sessionTimeout;
    } catch {
        return false;
    }
}

export default function PageViewTracker() {
    const pathname = usePathname();
    const lastReportedPath = useRef<string | null>(null);

    useEffect(() => {
        if (!isPortfolioPage(pathname)) {
            lastReportedPath.current = null;
            return;
        }

        function reportVisiblePage() {
            if (
                document.visibilityState !== "visible" ||
                lastReportedPath.current === pathname
            )
                return;
            lastReportedPath.current = pathname;

            void fetch("/api/page-view", {
                method: "POST",
                headers: {
                    "X-Knfolio-Page": pathname,
                    "X-Knfolio-Session-Start": markPageView() ? "1" : "0",
                },
                keepalive: true,
                credentials: "omit",
                referrerPolicy: "no-referrer",
            }).catch(() => {});
        }

        reportVisiblePage();
        document.addEventListener("visibilitychange", reportVisiblePage);
        return () =>
            document.removeEventListener("visibilitychange", reportVisiblePage);
    }, [pathname]);

    return null;
}
