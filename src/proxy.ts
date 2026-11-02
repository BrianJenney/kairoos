import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|.*\\.(?:html?|css|js|jpe?g|png|gif|svg|ico|webp|woff2?)$).*)",
    "/(api|trpc)(.*)",
  ],
};
