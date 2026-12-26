import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      const isRelativeImport =
        specifier.startsWith("./") ||
        specifier.startsWith("../");

      const isTypeScriptParent =
        context.parentURL?.endsWith(".ts");

      const hasExtension =
        /\.[a-zA-Z0-9]+$/.test(specifier);

      if (
        error.code === "ERR_MODULE_NOT_FOUND" &&
        isRelativeImport &&
        isTypeScriptParent &&
        !hasExtension
      ) {
        return nextResolve(`${specifier}.ts`, context);
      }

      throw error;
    }
  },
});