import { Aviso } from "./ui";

export function SeloDemonstracao({ texto }: { texto: string }) {
  return (
    <Aviso tom="alerta" titulo="Modo demonstração:">
      {texto}
    </Aviso>
  );
}
