export type Setor = {
  id: string;
  nome: string;
  descricao: string;
};

/**
 * Setores que um visitante pode chamar na portaria.
 * Provisório: no sistema final isto vem do banco de dados, com os
 * funcionários de plantão de cada setor e seus horários.
 */
export const SETORES: Setor[] = [
  {
    id: "almoxarifado",
    nome: "Almoxarifado",
    descricao: "Entrega de material, nota fiscal, retirada de equipamento",
  },
  {
    id: "engenharia",
    nome: "Engenharia",
    descricao: "Projeto, medição, fiscalização, visita técnica",
  },
  {
    id: "mestre-de-obras",
    nome: "Mestre de obras",
    descricao: "Serviço em andamento, equipe, empreiteiro",
  },
  {
    id: "rh",
    nome: "RH / Admissão",
    descricao: "Documento, exame, entrevista, primeiro dia",
  },
  {
    id: "seguranca-do-trabalho",
    nome: "Segurança do trabalho",
    descricao: "Treinamento, integração, EPI, liberação de serviço",
  },
  {
    id: "outro",
    nome: "Não sei quem procurar",
    descricao: "Descreva o motivo e nós encaminhamos",
  },
];

export function buscarSetor(id: string): Setor | undefined {
  return SETORES.find((setor) => setor.id === id);
}
