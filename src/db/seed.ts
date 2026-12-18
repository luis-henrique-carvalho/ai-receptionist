import "dotenv/config";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import {
  account,
  clientes,
  configuracoesIa,
  createPgClient,
  disponibilidadesProfissional,
  documentosConhecimento,
  estabelecimentos,
  member,
  organization,
  profissionais,
  profissionaisServicos,
  servicos,
  user,
} from "./index";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import {
  chunkDocumentText,
  computeDocumentTextHash,
  generateMockEmbedding,
} from "@/modules/knowledge/rules";
import { chunksConhecimento } from "./schema";

type SeedEstabelecimento = {
  id: string;
  slug: string;
  nome: string;
  fusoHorario: string;
  staffEmail: string;
  staffName: string;
  staffPassword: string;
  servicos: Array<{
    id: string;
    nome: string;
    descricao: string;
    precoCentavos: number;
    duracaoMinutos: number;
  }>;
  profissionais: Array<{
    id: string;
    nome: string;
    servicosIds: string[];
    disponibilidades: Array<{
      id: string;
      diaSemana: number;
      horaInicio: string;
      horaFim: string;
    }>;
  }>;
};

const DEMO_DATA: SeedEstabelecimento[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "salao-ambar",
    nome: "Salão Âmbar (Demo)",
    fusoHorario: "America/Sao_Paulo",
    staffEmail: process.env.DEMO_STAFF_EMAIL || "responsavel@salao-ambar.demo",
    staffName: "Clara Mendes (Demo)",
    staffPassword: process.env.DEMO_STAFF_PASSWORD || "SenhaDemo!2026",
    servicos: [
      {
        id: "22222222-2222-4222-8222-222222222201",
        nome: "Manicure Tradicional",
        descricao: "Cutilagem e esmaltação tradicional.",
        precoCentavos: 6000,
        duracaoMinutos: 45,
      },
      {
        id: "22222222-2222-4222-8222-222222222202",
        nome: "Manicure em Gel",
        descricao: "Cutilagem e esmaltação em gel com maior durabilidade.",
        precoCentavos: 8000,
        duracaoMinutos: 60,
      },
      {
        id: "22222222-2222-4222-8222-222222222203",
        nome: "Spa dos Pés",
        descricao: "Esfoliação, hidratação e pedicure completa.",
        precoCentavos: 9500,
        duracaoMinutos: 60,
      },
    ],
    profissionais: [
      {
        id: "33333333-3333-4333-8333-333333333301",
        nome: "Camila Souza",
        servicosIds: [
          "22222222-2222-4222-8222-222222222201",
          "22222222-2222-4222-8222-222222222202",
        ],
        disponibilidades: [
          {
            id: "44444444-4444-4444-8444-444444444401",
            diaSemana: 2,
            horaInicio: "09:00",
            horaFim: "18:00",
          },
          {
            id: "44444444-4444-4444-8444-444444444402",
            diaSemana: 3,
            horaInicio: "09:00",
            horaFim: "18:00",
          },
          {
            id: "44444444-4444-4444-8444-444444444403",
            diaSemana: 4,
            horaInicio: "09:00",
            horaFim: "18:00",
          },
          {
            id: "44444444-4444-4444-8444-444444444404",
            diaSemana: 5,
            horaInicio: "09:00",
            horaFim: "18:00",
          },
          {
            id: "44444444-4444-4444-8444-444444444405",
            diaSemana: 6,
            horaInicio: "09:00",
            horaFim: "15:00",
          },
        ],
      },
      {
        id: "33333333-3333-4333-8333-333333333302",
        nome: "Beatriz Lima",
        servicosIds: [
          "22222222-2222-4222-8222-222222222201",
          "22222222-2222-4222-8222-222222222203",
        ],
        disponibilidades: [
          {
            id: "44444444-4444-4444-8444-444444444406",
            diaSemana: 4,
            horaInicio: "13:00",
            horaFim: "19:00",
          },
          {
            id: "44444444-4444-4444-8444-444444444407",
            diaSemana: 5,
            horaInicio: "10:00",
            horaFim: "19:00",
          },
          {
            id: "44444444-4444-4444-8444-444444444408",
            diaSemana: 6,
            horaInicio: "09:00",
            horaFim: "16:00",
          },
        ],
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111122",
    slug: "barbearia-norte",
    nome: "Barbearia Norte (Demo)",
    fusoHorario: "America/Sao_Paulo",
    staffEmail: process.env.DEMO_ISOLATION_EMAIL || "gestor@barbearia-norte.demo",
    staffName: "Rafael Costa (Demo)",
    staffPassword: process.env.DEMO_ISOLATION_PASSWORD || "SenhaIsolamento!2026",
    servicos: [
      {
        id: "22222222-2222-4222-8222-222222222211",
        nome: "Corte Masculino",
        descricao: "Corte social ou degradê com acabamento na navalha.",
        precoCentavos: 5500,
        duracaoMinutos: 40,
      },
    ],
    profissionais: [
      {
        id: "33333333-3333-4333-8333-333333333311",
        nome: "Lucas Ferreira",
        servicosIds: ["22222222-2222-4222-8222-222222222211"],
        disponibilidades: [
          {
            id: "44444444-4444-4444-8444-444444444411",
            diaSemana: 5,
            horaInicio: "09:00",
            horaFim: "18:00",
          },
        ],
      },
    ],
  },
];

export async function runSeed() {
  const client = createPgClient(1);
  const db = drizzle(client, { schema });

  try {
    for (const item of DEMO_DATA) {
      const authOrgId = `org_${item.slug}`;
      await db
        .insert(organization)
        .values({
          id: authOrgId,
          name: item.nome,
          slug: item.slug,
        })
        .onConflictDoUpdate({
          target: organization.slug,
          set: {
            name: item.nome,
          },
        });

      await db
        .insert(estabelecimentos)
        .values({
          id: item.id,
          slug: item.slug,
          nome: item.nome,
          fusoHorario: item.fusoHorario,
          authOrganizationId: authOrgId,
        })
        .onConflictDoUpdate({
          target: estabelecimentos.slug,
          set: {
            nome: item.nome,
            fusoHorario: item.fusoHorario,
            authOrganizationId: authOrgId,
          },
        });

      const [estabelecimento] = await db
        .select()
        .from(estabelecimentos)
        .where(eq(estabelecimentos.slug, item.slug))
        .limit(1);

      if (!estabelecimento) {
        throw new Error(`Estabelecimento não encontrado após seed: ${item.slug}`);
      }

      const existingUsers = await db
        .select()
        .from(user)
        .where(eq(user.email, item.staffEmail))
        .limit(1);

      const userId = existingUsers[0]?.id ?? `user_${item.slug}`;
      if (existingUsers.length === 0) {
        await db.insert(user).values({
          id: userId,
          name: item.staffName,
          email: item.staffEmail,
          emailVerified: true,
        });
      }

      const existingAccounts = await db
        .select()
        .from(account)
        .where(eq(account.userId, userId))
        .limit(1);

      if (existingAccounts.length === 0) {
        const hashedPassword = await hashPassword(item.staffPassword);
        await db.insert(account).values({
          id: `account_${item.slug}`,
          accountId: userId,
          providerId: "credential",
          userId,
          password: hashedPassword,
        });
      }

      await db
        .insert(member)
        .values({
          id: `member_${item.slug}`,
          organizationId: authOrgId,
          userId,
          role: "owner",
        })
        .onConflictDoNothing();

      await db
        .insert(configuracoesIa)
        .values({
          estabelecimentoId: estabelecimento.id,
          tomVoz: "cordial, acolhedor e objetivo",
          instrucoesExtras:
            "Sempre confirme serviço e horário antes de concluir. Nunca invente preços fora do catálogo.",
          antecedenciaMinimaCancelamentoHoras: 2,
          antecedenciaMinimaReagendamentoHoras: 2,
          pausaHumanaHoras: 12,
          debounceIaSegundos: 4,
        })
        .onConflictDoNothing();

      for (const servico of item.servicos) {
        await db
          .insert(servicos)
          .values({
            id: servico.id,
            estabelecimentoId: estabelecimento.id,
            nome: servico.nome,
            descricao: servico.descricao,
            precoCentavos: servico.precoCentavos,
            duracaoMinutos: servico.duracaoMinutos,
            ativo: true,
          })
          .onConflictDoNothing();
      }

      for (const profissional of item.profissionais) {
        await db
          .insert(profissionais)
          .values({
            id: profissional.id,
            estabelecimentoId: estabelecimento.id,
            nome: profissional.nome,
            ativa: true,
          })
          .onConflictDoUpdate({
            target: profissionais.id,
            set: {
              nome: profissional.nome,
              ativa: true,
            },
          });

        for (const servicoId of profissional.servicosIds) {
          await db
            .insert(profissionaisServicos)
            .values({
              estabelecimentoId: estabelecimento.id,
              profissionalId: profissional.id,
              servicoId,
            })
            .onConflictDoNothing();
        }

        for (const disp of profissional.disponibilidades) {
          await db
            .insert(disponibilidadesProfissional)
            .values({
              id: disp.id,
              estabelecimentoId: estabelecimento.id,
              profissionalId: profissional.id,
              diaSemana: disp.diaSemana,
              horaInicio: disp.horaInicio,
              horaFim: disp.horaFim,
            })
            .onConflictDoNothing();
        }
      }

      // Seed demo customer & knowledge documents
      const demoCustomerId =
        item.slug === "salao-ambar"
          ? "55555555-5555-4555-8555-555555555501"
          : "55555555-5555-4555-8555-555555555502";

      await db
        .insert(clientes)
        .values({
          id: demoCustomerId,
          estabelecimentoId: estabelecimento.id,
          nome: item.slug === "salao-ambar" ? "Marina Alves (Demo)" : "João Pedro (Demo)",
          telefoneE164: item.slug === "salao-ambar" ? "+5511999991111" : "+5511988882222",
          estagio: "em_atendimento",
          origem: "manual",
          tags: item.slug === "salao-ambar" ? ["vip", "gel"] : ["corte"],
          notas: "Cadastro inicial de demonstração.",
        })
        .onConflictDoNothing();

      const demoDocId =
        item.slug === "salao-ambar"
          ? "66666666-6666-4666-8666-666666666601"
          : "66666666-6666-4666-8666-666666666602";

      const demoTitle =
        item.slug === "salao-ambar"
          ? "Política de Cancelamento e Cuidados Pré-Atendimento"
          : "Política de Cancelamento e Chegada";
      const demoCategory = "politicas";
      const demoContent =
        item.slug === "salao-ambar"
          ? "Cancelamentos e reagendamentos podem ser feitos com pelo menos 2 horas de antecedência sem custo. Para Manicure em Gel, recomendamos evitar hidratantes oleosos nas mãos antes da sessão para maior aderência. Aceitamos Pix, cartão de crédito e débito."
          : "Cancelamentos devem ser solicitados com no mínimo 2 horas de antecedência. Recomendamos chegar 10 minutos antes do horário reservado. Estacionamento conveniado na rua lateral.";

      const existingDoc = await db
        .select({ id: documentosConhecimento.id })
        .from(documentosConhecimento)
        .where(eq(documentosConhecimento.id, demoDocId))
        .limit(1);

      if (existingDoc.length === 0) {
        const textHash = computeDocumentTextHash(demoTitle, demoCategory, demoContent);
        await db.insert(documentosConhecimento).values({
          id: demoDocId,
          estabelecimentoId: estabelecimento.id,
          titulo: demoTitle,
          categoria: demoCategory,
          conteudoOriginal: demoContent,
          textHash,
          statusIndexacao: "indexado",
          modeloEmbedding: "mock:sha256-ngram-768",
          ativo: true,
        });

        const chunks = chunkDocumentText(`${demoTitle}\n\n${demoContent}`);
        if (chunks.length > 0) {
          await db.insert(chunksConhecimento).values(
            chunks.map((chunk, idx) => ({
              estabelecimentoId: estabelecimento.id,
              documentoId: demoDocId,
              ordem: idx,
              conteudo: chunk,
              embedding: generateMockEmbedding(chunk),
            })),
          );
        }
      }
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => {
      console.log("Seed de demonstração concluído com sucesso.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Erro ao executar seed:", err);
      process.exit(1);
    });
}
