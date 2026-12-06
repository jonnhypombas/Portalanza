export function SeloDemonstracao({ texto }: { texto: string }) {
  return (
    <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <span className="font-semibold">Modo demonstração:</span> {texto}
    </p>
  );
}
