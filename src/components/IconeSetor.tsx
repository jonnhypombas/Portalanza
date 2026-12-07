import {
  CircleQuestionMark,
  HardHat,
  IdCard,
  PackageOpen,
  Ruler,
  ShieldCheck,
} from "lucide-react";
import type { Setor } from "@/lib/setores";

const icones = {
  caixa: PackageOpen,
  regua: Ruler,
  capacete: HardHat,
  cracha: IdCard,
  colete: ShieldCheck,
  duvida: CircleQuestionMark,
} as const satisfies Record<Setor["icone"], unknown>;

export function IconeSetor({
  icone,
  size = 22,
}: {
  icone: Setor["icone"];
  size?: number;
}) {
  const Desenho = icones[icone];
  return <Desenho size={size} strokeWidth={2.1} aria-hidden />;
}
