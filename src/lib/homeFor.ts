export const HOME_BY_ROLE = {
  ADMIN: "/admin",
  CALLER: "/dashboard",
  CLIENT: "/client",
} as const;

export function navLinksFor(role: keyof typeof HOME_BY_ROLE | undefined) {
  if (role === "ADMIN") {
    return [
      { href: "/admin", label: "Admin" },
      { href: "/dashboard", label: "My dashboard" },
      { href: "/client", label: "Client view" },
    ];
  }
  if (role === "CLIENT") return [{ href: "/client", label: "Dashboard" }];
  return [{ href: "/dashboard", label: "Dashboard" }];
}
