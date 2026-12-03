const portfolioPages = [
    "/",
    "/about",
    "/myWork",
    "/skills",
    "/contact",
] as const;

export type PortfolioPage = (typeof portfolioPages)[number];
export { portfolioPages };

export function isPortfolioPage(
    pathname: string | null,
): pathname is PortfolioPage {
    return portfolioPages.some((page) => page === pathname);
}
