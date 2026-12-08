import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Os testes de `testes/` são scripts de Node, rodados à mão com
    // `node testes/<arquivo>.js`. Usam `require` porque é o que o Node usa
    // num arquivo .js solto, e as regras daqui são as do site, que é outra
    // coisa. Sem esta linha o lint reprova a pasta inteira — e reprovava
    // mesmo, calado, porque ninguém olhava além de `src/`.
    "testes/**",
  ]),
]);

export default eslintConfig;
