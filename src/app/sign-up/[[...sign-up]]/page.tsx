import { SignUp } from "@clerk/nextjs";
import { AuthShell } from "@/components/AuthShell";

export default function SignUpPage() {
  return (
    <AuthShell title="Create your account" subtitle="Use the email address you were invited with.">
      <SignUp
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
