import { SignIn } from "@clerk/nextjs";
import { AuthShell } from "@/components/AuthShell";

export default function SignInPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your Kairoos account.">
      <SignIn
        appearance={{
          elements: {
            card: "shadow-xl border border-slate-200 rounded-2xl",
            formButtonPrimary: "bg-slate-900 hover:bg-slate-700 text-sm normal-case",
          },
        }}
      />
    </AuthShell>
  );
}
