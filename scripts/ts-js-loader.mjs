export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && specifier.endsWith(".js")) {
      return await next(`${specifier.slice(0, -3)}.ts`, context);
    }
    throw error;
  }
}
