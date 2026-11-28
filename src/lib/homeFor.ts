export const HOME_BY_ROLE = {
  ADMIN: "/admin",
  CALLER: "/dashboard",
  CLIENT: "/client",
  CLOSER: "/dashboard",
} as const;

export function navLinksFor(role: keyof typeof HOME_BY_ROLE | undefined) {
  if (role === "ADMIN") {
    return [
      { href: "/admin", label: "Admin" },
      { href: "/dashboard?tab=performance", label: "Performance" },
      { href: "/dashboard?tab=leaderboard", label: "Leaderboard" },
      { href: "/client", label: "Client view" },
    ];
  }
  if (role === "CLIENT") return [{ href: "/client", label: "Dashboard" }];
  if (role === "CLOSER") {
    return [
      { href: "/dashboard?tab=performance", label: "Performance" },
      { href: "/dashboard?tab=leaderboard", label: "Leaderboard" },
    ];
  }
  return [
    { href: "/dashboard?tab=performance", label: "Performance" },
    { href: "/dashboard?tab=leaderboard", label: "Leaderboard" },
  ];
}
