import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import { z } from "zod";
import { getDb } from "@/db/client";
import { upsertOAuthUser, verifyCredentials } from "@/lib/repo";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/ratelimit";

const credentialsSchema = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });

export const githubEnabled = Boolean(process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET);

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        // Slow down password guessing per email (in-memory; use a shared store behind several instances).
        if (!rateLimit(`login:${parsed.data.email.toLowerCase()}`, 10, 60_000).ok) {
          logger.warn({ event: "login_rate_limited" }, "too many login attempts");
          return null;
        }
        const { db } = await getDb();
        const user = await verifyCredentials(db, parsed.data.email, parsed.data.password);
        if (!user) {
          logger.info({ event: "login_failed" }, "login failed");
          return null;
        }
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
    ...(githubEnabled ? [GitHub] : []),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "github") {
        if (!user.email) return false;
        const { db } = await getDb();
        user.id = await upsertOAuthUser(db, { email: user.email, name: user.name ?? "" });
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    async session({ session, token }) {
      if (token.uid) session.user.id = token.uid;
      return session;
    },
  },
});
