import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user?: {
      id: string;
      groups: string[];
      oidcSessionVersion?: number;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }

  interface User {
    groups?: string[];
    oidcSessionVersion?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    groups?: string[];
    oidcIssuer?: string;
    oidcClientId?: string;
    oidcSessionVersion?: number;
  }
}
