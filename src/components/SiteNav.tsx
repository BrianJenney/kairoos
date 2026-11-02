import Link from "next/link";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { MobileNav } from "@/components/MobileNav";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { navLinksFor } from "@/lib/homeFor";

export async function SiteNav() {
  const caller = await getCallerForCurrentUser();
  const links = caller ? navLinksFor(caller.role) : [];

  return (
    <header className="relative border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="text-lg font-semibold tracking-tight text-slate-900">
          Kairoos
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="text-sm text-slate-600 hover:text-slate-900">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <Show when="signed-out">
            <SignInButton>
              <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
                Sign in
              </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <UserButton />
          </Show>
          <MobileNav links={links} />
        </div>
      </div>
    </header>
  );
}
