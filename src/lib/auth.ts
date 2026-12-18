import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getServerEnv } from "@/lib/env";

const env = getServerEnv();

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      organization: schema.organization,
      member: schema.member,
      invitation: schema.invitation,
    },
  }),
  emailAndPassword: {
    enabled: true,
  },
  plugins: [
    organization({
      organizationHooks: {
        afterCreateOrganization: async ({ organization: org }) => {
          await db.transaction(async (tx) => {
            const [estabelecimento] = await tx
              .insert(schema.estabelecimentos)
              .values({
                slug: org.slug,
                nome: org.name,
                authOrganizationId: org.id,
              })
              .onConflictDoUpdate({
                target: schema.estabelecimentos.slug,
                set: {
                  nome: org.name,
                  authOrganizationId: org.id,
                },
              })
              .returning({ id: schema.estabelecimentos.id });

            if (estabelecimento) {
              await tx
                .insert(schema.configuracoesIa)
                .values({ estabelecimentoId: estabelecimento.id })
                .onConflictDoNothing();
            }
          });
        },
      },
    }),
    nextCookies(),
  ],
});
