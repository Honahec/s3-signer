import { rejectImplicitMethods } from "@/lib/http-methods";
import NextAuth from "next-auth";
import { getAuthOptions } from "@/lib/auth";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

const handler = NextAuth(getAuthOptions());

export { handler as GET, handler as POST };
