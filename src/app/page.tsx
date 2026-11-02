import { redirect } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";
import { Button } from "@/components/ui/Button";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { HOME_BY_ROLE } from "@/lib/homeFor";

export default async function Home() {
  const caller = await getCallerForCurrentUser();
  if (caller) redirect(HOME_BY_ROLE[caller.role]);

  const user = await currentUser();
  if (user) {
    const email = user.primaryEmailAddress?.emailAddress;
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">No access yet</h1>
        <p className="text-slate-500">
          {email ? <span className="font-medium text-slate-700">{email}</span> : "This account"} isn&apos;t linked to a
          caller or client. Ask your Kairoos contact to add or invite this email, then sign in again.
        </p>
        <SignOutButton>
          <Button variant="secondary">Sign out</Button>
        </SignOutButton>
      </div>
    );
  }

  redirect("/sign-in");
}
