export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        Portalanza
      </h1>
      <p className="max-w-prose text-base text-foreground/70">
        Projeto recém-criado com Next.js, TypeScript e Tailwind CSS. Edite{" "}
        <code className="rounded bg-foreground/10 px-1.5 py-0.5 font-mono text-sm">
          src/app/page.tsx
        </code>{" "}
        para começar.
      </p>
      <a
        className="rounded-full border border-foreground/20 px-5 py-2 text-sm font-medium transition-colors hover:bg-foreground/5"
        href="https://nextjs.org/docs"
        target="_blank"
        rel="noopener noreferrer"
      >
        Documentação do Next.js
      </a>
    </main>
  );
}
