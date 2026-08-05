import "next-auth";
import "next-auth/jwt";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & { id: string };
    tenantId: string | null;
    role: "owner" | "agent" | null;
    approvalLimitCents: number | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    tenantId: string | null;
    role: "owner" | "agent" | null;
    approvalLimitCents: number | null;
  }
}
