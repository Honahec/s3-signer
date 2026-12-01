// Next.js otherwise delegates HEAD to GET and responds to OPTIONS automatically.
export function rejectImplicitMethods(allow: "GET" | "POST" | "GET, POST") {
  function methodNotAllowed() {
    return new Response(null, { status: 405, headers: { Allow: allow } });
  }

  return { HEAD: methodNotAllowed, OPTIONS: methodNotAllowed };
}
