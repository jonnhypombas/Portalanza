export type Setor = {
  id: string;
  nome: string;
  descricao: string;
  /** Nome do ícone, resolvido em src/components/IconeSetor.tsx. */
  icone: "caixa" | "regua" | "capacete" | "cracha" | "colete" | "duvida";
};

/**
 * Setores que um visitante pode chamar na portaria.
 * Provisório: no sistema final isto vem do banco de dados, com os
 * funcionários de plantão de cada setor e seus horários.
 */
export const SETORES: Setor[] = [
  {
    id: "almoxarifado",
    icone: "caixa",
    nome: "Almoxarifado",
    descricao: "Entrega de material, nota fiscal, retirada de equipamento",
  },
  {
    id: "engenharia",
    icone: "regua",
    nome: "Engenharia",
    descricao: "Projeto, medição, fiscalização, visita técnica",
  },
  {
    id: "mestre-de-obras",
    icone: "capacete",
    nome: "Mestre de obras",
    descricao: "Serviço em andamento, equipe, empreiteiro",
  },
  {
    id: "rh",
    icone: "cracha",
    nome: "RH / Admissão",
    descricao: "Documento, exame, entrevista, primeiro dia",
  },
  {
    id: "seguranca-do-trabalho",
    icone: "colete",
    nome: "Segurança do trabalho",
    descricao: "Treinamento, integração, EPI, liberação de serviço",
  },
  {
    id: "outro",
    icone: "duvida",
    nome: "Não sei quem procurar",
    descricao: "Descreva o motivo e nós encaminhamos",
  },
];

export function buscarSetor(id: string): Setor | undefined {
  return SETORES.find((setor) => setor.id === id);
}
